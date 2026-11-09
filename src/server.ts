#!/usr/bin/env node
// Kitebird MCP server: lets Claude answer questions about the store's data over stdio.
// stdout carries the MCP protocol, so all logging goes to stderr.

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { openStore, configFromEnv, type Store } from "./db.js";
import { makeAuditLog } from "./audit.js";
import {
  PERIODS, CUSTOMER_SORTS, PRODUCT_RANKS, SUMMARY_GROUPS, SCHEMA_DOC, ToolError,
  findCustomers, topProducts, salesSummary, getOrder, createTask
} from "./tools.js";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const rangeFields = {
  period: z.enum(PERIODS).optional().describe("Relative period counted back from the data's as-of date. Ignored if start_date or end_date is given."),
  start_date: isoDate.optional().describe("Inclusive start date, YYYY-MM-DD"),
  end_date: isoDate.optional().describe("Inclusive end date, YYYY-MM-DD")
};

export function createServer(store: Store) {
  const audit = makeAuditLog(store.config.auditPath);
  const server = new McpServer(
    { name: "kitebird-store", version: "1.0.0" },
    {
      instructions:
        `Read-only access to the Kitebird Outfitters store (fictional demo data). The data's "today" is ${store.asOf}: ` +
        "interpret relative dates from that day. Money is USD. Use only numbers returned by the tools. " +
        "create_task is the only write and may be disabled; ask the user before calling it."
    }
  );

  // Wraps every tool: validation errors become readable messages, and every call is audited.
  function run<A>(tool: string, fn: (store: Store, args: A) => unknown) {
    return async (args: A) => {
      const t0 = performance.now();
      try {
        const result = fn(store, args);
        const rows = countRows(result);
        audit({ tool, args, ok: true, rows, ms: Math.round(performance.now() - t0) });
        return { content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }] };
      } catch (err) {
        const message = err instanceof ToolError ? err.message : `Unexpected error: ${(err as Error).message}`;
        audit({ tool, args, ok: false, error: message, ms: Math.round(performance.now() - t0) });
        return { isError: true, content: [{ type: "text" as const, text: message }] };
      }
    };
  }

  server.registerTool("find_customers", {
    title: "Find customers",
    description:
      "Find customers by inactivity, lifetime spend, city or country. Returns order count, lifetime spend, " +
      "last order date and days since last order. Example: inactive_days=60 finds customers who haven't ordered in 60+ days.",
    inputSchema: {
      inactive_days: z.number().int().min(1).max(3650).optional().describe("Only customers whose last order was at least this many days ago"),
      min_lifetime_spend: z.number().min(0).max(1_000_000).optional().describe("Minimum lifetime spend in USD"),
      city: z.string().min(1).max(60).optional(),
      country: z.string().length(2).optional().describe("ISO country code, e.g. PK, AE, GB"),
      sort_by: z.enum(Object.keys(CUSTOMER_SORTS) as [keyof typeof CUSTOMER_SORTS]).optional(),
      limit: z.number().int().min(1).max(100).optional().describe("Default 20")
    },
    annotations: { readOnlyHint: true, openWorldHint: false }
  }, run("find_customers", findCustomers));

  server.registerTool("top_products", {
    title: "Top products",
    description: "Best-selling products for a period, ranked by revenue or units, optionally within one category.",
    inputSchema: {
      ...rangeFields,
      category: z.enum(["Footwear", "Apparel", "Accessories", "Outdoor", "Kids"]).optional(),
      rank_by: z.enum(Object.keys(PRODUCT_RANKS) as [keyof typeof PRODUCT_RANKS]).optional(),
      limit: z.number().int().min(1).max(60).optional().describe("Default 10")
    },
    annotations: { readOnlyHint: true, openWorldHint: false }
  }, run("top_products", topProducts));

  server.registerTool("sales_summary", {
    title: "Sales summary",
    description:
      "Revenue, orders, average order value and unique customers for a period, compared with the previous period " +
      "of the same length, optionally grouped by month, week, channel, country or category.",
    inputSchema: {
      ...rangeFields,
      group_by: z.enum(SUMMARY_GROUPS).optional().describe("Default month")
    },
    annotations: { readOnlyHint: true, openWorldHint: false }
  }, run("sales_summary", salesSummary));

  server.registerTool("get_order", {
    title: "Look up orders",
    description: "Look up one order by its number (e.g. KB-101234) or a customer's recent orders by email, with line items.",
    inputSchema: {
      order_number: z.string().regex(/^KB-\d{6}$/i, "Order numbers look like KB-101234").optional(),
      customer_email: z.string().email().max(120).optional(),
      limit: z.number().int().min(1).max(20).optional().describe("For customer_email: how many recent orders (default 5)")
    },
    annotations: { readOnlyHint: true, openWorldHint: false }
  }, run("get_order", getOrder));

  server.registerTool("create_task", {
    title: "Create follow-up task",
    description:
      "Create a follow-up task, optionally linked to a customer. This is the only tool that writes, and only to a " +
      "separate tasks list, never to customer or order data. It is disabled unless the server runs with KITEBIRD_ALLOW_WRITES=1.",
    inputSchema: {
      title: z.string().min(3).max(200),
      customer_id: z.number().int().min(1).optional(),
      due_date: isoDate.optional(),
      notes: z.string().max(1000).optional()
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }
  }, run("create_task", createTask));

  server.registerResource("schema", "kitebird://schema", {
    title: "Kitebird data model",
    description: "Tables, fields and how revenue is calculated",
    mimeType: "text/markdown"
  }, async (uri) => ({ contents: [{ uri: uri.href, mimeType: "text/markdown", text: SCHEMA_DOC }] }));

  return server;
}

function countRows(result: unknown): number | undefined {
  if (!result || typeof result !== "object") return undefined;
  for (const key of ["customers", "products", "groups", "orders"]) {
    const v = (result as Record<string, unknown>)[key];
    if (Array.isArray(v)) return v.length;
  }
  return undefined;
}

async function main() {
  let store: Store;
  try {
    store = openStore(configFromEnv());
  } catch (err) {
    console.error((err as Error).message);
    process.exit(1);
  }
  const server = createServer(store);
  await server.connect(new StdioServerTransport());
  console.error(`kitebird-store MCP server ready (data as of ${store.asOf}, writes ${store.config.allowWrites ? "ENABLED" : "disabled"})`);
  const shutdown = () => { store.close(); process.exit(0); };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
