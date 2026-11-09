// Appends one JSON line per tool call: what was asked, whether it worked, how long it took.
// Arguments are logged as given (the tools take no secrets); results are summarised, not stored.

import { appendFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

export interface AuditEntry {
  tool: string;
  args: unknown;
  ok: boolean;
  rows?: number;
  error?: string;
  ms: number;
}

export function makeAuditLog(path: string) {
  let ready = false;
  return (entry: AuditEntry) => {
    try {
      if (!ready) {
        mkdirSync(dirname(path), { recursive: true });
        ready = true;
      }
      appendFileSync(path, JSON.stringify({ ts: new Date().toISOString(), ...entry }) + "\n");
    } catch (err) {
      // Never let logging break a tool call; report on stderr (stdout is the MCP channel).
      console.error(`audit log write failed: ${(err as Error).message}`);
    }
  };
}
