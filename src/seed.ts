// Generates the fake Kitebird Outfitters store database.
// Deterministic: the same seed always produces the same customers, orders and totals,
// so demo answers and tests are reproducible.

import { DatabaseSync } from "node:sqlite";
import { mkdirSync, rmSync, existsSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  PRODUCTS, CATEGORY_WEIGHT, SKU_PREFIX, FIRST_NAMES, LAST_NAMES, CITIES, MONTH_SEASONALITY, CHANNELS,
  type ProductSpec
} from "./catalog.js";
import { addDays, daysInMonth, toIso } from "./dates.js";
import { defaultDbPath } from "./db.js";

export const AS_OF = "2026-11-01";
export const DEFAULT_SEED = 20261101;
const WINDOW_START = "2025-05-01";
const CUSTOMER_COUNT = 300;

export const SCHEMA_SQL = `
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE products (
  id INTEGER PRIMARY KEY,
  sku TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  price REAL NOT NULL,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE customers (
  id INTEGER PRIMARY KEY,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  city TEXT NOT NULL,
  country TEXT NOT NULL,
  signup_date TEXT NOT NULL
);
CREATE TABLE orders (
  id INTEGER PRIMARY KEY,
  order_number TEXT NOT NULL UNIQUE,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  order_date TEXT NOT NULL,
  channel TEXT NOT NULL,
  status TEXT NOT NULL,
  subtotal REAL NOT NULL,
  discount REAL NOT NULL,
  shipping REAL NOT NULL,
  total REAL NOT NULL,
  discount_code TEXT
);
CREATE TABLE order_items (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  product_id INTEGER NOT NULL REFERENCES products(id),
  quantity INTEGER NOT NULL,
  unit_price REAL NOT NULL,
  line_total REAL NOT NULL
);
CREATE INDEX idx_orders_customer ON orders(customer_id);
CREATE INDEX idx_orders_date ON orders(order_date);
CREATE INDEX idx_items_order ON order_items(order_id);
CREATE INDEX idx_items_product ON order_items(product_id);
`;

// Small, fast, seedable PRNG (mulberry32).
function makeRng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const between = (min: number, max: number) => min + (max - min) * next();
  const int = (min: number, max: number) => Math.floor(between(min, max + 1));
  const pick = <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)] as T;
  const weighted = <T>(items: ReadonlyArray<readonly [T, number]>): T => {
    const total = items.reduce((s, [, w]) => s + w, 0);
    let r = next() * total;
    for (const [item, w] of items) {
      r -= w;
      if (r <= 0) return item;
    }
    return items[items.length - 1]![0];
  };
  const poisson = (lambda: number) => {
    const limit = Math.exp(-lambda);
    let k = 0;
    let p = 1;
    do { k++; p *= next(); } while (p > limit);
    return k - 1;
  };
  return { next, between, int, pick, weighted, poisson };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

function seasonalBoost(spec: ProductSpec, month: number): number {
  if (spec.season === "winter") return [11, 12, 1, 2].includes(month) ? 2.2 : 0.6;
  if (spec.season === "summer") return [5, 6, 7, 8].includes(month) ? 1.9 : 0.6;
  return 1;
}

interface OrderDraft {
  customerId: number;
  date: string;
  channel: string;
  status: string;
  items: Array<{ productId: number; quantity: number; unitPrice: number }>;
  discountCode: string | null;
  discountRate: number;
}

export interface SeedSummary {
  products: number;
  customers: number;
  orders: number;
  orderItems: number;
  asOf: string;
}

