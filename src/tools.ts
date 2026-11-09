// One function per MCP tool. Each takes the store and validated arguments and returns plain data.
// Rules (see CLAUDE.md): named SQL parameters only, ORDER BY / GROUP BY only from whitelists,
// and the store database is read-only.

import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import type { Store } from "./db.js";
import { addDays, daysBetween, isValidIsoDate } from "./dates.js";

export const PERIODS = ["last_7_days", "last_30_days", "last_90_days", "last_12_months", "this_year", "last_year", "all_time"] as const;
export type Period = (typeof PERIODS)[number];

export const CUSTOMER_SORTS = { lifetime_spend: "lifetime_spend DESC", last_order: "last_order_date DESC", orders: "orders DESC" } as const;
export const PRODUCT_RANKS = { revenue: "revenue DESC", units: "units DESC" } as const;
export const SUMMARY_GROUPS = ["none", "month", "week", "channel", "country", "category"] as const;

export class ToolError extends Error {}

type Params = Record<string, SQLInputValue>;
const all = <T>(db: DatabaseSync, sql: string, params: Params = {}) => db.prepare(sql).all(params) as T[];
const one = <T>(db: DatabaseSync, sql: string, params: Params = {}) => db.prepare(sql).get(params) as T | undefined;
const round2 = (n: number) => Math.round(n * 100) / 100;

// ---------- date ranges ----------

export interface RangeArgs {
  period?: Period;
  start_date?: string;
  end_date?: string;
}

export interface DateRange {
  start: string;
  end: string;
  label: string;
}

export function resolveRange(asOf: string, args: RangeArgs, fallback: Period): DateRange {
  const yesterday = addDays(asOf, -1);
  if (args.start_date || args.end_date) {
    const start = args.start_date ?? "2000-01-01";
    const end = args.end_date ?? yesterday;
    for (const d of [start, end]) {
      if (!isValidIsoDate(d)) throw new ToolError(`Invalid date "${d}". Use YYYY-MM-DD.`);
    }
    if (start > end) throw new ToolError(`start_date ${start} is after end_date ${end}.`);
    return { start, end, label: `${start} to ${end}` };
  }
  const period = args.period ?? fallback;
  const year = Number(asOf.slice(0, 4));
  switch (period) {
    case "last_7_days": return { start: addDays(asOf, -7), end: yesterday, label: "last 7 days" };
    case "last_30_days": return { start: addDays(asOf, -30), end: yesterday, label: "last 30 days" };
    case "last_90_days": return { start: addDays(asOf, -90), end: yesterday, label: "last 90 days" };
    case "last_12_months": return { start: addDays(asOf, -365), end: yesterday, label: "last 12 months" };
    case "this_year": return { start: `${year}-01-01`, end: yesterday, label: `${year} to date` };
    case "last_year": return { start: `${year - 1}-01-01`, end: `${year - 1}-12-31`, label: String(year - 1) };
    case "all_time": return { start: "2000-01-01", end: yesterday, label: "all time" };
  }
}

function previousRange(range: DateRange): DateRange {
  const length = daysBetween(range.start, range.end) + 1;
  const end = addDays(range.start, -1);
  const start = addDays(end, -(length - 1));
  return { start, end, label: `previous ${length} days` };
}

const pctChange = (now: number, before: number) => (before === 0 ? null : round2(((now - before) / before) * 100));

// ---------- find_customers ----------

export interface FindCustomersArgs {
  inactive_days?: number;
  min_lifetime_spend?: number;
  city?: string;
  country?: string;
  sort_by?: keyof typeof CUSTOMER_SORTS;
  limit?: number;
}

