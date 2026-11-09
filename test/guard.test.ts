// Tests for the Claude Code safety hook in .claude/hooks/guard.mjs.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const hookUrl = new URL("../../.claude/hooks/guard.mjs", import.meta.url);
const { check } = (await import(hookUrl.href)) as { check: (cmd: string, branch?: string) => string | null };

test("blocks risky commands", () => {
  for (const cmd of [
    "git push --force origin feature",
    "git push origin main",
    "rm -rf data",
    "rm -Rf ./dist",
    "sqlite3 data/kitebird.db \"DELETE FROM orders\"",
    "cat .env"
  ]) {
    assert.ok(check(cmd), `should block: ${cmd}`);
  }
  assert.ok(check("git push", "main"), "push from main branch");
});

test("allows normal work", () => {
  for (const cmd of ["npm test", "git push origin feature/new-tool", "rm dist/old.js", "sqlite3 data/kitebird.db \"SELECT COUNT(*) FROM orders\"", "cat README.md"]) {
    assert.equal(check(cmd, "feature/new-tool"), null, `should allow: ${cmd}`);
  }
});

test("exits with code 2 and a reason when run as a hook", () => {
  const hook = fileURLToPath(hookUrl);
  const blocked = spawnSync(process.execPath, [hook], { input: JSON.stringify({ tool_name: "Bash", tool_input: { command: "rm -rf /" } }) });
  assert.equal(blocked.status, 2);
  assert.match(blocked.stderr.toString(), /rm -rf/);
  const allowed = spawnSync(process.execPath, [hook], { input: JSON.stringify({ tool_name: "Bash", tool_input: { command: "npm test" } }) });
  assert.equal(allowed.status, 0);
});
