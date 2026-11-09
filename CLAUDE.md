# Kitebird MCP demo

A read-only MCP server that lets Claude answer questions about a fictional online store
(Kitebird Outfitters): customers, orders, products and sales. The data is generated, not real.

## Commands

- `npm run setup` builds and generates `data/kitebird.db` (deterministic, seed 20261101).
- `npm test` builds and runs unit tests plus an end-to-end MCP test. Run it before every commit.
- `npm start` runs the server on stdio. `.mcp.json` starts it for Claude Code in this folder.
- `npm run inspect` opens the MCP Inspector.

## Where things live

- `src/server.ts` registers the tools and their zod input schemas, and connects stdio.
- `src/tools.ts` has one function per tool, `(store, args) => data`. All SQL lives here.
- `src/db.ts` opens `kitebird.db` read-only. `tasks.db` is the only writable store.
- `src/audit.ts` appends every tool call to `logs/audit.jsonl`.
- `src/seed.ts` and `src/catalog.ts` generate the fake data.
- `test/` holds `node:test` tests; `test/mcp.e2e.test.ts` talks to the real server.

## Rules

- Use named SQL parameters only. Never build SQL from input. `ORDER BY` and `GROUP BY` come from the whitelists in `tools.ts`.
- Business data is read-only. A new write must go to `tasks.db`, be off unless `KITEBIRD_ALLOW_WRITES=1`, and set `readOnlyHint: false`.
- Every tool needs bounded zod inputs (number ranges, string lengths, `YYYY-MM-DD` dates), a test, and a row in the README tool table.
- Never write to stdout in `src/` (it is the MCP channel). Log with `console.error`.
- Dates are relative to `meta.as_of` (2026-11-01), not the real current date. Money is USD, 2 decimals.

## Skills in this repo

- `/add-mcp-tool`: add or change a tool the safe way.
- `/weekly-report`: write the weekly sales report from the MCP tools.
- `/safety-review`: audit the code for unsafe SQL, writes, unbounded inputs and secrets.
