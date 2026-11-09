// End-to-end: start the real server over stdio and talk to it with the official MCP client,
// exactly as Claude Desktop or Claude Code would.

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { tempStoreConfig } from "./helpers.js";

const config = tempStoreConfig();
const serverPath = fileURLToPath(new URL("../src/server.js", import.meta.url));
const client = new Client({ name: "kitebird-e2e", version: "1.0.0" });

before(async () => {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [serverPath],
    env: { ...process.env, KITEBIRD_DB: config.dbPath, KITEBIRD_TASKS_DB: config.tasksDbPath, KITEBIRD_AUDIT_LOG: config.auditPath, KITEBIRD_ALLOW_WRITES: "0" } as Record<string, string>,
    stderr: "pipe"
  });
  await client.connect(transport);
});

after(async () => {
  await client.close();
});

const text = (r: unknown) => ((r as { content: Array<{ text: string }> }).content[0]!.text);

test("exposes the five tools with read-only hints", async () => {
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), ["create_task", "find_customers", "get_order", "sales_summary", "top_products"]);
  for (const t of tools) {
    assert.equal(t.annotations?.readOnlyHint, t.name !== "create_task", `${t.name} readOnlyHint`);
  }
});

test("answers a business question through the protocol", async () => {
  const r = await client.callTool({ name: "find_customers", arguments: { inactive_days: 60, min_lifetime_spend: 300, limit: 5 } });
  assert.notEqual(r.isError, true);
  const data = JSON.parse(text(r));
  assert.ok(data.customers.length > 0);
  assert.equal(data.as_of, "2026-11-01");
});

test("rejects invalid input before it reaches the database", async () => {
  const r = await client.callTool({ name: "get_order", arguments: { order_number: "1; DROP TABLE orders" } });
  assert.equal(r.isError, true);
});

test("the write tool reports that writes are disabled", async () => {
  const r = await client.callTool({ name: "create_task", arguments: { title: "Follow up" } });
  assert.equal(r.isError, true);
  assert.match(text(r), /disabled/);
});

test("serves the schema resource", async () => {
  const r = await client.readResource({ uri: "kitebird://schema" });
  assert.match(String((r.contents[0] as { text: string }).text), /order_items/);
});

test("writes an audit line for every call", () => {
  const lines = readFileSync(config.auditPath, "utf8").trim().split("\n").map((l) => JSON.parse(l));
  const tools = lines.map((l) => l.tool);
  assert.ok(tools.includes("find_customers") && tools.includes("create_task"));
  assert.equal(lines.find((l) => l.tool === "create_task").ok, false);
});