export function findCustomers(store: Store, args: FindCustomersArgs) {
  const orderBy = CUSTOMER_SORTS[args.sort_by ?? "lifetime_spend"] ?? CUSTOMER_SORTS.lifetime_spend;
  const rows = all<Record<string, unknown>>(store.db, `
    WITH stats AS (
      SELECT c.id, c.first_name || ' ' || c.last_name AS name, c.email, c.city, c.country, c.signup_date,
             COUNT(o.id) AS orders,
             ROUND(COALESCE(SUM(CASE WHEN o.status NOT IN ('cancelled', 'returned') THEN o.total END), 0), 2) AS lifetime_spend,
             MAX(o.order_date) AS last_order_date
      FROM customers c
      LEFT JOIN orders o ON o.customer_id = c.id
      GROUP BY c.id
    )
    SELECT *,
           CAST(julianday(:as_of) - julianday(last_order_date) AS INTEGER) AS days_since_last_order,
           COUNT(*) OVER () AS total_matches
    FROM stats
    WHERE (:inactive_days IS NULL OR (last_order_date IS NOT NULL AND julianday(:as_of) - julianday(last_order_date) >= :inactive_days))
      AND (:min_spend IS NULL OR lifetime_spend >= :min_spend)
      AND (:city IS NULL OR lower(city) = lower(:city))
      AND (:country IS NULL OR upper(country) = upper(:country))
    ORDER BY ${orderBy}, id
    LIMIT :limit`, {
    as_of: store.asOf,
    inactive_days: args.inactive_days ?? null,
    min_spend: args.min_lifetime_spend ?? null,
    city: args.city ?? null,
    country: args.country ?? null,
    limit: args.limit ?? 20
  });
  const total = Number(rows[0]?.total_matches ?? 0);
  return {
    as_of: store.asOf,
    filters: { ...args, sort_by: args.sort_by ?? "lifetime_spend" },
    total_matches: total,
    returned: rows.length,
    customers: rows.map(({ total_matches: _t, ...r }) => r)
  };
}

// ---------- top_products ----------

export interface TopProductsArgs extends RangeArgs {
  category?: string;
  rank_by?: keyof typeof PRODUCT_RANKS;
  limit?: number;
}

export interface ProductRow { sku: string; name: string; category: string; units: number; revenue: number; orders: number }

export function topProducts(store: Store, args: TopProductsArgs) {
  const range = resolveRange(store.asOf, args, "last_30_days");
  const rows = all<ProductRow>(store.db, `
    SELECT p.sku, p.name, p.category,
           SUM(oi.quantity) AS units,
           ROUND(SUM(oi.line_total), 2) AS revenue,
           COUNT(DISTINCT oi.order_id) AS orders
    FROM order_items oi
    JOIN orders o ON o.id = oi.order_id
    JOIN products p ON p.id = oi.product_id
    WHERE o.order_date BETWEEN :start AND :end
      AND o.status NOT IN ('cancelled', 'returned')
      AND (:category IS NULL OR lower(p.category) = lower(:category))
    GROUP BY p.id
    ORDER BY ${PRODUCT_RANKS[args.rank_by ?? "revenue"] ?? PRODUCT_RANKS.revenue}, p.id
    LIMIT :limit`, {
    start: range.start, end: range.end, category: args.category ?? null, limit: args.limit ?? 10
  });
  return {
    as_of: store.asOf,
    range,
    rank_by: args.rank_by ?? "revenue",
    revenue_basis: "item prices before order-level discounts; cancelled and returned orders excluded",
    products: rows.map((r, i) => ({ rank: i + 1, ...r }))
  };
}

// ---------- sales_summary ----------

export interface SalesSummaryArgs extends RangeArgs {
  group_by?: (typeof SUMMARY_GROUPS)[number];
}

interface Totals { orders: number; revenue: number; avg_order_value: number; customers: number }

function totalsFor(db: DatabaseSync, range: DateRange): Totals {
  const row = one<Totals>(db, `
    SELECT COUNT(*) AS orders,
           ROUND(COALESCE(SUM(total), 0), 2) AS revenue,
           ROUND(COALESCE(AVG(total), 0), 2) AS avg_order_value,
           COUNT(DISTINCT customer_id) AS customers
    FROM orders
    WHERE order_date BETWEEN :start AND :end AND status NOT IN ('cancelled', 'returned')`,
  { start: range.start, end: range.end });
  return row ?? { orders: 0, revenue: 0, avg_order_value: 0, customers: 0 };
}

