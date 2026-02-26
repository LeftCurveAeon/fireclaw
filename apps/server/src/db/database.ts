import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

const dataDir = path.resolve(process.cwd(), "apps/server/data");
const dbPath = path.join(dataDir, "firewall.db");

let db: Database.Database | null = null;

export const getDb = (): Database.Database => {
  if (db) {
    return db;
  }

  fs.mkdirSync(dataDir, { recursive: true });
  db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");

  migrate(db);
  return db;
};

const migrate = (conn: Database.Database): void => {
  conn.exec(`
    CREATE TABLE IF NOT EXISTS config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      field TEXT NOT NULL,
      pattern TEXT NOT NULL,
      is_regex INTEGER NOT NULL DEFAULT 0,
      case_sensitive INTEGER NOT NULL DEFAULT 0,
      action TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS blacklist (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      value TEXT NOT NULL,
      type TEXT NOT NULL,
      notes TEXT,
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(value, type)
    );

    CREATE TABLE IF NOT EXISTS quarantine_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      direction TEXT NOT NULL,
      from_addr TEXT NOT NULL,
      to_addr TEXT NOT NULL,
      subject TEXT NOT NULL,
      reason TEXT NOT NULL,
      raw_message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'quarantined',
      matched_rules TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      imap_uid INTEGER
    );

    CREATE TABLE IF NOT EXISTS sync_state (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS client_deleted_uids (
      uid INTEGER PRIMARY KEY,
      mailbox TEXT NOT NULL DEFAULT 'INBOX',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  try {
    conn.exec("ALTER TABLE quarantine_messages ADD COLUMN imap_uid INTEGER");
  } catch {
    // Column already exists (e.g. new schema or re-run)
  }
};

/** Creates a full backup of the database and returns it as a buffer. Uses a temp file then reads and deletes it. */
export const createBackupBuffer = async (): Promise<Buffer> => {
  const conn = getDb();
  const tempPath = path.join(dataDir, `backup-${Date.now()}.db`);
  try {
    await conn.backup(tempPath);
    const buf = fs.readFileSync(tempPath);
    return buf;
  } finally {
    try {
      fs.unlinkSync(tempPath);
    } catch {
      // Ignore if already removed
    }
  }
};
