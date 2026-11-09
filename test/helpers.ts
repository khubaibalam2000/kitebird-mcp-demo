import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generateStore } from "../src/seed.js";
import { openStore, type StoreConfig } from "../src/db.js";

export function tempStoreConfig(allowWrites = false): StoreConfig {
  const dir = mkdtempSync(join(tmpdir(), "kitebird-test-"));
  const dbPath = join(dir, "kitebird.db");
  generateStore(dbPath);
  return { dbPath, tasksDbPath: join(dir, "tasks.db"), auditPath: join(dir, "audit.jsonl"), allowWrites };
}

export function tempStore(allowWrites = false) {
  return openStore(tempStoreConfig(allowWrites));
}
