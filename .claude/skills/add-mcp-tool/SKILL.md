---
name: add-mcp-tool
description: Add a new tool to the Kitebird MCP server, or change an existing one, the safe way (bounded schema, parameterized SQL, audit, test, docs). Use when asked to add, extend or change an MCP tool.
---

# Add an MCP tool

1. Pin down the question the tool answers, its inputs, and what it returns. If it's ambiguous, ask one question before writing code.
2. In `src/tools.ts`, add a pure function `(store, args) => data`:
   - Named SQL parameters only (`:name`). Never interpolate input into SQL.
   - If the caller can choose sorting or grouping, map their choice through a whitelist object, like `CUSTOMER_SORTS`.
   - Throw `ToolError` with a plain-English message for bad input or "not found".
   - Include `as_of: store.asOf` in the result, and say how money was calculated if it isn't obvious.
3. In `src/server.ts`, register it with `server.registerTool`:
   - zod inputs with limits: `.int().min().max()` for numbers, `.max()` for strings, the `isoDate` helper for dates.
   - A description that says when to use it, with one example.
   - `annotations: { readOnlyHint: true, openWorldHint: false }` unless it writes.
4. If it writes: write only to `store.tasksDb()` (never the store database), check `store.config.allowWrites` first, and set `readOnlyHint: false`. Add it to the `ask` list in `.claude/settings.json`.
5. Add tests to `test/tools.test.ts`: a happy path, a limit or edge case, and an injection attempt. If it changes the tool list, update `test/mcp.e2e.test.ts`.
6. Add a row to the tool table in `README.md`.
7. Run `npm test`. Fix failures before you say you're done, and show the passing output.
