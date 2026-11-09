---
name: safety-review
description: Review this codebase for unsafe patterns before a release or when asked to check safety. Covers SQL built from strings, writes to business data, unbounded inputs, stdout misuse and secrets.
---

# Safety review

Check each point and cite `file:line` for anything you find.

1. **SQL:** every query in `src/` uses named parameters. Look for template literals or `+` that put input into SQL. `ORDER BY` and `GROUP BY` may only use whitelist values.
2. **Writes:** `kitebird.db` is opened with `readOnly: true`. Only `tasks.db` is writable, and every write checks `allowWrites`.
3. **Inputs:** every tool schema in `src/server.ts` bounds its numbers, string lengths and dates.
4. **Protocol:** no `console.log` or `process.stdout.write` in `src/`, because stdout is the MCP channel.
5. **Secrets:** no keys, tokens or passwords in code, tests or committed files; `.env` is in `.gitignore`.
6. **Guard rails:** `.claude/settings.json` asks before `create_task` and git pushes, and `.claude/hooks/guard.mjs` is still wired up.
7. Run `npm test` and include the result.

Report a table of findings (severity, file:line, issue, suggested fix). If there are none, say "No issues found" and list what you checked.