export function generateStore(dbPath: string, seed = DEFAULT_SEED): SeedSummary {
  const rng = makeRng(seed);
  mkdirSync(dirname(dbPath), { recursive: true });
  for (const suffix of ["", "-wal", "-shm", "-journal"]) {
    if (existsSync(dbPath + suffix)) rmSync(dbPath + suffix);
  }

  const db = new DatabaseSync(dbPath);
  db.exec(SCHEMA_SQL);

  // Products, with a stable popularity weight each.
  const skuCounters: Record<string, number> = {};
  const products = PRODUCTS.map((spec, i) => {
    const prefix = SKU_PREFIX[spec.category];
    skuCounters[prefix] = (skuCounters[prefix] ?? 0) + 1;
    const popularity = CATEGORY_WEIGHT[spec.category] * Math.exp(rng.between(-0.9, 0.9));
    return { id: i + 1, sku: `KB-${prefix}-${String(skuCounters[prefix]).padStart(3, "0")}`, spec, popularity };
  });

  // Customers with a buying rate, a signup date and (for some) a date they stopped buying.
  const usedEmails = new Set<string>();
  const customers = Array.from({ length: CUSTOMER_COUNT }, (_, i) => {
    const first = rng.pick(FIRST_NAMES);
    const last = rng.pick(LAST_NAMES);
    let email = `${first}.${last}`.toLowerCase().replace(/[^a-z.]/g, "") + "@example.com";
    for (let n = 2; usedEmails.has(email); n++) {
      email = `${first}.${last}${n}`.toLowerCase().replace(/[^a-z0-9.]/g, "") + "@example.com";
    }
    usedEmails.add(email);
    const [city, country] = rng.weighted(CITIES.map(([c, k, w]) => [[c, k] as const, w] as const));
    const tier = rng.next();
    const rate = tier < 0.05 ? rng.between(1.5, 2.5) : tier < 0.3 ? rng.between(0.6, 1.2) : rng.between(0.25, 0.6);
    const signup = addDays("2025-02-01", rng.int(0, 600));
    const churnDate = rng.next() < 0.35 ? addDays(signup, rng.int(45, 420)) : null;
    return { id: i + 1, first, last, email, city, country, signup, rate, churnDate };
  });

  // Simulate orders month by month.
  const drafts: OrderDraft[] = [];
  const [startYear, startMonth] = WINDOW_START.split("-").map(Number) as [number, number];
  const lastDay = addDays(AS_OF, -1);
  for (let y = startYear, m = startMonth; `${y}-${String(m).padStart(2, "0")}` <= lastDay.slice(0, 7); m === 12 ? (y++, m = 1) : m++) {
    const monthKey = `${y}-${String(m).padStart(2, "0")}`;
    const season = MONTH_SEASONALITY[m] ?? 1;
    const weights = products.map((p) => [p, p.popularity * seasonalBoost(p.spec, m)] as const);
    for (const c of customers) {
      const count = rng.poisson(c.rate * season);
      for (let k = 0; k < count; k++) {
        const date = `${monthKey}-${String(rng.int(1, daysInMonth(y, m))).padStart(2, "0")}`;
        if (date < c.signup || date > lastDay || (c.churnDate && date > c.churnDate)) continue;
        const lineCount = rng.weighted([[1, 55], [2, 28], [3, 12], [4, 5]] as const);
        const items = new Map<number, { productId: number; quantity: number; unitPrice: number }>();
        for (let l = 0; l < lineCount; l++) {
          const p = rng.weighted(weights);
          const existing = items.get(p.id);
          if (existing) existing.quantity += 1;
          else items.set(p.id, { productId: p.id, quantity: rng.next() < 0.15 ? 2 : 1, unitPrice: p.spec.price });
        }
        drafts.push({
          customerId: c.id, date, channel: rng.weighted(CHANNELS), status: "", items: [...items.values()],
          discountCode: null, discountRate: 0
        });
      }
    }
  }

  drafts.sort((a, b) => (a.date === b.date ? a.customerId - b.customerId : a.date < b.date ? -1 : 1));

  // Discounts and statuses depend on history and recency.
  const seenCustomers = new Set<number>();
  for (const d of drafts) {
    const firstOrder = !seenCustomers.has(d.customerId);
    seenCustomers.add(d.customerId);
    if (d.date >= "2025-11-24" && d.date <= "2025-12-01" && rng.next() < 0.4) {
      d.discountCode = "BF20"; d.discountRate = 0.2;
    } else if (firstOrder && rng.next() < 0.3) {
      d.discountCode = "WELCOME15"; d.discountRate = 0.15;
    } else if (rng.next() < 0.08) {
      d.discountCode = "KITE10"; d.discountRate = 0.1;
    }
    const age = Math.round((Date.parse(AS_OF) - Date.parse(d.date)) / 86_400_000);
    if (age <= 3) d.status = rng.next() < 0.4 ? "processing" : "shipped";
    else if (age <= 7) d.status = rng.next() < 0.7 ? "shipped" : "delivered";
    else {
      const r = rng.next();
      d.status = r < 0.04 ? "cancelled" : r < 0.1 ? "returned" : "delivered";
    }
  }

  const insertMeta = db.prepare("INSERT INTO meta (key, value) VALUES (?, ?)");
  const insertProduct = db.prepare("INSERT INTO products (id, sku, name, category, price) VALUES (?, ?, ?, ?, ?)");
  const insertCustomer = db.prepare(
    "INSERT INTO customers (id, first_name, last_name, email, city, country, signup_date) VALUES (?, ?, ?, ?, ?, ?, ?)"
  );
  const insertOrder = db.prepare(
    `INSERT INTO orders (id, order_number, customer_id, order_date, channel, status, subtotal, discount, shipping, total, discount_code)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertItem = db.prepare(
    "INSERT INTO order_items (order_id, product_id, quantity, unit_price, line_total) VALUES (?, ?, ?, ?, ?)"
  );

  let itemCount = 0;
  db.exec("BEGIN");
  try {
    insertMeta.run("as_of", AS_OF);
    insertMeta.run("seed", String(seed));
    insertMeta.run("currency", "USD");
    insertMeta.run("note", "Fictional data generated for a demo. No real people or businesses.");
    for (const p of products) insertProduct.run(p.id, p.sku, p.spec.name, p.spec.category, p.spec.price);
    for (const c of customers) insertCustomer.run(c.id, c.first, c.last, c.email, c.city, c.country, c.signup);
    drafts.forEach((d, i) => {
      const id = i + 1;
      const subtotal = round2(d.items.reduce((s, it) => s + it.quantity * it.unitPrice, 0));
      const discount = round2(subtotal * d.discountRate);
      const shipping = subtotal - discount >= 75 ? 0 : 6.5;
      const total = round2(subtotal - discount + shipping);
      insertOrder.run(id, `KB-${100000 + id}`, d.customerId, d.date, d.channel, d.status, subtotal, discount, shipping, total, d.discountCode);
      for (const it of d.items) {
        insertItem.run(id, it.productId, it.quantity, it.unitPrice, round2(it.quantity * it.unitPrice));
        itemCount++;
      }
    });
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  } finally {
    db.close();
  }

  return { products: products.length, customers: customers.length, orders: drafts.length, orderItems: itemCount, asOf: AS_OF };
}

// Run as a script: `npm run seed`
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const target = process.env.KITEBIRD_DB ?? defaultDbPath();
  const summary = generateStore(target);
  console.error(
    `Kitebird store generated at ${target}\n` +
    `  ${summary.products} products · ${summary.customers} customers · ${summary.orders} orders · ${summary.orderItems} order lines\n` +
    `  data as of ${summary.asOf} (generated ${toIso(new Date())})`
  );
}
