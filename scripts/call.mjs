#!/usr/bin/env node
// Call one tool on the local server through the MCP protocol, exactly like Claude would.
// Usage: npm run call -- find_customers '{"inactive_days": 60, "limit": 5}'

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fileURLToPath } from "node:url";

const [tool, json = "{}"] = process.argv.slice(2);
if (!tool) {
  console.error('Usage: npm run call -- <tool> \'{"arg": "value"}\'');
  process.exit(1);
}

const server = fileURLToPath(new URL("../dist/src/server.js", import.meta.url));
const client = new Client({ name: "kitebird-call", version: "1.0.0" });
await client.connect(new StdioClientTransport({ command: process.execPath, args: [server], env: process.env, stderr: "ignore" }));
try {
  const result = await client.callTool({ name: tool, arguments: JSON.parse(json) });
  const text = result.content?.[0]?.text ?? "";
  if (result.isError) {
    console.error(`Tool error: ${text}`);
    process.exitCode = 1;
  } else {
    console.log(text);
  }
} finally {
  await client.close();
}
