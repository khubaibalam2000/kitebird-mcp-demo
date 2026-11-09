// Database access. The store database is ALWAYS opened read-only: no tool can change
// customers, orders or products. Tasks live in a separate database, which is only
// opened for writing when KITEBIRD_ALLOW_WRITES=1.

import { DatabaseSync } from "node:sqlite";
import { existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const fromRepo = (rel: string) => fileURLToPath(new URL(`../../${rel}`, import.meta.url));

export const defaultDbPath = () => fromRepo("data/kitebird.db");
export const defaultTasksDbPath = () => fromRepo("data/tasks.db");
export const defaultAuditPath = () => fromRepo("logs/audit.jsonl");

export interface StoreConfig {
  dbPath: string;
  tasksDbPath: string;
  auditPath: string;
  allowWrites: boolean;
}

export function configFromEnv(env: NodeJS.ProcessEnv = process.env): StoreConfig {
  return {
    dbPath: env.KITEBIRD_DB ?? defaultDbPath(),
    tasksDbPath: env.KITEBIRD_TASKS_DB ?? defaultTasksDbPath(),
    auditPath: env.KITEBIRD_AUDIT_LOG ?? defaultAuditPath(),
    allowWrites: env.KITEBIRD_ALLOW_WRITES === "1"
  };
}

export interface Store {
  db: DatabaseSync;
  asOf: string;
  config: StoreConfig;
  tasksDb: () => DatabaseSync;
  close: () => void;
}

const TASKS_SCHEMA = `
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  customer_id INTEGER,
  due_date TEXT,
  notes TEXT,
  created_at TEXT NOT NULL
);`;

export function openStore(config: StoreConfig = configFromEnv()): Store {
  if (!existsSync(config.dbPath)) {
    throw new Error(`Store database not found at ${config.dbPath}. Run "npm run setup" first.`);
  }
  const db = new DatabaseSync(config.dbPath, { readOnly: true });
  const row = db.prepare("SELECT value FROM meta WHERE key = 'as_of'").get() as { value: string } | undefined;
  if (!row) throw new Error("Store database has no as_of date in its meta table.");

  let tasks: DatabaseSync | undefined;
  const tasksDb = () => {
    if (!config.allowWrites) throw new Error("Writes are disabled.");
    if (!tasks) {
      mkdirSync(dirname(config.tasksDbPath), { recursive: true });
      tasks = new DatabaseSync(config.tasksDbPath);
      tasks.exec(TASKS_SCHEMA);
    }
    return tasks;
  };

  return {
    db,
    asOf: row.value,
    config,
    tasksDb,
    close: () => {
      db.close();
      tasks?.close();
    }
  };
}
