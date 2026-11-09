import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { existsSync } from "node:fs";
import { tempStore, tempStoreConfig } from "./helpers.js";
import { openStore } from "../src/db.js";
import { generateStore } from "../src/seed.js";
import {
  findCustomers, topProducts, salesSummary, getOrder, createTask, resolveRange, ToolError
} from "../src/tools.js";

const store = tempStore();
after(() => store.close());

describe("seed data", () => {
  test("is deterministic and complete", () => {
    const count = (t: string) => (store.db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n;
    assert.equal(count("products"), 60);
    assert.equal(count("customers"), 300);
    const config = tempStoreConfig();
    const again = generateStore(config.dbPath);
    assert.equal(again.orders, count("orders"), "same seed must give the same number of orders");
    assert.equal(store.asOf, "2026-11-01");
  });

  test("order totals match their line items", () => {
    const bad = store.db.prepare(`
      SELECT o.order_number FROM orders o
      JOIN (SELECT order_id, ROUND(SUM(line_total), 2) AS s FROM order_items GROUP BY order_id) i ON i.order_id = o.id
      WHERE ABS(i.s - o.subtotal) > 0.01 OR ABS(o.subtotal - o.discount + o.shipping - o.total) > 0.01`).all();
    assert.deepEqual(bad, []);
  });
});

describe("safety", () => {
  test("the store database is opened read-only", () => {
    assert.throws(() => store.db.exec("DELETE FROM customers"), /readonly/i);
  });

  test("filters are parameterized, so SQL injection finds nothing and breaks nothing", () => {
    const r = findCustomers(store, { city: "Karachi' OR '1'='1" });
    assert.equal(r.total_matches, 0);
    const count = (store.db.prepare("SELECT COUNT(*) AS n FROM customers").get() as { n: number }).n;
    assert.equal(count, 300);
  });

  test("create_task refuses when writes are disabled, and creates no tasks database", () => {
    assert.throws(() => createTask(store, { title: "Call this customer" }), ToolError);
    assert.equal(existsSync(store.config.tasksDbPath), false);
  });

  test("create_task writes only to the separate tasks database when enabled", () => {
    const writable = openStore(tempStoreConfig(true));
    try {
      const r = createTask(writable, { title: "Win-back call", customer_id: 1, due_date: "2026-11-05", notes: "Offer KITE10" });
      assert.equal(r.created, true);
      const tasks = new DatabaseSync(writable.config.tasksDbPath, { readOnly: true });
      assert.equal((tasks.prepare("SELECT COUNT(*) AS n FROM tasks").get() as { n: number }).n, 1);
      tasks.close();
      assert.throws(() => createTask(writable, { title: "Ghost", customer_id: 99999 }), /No customer/);
    } finally {
      writable.close();
    }
  });
});

describe("find_customers", () => {
  test("inactive_days returns only customers past the threshold, sorted by spend", () => {
    const r = findCustomers(store, { inactive_days: 60, limit: 50 });
    assert.ok(r.total_matches > 0);
    for (const c of r.customers) assert.ok(Number(c.days_since_last_order) >= 60);
    const spends = r.customers.map((c) => Number(c.lifetime_spend));
    assert.deepEqual(spends, [...spends].sort((a, b) => b - a));
  });

  test("limit and country filter are honoured", () => {
    const r = findCustomers(store, { country: "pk", limit: 5 });
    assert.ok(r.customers.length <= 5);
    for (const c of r.customers) assert.equal(c.country, "PK");
  });
});

describe("top_products", () => {
  test("ranks by revenue within the period", () => {
    const r = topProducts(store, { period: "last_90_days", limit: 5 });
    assert.equal(r.products.length, 5);
    const revenue = r.products.map((p) => Number(p.revenue));
    assert.deepEqual(revenue, [...revenue].sort((a, b) => b - a));
    assert.equal(r.range.end, "2026-10-31");
  });

  test("category filter keeps one category", () => {
    const r = topProducts(store, { period: "all_time", category: "Outdoor", rank_by: "units" });
    assert.ok(r.products.length > 0);
    for (const p of r.products) assert.equal(p.category, "Outdoor");
  });
});

describe("sales_summary", () => {
  test("monthly groups add up to the total", () => {
    const r = salesSummary(store, { period: "this_year", group_by: "month" });
    const sum = r.groups.reduce((s, g) => s + Number(g.revenue), 0);
    assert.ok(Math.abs(sum - r.totals.revenue) < 0.05, `${sum} vs ${r.totals.revenue}`);
    assert.equal(r.groups.length, 10);
  });

  test("compares with the previous period of the same length", () => {
    const r = salesSummary(store, { period: "last_30_days", group_by: "channel" });
    assert.equal(r.previous_period.range.end, "2026-10-01");
    assert.ok(r.change_pct.revenue !== null);
  });

  test("explicit dates are validated", () => {
    assert.throws(() => resolveRange("2026-11-01", { start_date: "2026-10-31", end_date: "2026-10-01" }, "last_30_days"), ToolError);
    assert.throws(() => resolveRange("2026-11-01", { start_date: "2026-02-30" }, "last_30_days"), ToolError);
  });
});

describe("get_order", () => {
  test("finds an order by number with its items", () => {
    const r = getOrder(store, { order_number: "kb-100500" });
    const order = r.orders[0]!;
    assert.equal(order.order_number, "KB-100500");
    const items = order.items as Array<{ line_total: number }>;
    const sum = items.reduce((s, i) => s + i.line_total, 0);
    assert.ok(Math.abs(sum - Number(order.subtotal)) < 0.01);
  });

  test("lists a customer's recent orders by email", () => {
    const email = (store.db.prepare("SELECT c.email FROM customers c JOIN orders o ON o.customer_id = c.id LIMIT 1").get() as { email: string }).email;
    const r = getOrder(store, { customer_email: email.toUpperCase(), limit: 3 });
    assert.ok(r.orders.length >= 1 && r.orders.length <= 3);
  });

  test("needs an order number or an email", () => {
    assert.throws(() => getOrder(store, {}), ToolError);
  });
});