const GROUP_SQL: Record<Exclude<SalesSummaryArgs["group_by"], "none" | "category" | undefined>, { key: string; join: string }> = {
  month: { key: "substr(o.order_date, 1, 7)", join: "" },
  week: { key: "strftime('%Y-W%W', o.order_date)", join: "" },
  channel: { key: "o.channel", join: "" },
  country: { key: "c.country", join: "JOIN customers c ON c.id = o.customer_id" }
};

export function salesSummary(store: Store, args: SalesSummaryArgs) {
  const range = resolveRange(store.asOf, args, "last_30_days");
  const groupBy = args.group_by ?? "month";
  if (!SUMMARY_GROUPS.includes(groupBy)) throw new ToolError(`group_by must be one of: ${SUMMARY_GROUPS.join(", ")}.`);
  const totals = totalsFor(store.db, range);
  const previous = previousRange(range);
  const before = totalsFor(store.db, previous);

  let groups: Record<string, unknown>[] = [];
  if (groupBy === "category") {
    groups = all(store.db, `
      SELECT p.category AS "group",
             COUNT(DISTINCT o.id) AS orders,
             SUM(oi.quantity) AS units,
             ROUND(SUM(oi.line_total), 2) AS revenue
      FROM order_items oi
      JOIN orders o ON o.id = oi.order_id
      JOIN products p ON p.id = oi.product_id
      WHERE o.order_date BETWEEN :start AND :end AND o.status NOT IN ('cancelled', 'returned')
      GROUP BY p.category
      ORDER BY revenue DESC`, { start: range.start, end: range.end });
  } else if (groupBy !== "none") {
    const g = GROUP_SQL[groupBy];
    groups = all(store.db, `
      SELECT ${g.key} AS "group",
             COUNT(*) AS orders,
             ROUND(SUM(o.total), 2) AS revenue,
             ROUND(AVG(o.total), 2) AS avg_order_value
      FROM orders o ${g.join}
      WHERE o.order_date BETWEEN :start AND :end AND o.status NOT IN ('cancelled', 'returned')
      GROUP BY 1
      ORDER BY ${groupBy === "month" || groupBy === "week" ? "1" : "revenue DESC"}`, { start: range.start, end: range.end });
  }

  return {
    as_of: store.asOf,
    range,
    revenue_basis: groupBy === "category"
      ? "totals: order totals after discounts and shipping; category groups: item prices before discounts"
      : "order totals after discounts, including shipping; cancelled and returned orders excluded",
    totals,
    previous_period: { range: previous, totals: before },
    change_pct: {
      revenue: pctChange(totals.revenue, before.revenue),
      orders: pctChange(totals.orders, before.orders),
      avg_order_value: pctChange(totals.avg_order_value, before.avg_order_value)
    },
    group_by: groupBy,
    groups
  };
}

// ---------- get_order ----------

export interface GetOrderArgs {
  order_number?: string;
  customer_email?: string;
  limit?: number;
}

const ORDER_COLUMNS = `o.id, o.order_number, o.order_date, o.channel, o.status, o.subtotal, o.discount,
  o.discount_code, o.shipping, o.total`;

export interface OrderRow {
  id: number; order_number: string; order_date: string; channel: string; status: string;
  subtotal: number; discount: number; discount_code: string | null; shipping: number; total: number;
  customer_name?: string; customer_email?: string;
}

function itemsFor(db: DatabaseSync, orderId: number) {
  return all(db, `
    SELECT p.sku, p.name, oi.quantity, oi.unit_price, oi.line_total
    FROM order_items oi JOIN products p ON p.id = oi.product_id
    WHERE oi.order_id = :id ORDER BY oi.id`, { id: orderId });
}

