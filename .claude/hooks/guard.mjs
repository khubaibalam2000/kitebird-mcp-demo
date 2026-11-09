#!/usr/bin/env node
// PreToolUse hook for Bash. Claude Code sends the pending command as JSON on stdin.
// Exit code 2 blocks the command and shows the reason to Claude; exit 0 lets it run.
// Permission rules in settings.json are the first line of defence; this hook catches
// variations they can miss (flags in a different order, chained commands, aliases).

import { execSync } from "node:child_process";

export const RULES = [
  {
    test: (cmd) => /\bgit\s+push\b/.test(cmd) && /(\s|^)(-f|--force|--force-with-lease)(\s|$)/.test(cmd),
    reason: "Force-pushing is blocked in this repo. Push a new commit instead."
  },
  {
    test: (cmd, branch) => /\bgit\s+push\b/.test(cmd) && (/\b(main|master)\b/.test(cmd) || ["main", "master"].includes(branch)),
    reason: "Pushing to main is blocked. Create a branch (git switch -c my-change) and open a pull request."
  },
  {
    test: (cmd) => /\brm\s+-[a-z]*(r[a-z]*f|f[a-z]*r)/i.test(cmd),
    reason: "Recursive force-delete (rm -rf) is blocked. Delete specific files instead."
  },
  {
    test: (cmd) => /\bsqlite3\b/.test(cmd) && /kitebird\.db/.test(cmd) && /\b(insert|update|delete|drop|alter|create|replace)\b/i.test(cmd),
    reason: "kitebird.db is read-only business data. Change the generator in src/seed.ts and run npm run seed instead."
  },
  {
    test: (cmd) => /\b(cat|type|more|less|head|tail|Get-Content)\b[^|;&]*\.env\b/.test(cmd),
    reason: "Reading .env files is blocked so secrets never enter the conversation."
  }
];

export function check(command, branch = "") {
  for (const rule of RULES) {
    if (rule.test(command, branch)) return rule.reason;
  }
  return null;
}

function currentBranch() {
  try {
    return execSync("git rev-parse --abbrev-ref HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return "";
  }
}

async function main() {
  let input = "";
  for await (const chunk of process.stdin) input += chunk;
  let command = "";
  try {
    command = JSON.parse(input)?.tool_input?.command ?? "";
  } catch {
    process.exit(0); // not our input format: don't block
  }
  const reason = check(command, /\bgit\s+push\b/.test(command) ? currentBranch() : "");
  if (reason) {
    process.stderr.write(`Blocked by .claude/hooks/guard.mjs: ${reason}\n`);
    process.exit(2);
  }
  process.exit(0);
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("guard.mjs")) {
  main();
}