export function getOrder(store: Store, args: GetOrderArgs) {
  if (!args.order_number && !args.customer_email) {
    throw new ToolError("Provide order_number (e.g. KB-101234) or customer_email.");
  }
  if (args.order_number) {
    const order = one<OrderRow>(store.db, `
      SELECT ${ORDER_COLUMNS}, c.first_name || ' ' || c.last_name AS customer_name, c.email AS customer_email
      FROM orders o JOIN customers c ON c.id = o.customer_id
      WHERE o.order_number = :n`, { n: args.order_number.trim().toUpperCase() });
    if (!order) throw new ToolError(`No order found with number ${args.order_number}.`);
    const { id, ...rest } = order;
    return { as_of: store.asOf, orders: [{ ...rest, items: itemsFor(store.db, id) }] };
  }
  const customer = one<{ id: number; name: string; email: string; city: string; country: string }>(store.db, `
    SELECT id, first_name || ' ' || last_name AS name, email, city, country
    FROM customers WHERE lower(email) = lower(:email)`, { email: args.customer_email!.trim() });
  if (!customer) throw new ToolError(`No customer found with email ${args.customer_email}.`);
  const orders = all<OrderRow>(store.db, `
    SELECT ${ORDER_COLUMNS} FROM orders o
    WHERE o.customer_id = :cid ORDER BY o.order_date DESC, o.id DESC LIMIT :limit`,
  { cid: customer.id, limit: args.limit ?? 5 });
  const { id: _cid, ...cust } = customer;
  return {
    as_of: store.asOf,
    customer: cust,
    orders: orders.map(({ id, ...o }) => ({ ...o, items: itemsFor(store.db, id) }))
  };
}

// ---------- create_task (the only write) ----------

export interface CreateTaskArgs {
  title: string;
  customer_id?: number;
  due_date?: string;
  notes?: string;
}

export function createTask(store: Store, args: CreateTaskArgs) {
  if (!store.config.allowWrites) {
    throw new ToolError(
      "Writes are disabled on this server, so no task was created. " +
      "An admin can enable them by starting the server with KITEBIRD_ALLOW_WRITES=1."
    );
  }
  if (args.due_date && !isValidIsoDate(args.due_date)) throw new ToolError(`Invalid due_date "${args.due_date}". Use YYYY-MM-DD.`);
  if (args.customer_id !== undefined) {
    const exists = one(store.db, "SELECT 1 AS ok FROM customers WHERE id = :id", { id: args.customer_id });
    if (!exists) throw new ToolError(`No customer with id ${args.customer_id}.`);
  }
  const tasks = store.tasksDb();
  const created_at = new Date().toISOString();
  const result = tasks.prepare(
    "INSERT INTO tasks (title, customer_id, due_date, notes, created_at) VALUES (:title, :customer_id, :due_date, :notes, :created_at)"
  ).run({
    title: args.title, customer_id: args.customer_id ?? null, due_date: args.due_date ?? null,
    notes: args.notes ?? null, created_at
  });
  return {
    created: true,
    task: { id: Number(result.lastInsertRowid), title: args.title, customer_id: args.customer_id ?? null,
      due_date: args.due_date ?? null, notes: args.notes ?? null, created_at }
  };
}

// ---------- schema resource ----------

export const SCHEMA_DOC = `# Kitebird Outfitters data model (fictional demo data)

All money is USD. Dates are YYYY-MM-DD. "Today" for this dataset is meta.as_of (2026-11-01), so
relative periods such as "last 30 days" are counted back from that date.

- **customers**: id, first_name, last_name, email (example.com), city, country (ISO code), signup_date
- **products**: id, sku, name, category (Footwear, Apparel, Accessories, Outdoor, Kids), price
- **orders**: order_number (KB-1xxxxx), customer_id, order_date, channel (web, instagram, marketplace),
  status (processing, shipped, delivered, returned, cancelled), subtotal, discount, discount_code, shipping, total
- **order_items**: order_id, product_id, quantity, unit_price, line_total

Revenue excludes cancelled and returned orders. Order totals include discounts and shipping;
product and category revenue use item prices before order-level discounts.
`;
