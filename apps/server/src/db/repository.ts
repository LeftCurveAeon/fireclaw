import { getDb } from "./database.js";
import { defaultRules } from "./defaultRules.js";
import type {
  AppConfig,
  BlacklistEntry,
  QuarantineMessage,
  Rule,
  RuleAction,
  RuleField,
} from "../types/index.js";

const bool = (value: string): boolean => value === "true" || value === "1";

const numberFrom = (value: string, fallback: number): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const getEnv = (key: string, fallback: string): string => process.env[key] ?? fallback;

const defaultConfig = (): Record<string, string> => ({
  apiPort: getEnv("API_PORT", "8787"),
  smtpListenPort: getEnv("SMTP_LISTEN_PORT", "2525"),
  imapProxyListenPort: getEnv("IMAP_PROXY_LISTEN_PORT", "1143"),
  imapProxyEnabled: getEnv("IMAP_PROXY_ENABLED", "true"),
  imapPollEnabled: getEnv("IMAP_POLL_ENABLED", "true"),
  imapPollIntervalSec: getEnv("IMAP_POLL_INTERVAL_SEC", "45"),
  quarantineMailbox: getEnv("QUARANTINE_MAILBOX", "OC-QUARANTINE"),
  upstreamSmtpHost: getEnv("UPSTREAM_SMTP_HOST", "smtp.gmail.com"),
  upstreamSmtpPort: getEnv("UPSTREAM_SMTP_PORT", "587"),
  upstreamSmtpSecure: getEnv("UPSTREAM_SMTP_SECURE", "false"),
  upstreamSmtpUser: getEnv("UPSTREAM_SMTP_USER", ""),
  upstreamSmtpPass: getEnv("UPSTREAM_SMTP_PASS", ""),
  upstreamImapHost: getEnv("UPSTREAM_IMAP_HOST", "imap.gmail.com"),
  upstreamImapPort: getEnv("UPSTREAM_IMAP_PORT", "993"),
  upstreamImapSecure: getEnv("UPSTREAM_IMAP_SECURE", "true"),
  upstreamImapTlsRejectUnauthorized: getEnv("UPSTREAM_IMAP_TLS_REJECT_UNAUTHORIZED", "true"),
  upstreamImapRejectMailbox: getEnv("UPSTREAM_IMAP_REJECT_MAILBOX", "[Gmail]/Trash"),
  upstreamImapUser: getEnv("UPSTREAM_IMAP_USER", ""),
  upstreamImapPass: getEnv("UPSTREAM_IMAP_PASS", ""),
  smtpAuthUser: getEnv("SMTP_AUTH_USER", ""),
  smtpAuthPass: getEnv("SMTP_AUTH_PASS", ""),
  imapAuthUser: getEnv("IMAP_AUTH_USER", ""),
  imapAuthPass: getEnv("IMAP_AUTH_PASS", ""),
  frontendOrigin: getEnv("FRONTEND_ORIGIN", "http://localhost:3000"),
  preventClientDeletion: getEnv("PREVENT_CLIENT_DELETION", "false"),
});

export const ensureDefaultConfig = (): void => {
  const db = getDb();
  const insert = db.prepare(`
    INSERT INTO config (key, value)
    VALUES (@key, @value)
    ON CONFLICT(key) DO NOTHING
  `);

  const tx = db.transaction(() => {
    const defaults = defaultConfig();
    for (const [key, value] of Object.entries(defaults)) {
      insert.run({ key, value });
    }
  });

  tx();
};

/** Seeds default rules if no rules exist in the database */
export const ensureDefaultRules = (): void => {
  const db = getDb();

  // Check if any rules exist
  const count = db.prepare("SELECT COUNT(*) as count FROM rules").get() as { count: number };

  if (count.count > 0) {
    return; // Rules already exist, don't seed
  }

  // eslint-disable-next-line no-console
  console.log("[db] Seeding default rules...");

  const insert = db.prepare(`
    INSERT INTO rules (name, field, pattern, is_regex, case_sensitive, action, enabled)
    VALUES (@name, @field, @pattern, @isRegex, @caseSensitive, @action, @enabled)
  `);

  const tx = db.transaction(() => {
    for (const rule of defaultRules) {
      insert.run({
        name: rule.name,
        field: rule.field,
        pattern: rule.pattern,
        isRegex: rule.isRegex ? 1 : 0,
        caseSensitive: rule.caseSensitive ? 1 : 0,
        action: rule.action,
        enabled: rule.enabled ? 1 : 0,
      });
    }
  });

  tx();

  // eslint-disable-next-line no-console
  console.log(`[db] Seeded ${defaultRules.length} default rules`);
};

/** Clears all data (rules, blacklist, quarantine, sync state). Configuration is preserved. */
export const resetDatabase = (): void => {
  const db = getDb();
  const tx = db.transaction(() => {
    db.prepare("DELETE FROM rules").run();
    db.prepare("DELETE FROM blacklist").run();
    db.prepare("DELETE FROM quarantine_messages").run();
    db.prepare("DELETE FROM sync_state").run();
  });
  tx();
};

/** Clears only quarantine messages and sync state so quarantine can be recomputed with current rules. */
export const clearQuarantineOnly = (): void => {
  const db = getDb();
  const tx = db.transaction(() => {
    db.prepare("DELETE FROM quarantine_messages").run();
    db.prepare("DELETE FROM sync_state").run();
  });
  tx();
};

export const getConfig = (): AppConfig => {
  const db = getDb();
  const rows = db
    .prepare("SELECT key, value FROM config")
    .all() as Array<{ key: string; value: string }>;

  const configMap = Object.fromEntries(rows.map((row) => [row.key, row.value]));
  const defaults = defaultConfig();
  const merged: Record<string, string> = { ...defaults, ...configMap };

  return {
    apiPort: numberFrom(merged.apiPort, 8787),
    smtpListenPort: numberFrom(merged.smtpListenPort, 2525),
    imapProxyListenPort: numberFrom(merged.imapProxyListenPort, 1143),
    imapProxyEnabled: bool(merged.imapProxyEnabled),
    imapPollEnabled: bool(merged.imapPollEnabled),
    imapPollIntervalSec: numberFrom(merged.imapPollIntervalSec, 45),
    quarantineMailbox: merged.quarantineMailbox,
    upstreamSmtpHost: merged.upstreamSmtpHost,
    upstreamSmtpPort: numberFrom(merged.upstreamSmtpPort, 587),
    upstreamSmtpSecure: bool(merged.upstreamSmtpSecure),
    upstreamSmtpUser: merged.upstreamSmtpUser,
    upstreamSmtpPass: merged.upstreamSmtpPass,
    upstreamImapHost: merged.upstreamImapHost,
    upstreamImapPort: numberFrom(merged.upstreamImapPort, 993),
    upstreamImapSecure: bool(merged.upstreamImapSecure),
    upstreamImapTlsRejectUnauthorized: bool(merged.upstreamImapTlsRejectUnauthorized),
    upstreamImapRejectMailbox: merged.upstreamImapRejectMailbox,
    upstreamImapUser: merged.upstreamImapUser,
    upstreamImapPass: merged.upstreamImapPass,
    smtpAuthUser: merged.smtpAuthUser,
    smtpAuthPass: merged.smtpAuthPass,
    imapAuthUser: merged.imapAuthUser,
    imapAuthPass: merged.imapAuthPass,
    frontendOrigin: merged.frontendOrigin,
    preventClientDeletion: bool(merged.preventClientDeletion),
  };
};

export const listConfigEntries = (): Array<{ key: string; value: string }> => {
  const db = getDb();
  return db
    .prepare("SELECT key, value FROM config ORDER BY key ASC")
    .all() as Array<{ key: string; value: string }>;
};

export const upsertConfig = (entries: Record<string, string>): void => {
  const db = getDb();
  const stmt = db.prepare(`
    INSERT INTO config (key, value, updated_at)
    VALUES (@key, @value, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET
      value = excluded.value,
      updated_at = datetime('now')
  `);

  const tx = db.transaction(() => {
    for (const [key, value] of Object.entries(entries)) {
      stmt.run({ key, value });
    }
  });

  tx();
};

const normalizeRule = (row: {
  id: number;
  name: string;
  field: RuleField;
  pattern: string;
  is_regex: number;
  case_sensitive: number;
  action: RuleAction;
  enabled: number;
  created_at: string;
}): Rule => ({
  id: row.id,
  name: row.name,
  field: row.field,
  pattern: row.pattern,
  isRegex: !!row.is_regex,
  caseSensitive: !!row.case_sensitive,
  action: row.action,
  enabled: !!row.enabled,
  createdAt: row.created_at,
});

export const listRules = (): Rule[] => {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM rules ORDER BY id DESC").all() as Array<{
    id: number;
    name: string;
    field: RuleField;
    pattern: string;
    is_regex: number;
    case_sensitive: number;
    action: RuleAction;
    enabled: number;
    created_at: string;
  }>;

  return rows.map(normalizeRule);
};

export const createRule = (input: Omit<Rule, "id" | "createdAt">): Rule => {
  const db = getDb();
  const result = db
    .prepare(
      `INSERT INTO rules (name, field, pattern, is_regex, case_sensitive, action, enabled)
       VALUES (@name, @field, @pattern, @isRegex, @caseSensitive, @action, @enabled)`
    )
    .run({
      name: input.name,
      field: input.field,
      pattern: input.pattern,
      isRegex: input.isRegex ? 1 : 0,
      caseSensitive: input.caseSensitive ? 1 : 0,
      action: input.action,
      enabled: input.enabled ? 1 : 0,
    });

  const created = db.prepare("SELECT * FROM rules WHERE id = ?").get(result.lastInsertRowid) as {
    id: number;
    name: string;
    field: RuleField;
    pattern: string;
    is_regex: number;
    case_sensitive: number;
    action: RuleAction;
    enabled: number;
    created_at: string;
  };

  return normalizeRule(created);
};

export const updateRule = (
  id: number,
  input: Partial<Omit<Rule, "id" | "createdAt">>
): Rule | null => {
  const db = getDb();
  const existing = db.prepare("SELECT * FROM rules WHERE id = ?").get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    return null;
  }

  const payload = {
    name: input.name ?? (existing.name as string),
    field: input.field ?? (existing.field as RuleField),
    pattern: input.pattern ?? (existing.pattern as string),
    isRegex: input.isRegex ?? !!existing.is_regex,
    caseSensitive: input.caseSensitive ?? !!existing.case_sensitive,
    action: input.action ?? (existing.action as RuleAction),
    enabled: input.enabled ?? !!existing.enabled,
  };

  db.prepare(
    `UPDATE rules
     SET name=@name,
         field=@field,
         pattern=@pattern,
         is_regex=@isRegex,
         case_sensitive=@caseSensitive,
         action=@action,
         enabled=@enabled
      WHERE id=@id`
  ).run({
    ...payload,
    id,
    isRegex: payload.isRegex ? 1 : 0,
    caseSensitive: payload.caseSensitive ? 1 : 0,
    enabled: payload.enabled ? 1 : 0,
  });

  const updated = db.prepare("SELECT * FROM rules WHERE id = ?").get(id) as {
    id: number;
    name: string;
    field: RuleField;
    pattern: string;
    is_regex: number;
    case_sensitive: number;
    action: RuleAction;
    enabled: number;
    created_at: string;
  };

  return normalizeRule(updated);
};

export const deleteRule = (id: number): boolean => {
  const db = getDb();
  const result = db.prepare("DELETE FROM rules WHERE id = ?").run(id);
  return result.changes > 0;
};

const normalizeBlacklist = (row: {
  id: number;
  value: string;
  type: "email" | "domain";
  enabled: number;
  notes: string | null;
  created_at: string;
}): BlacklistEntry => ({
  id: row.id,
  value: row.value,
  type: row.type,
  enabled: !!row.enabled,
  notes: row.notes,
  createdAt: row.created_at,
});

export const listBlacklist = (): BlacklistEntry[] => {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM blacklist ORDER BY id DESC").all() as Array<{
    id: number;
    value: string;
    type: "email" | "domain";
    enabled: number;
    notes: string | null;
    created_at: string;
  }>;

  return rows.map(normalizeBlacklist);
};

export const createBlacklistEntry = (input: Omit<BlacklistEntry, "id" | "createdAt">): BlacklistEntry => {
  const db = getDb();
  const result = db
    .prepare(
      `INSERT INTO blacklist (value, type, notes, enabled)
       VALUES (@value, @type, @notes, @enabled)`
    )
    .run({
      value: input.value.toLowerCase().trim(),
      type: input.type,
      notes: input.notes,
      enabled: input.enabled ? 1 : 0,
    });

  const created = db.prepare("SELECT * FROM blacklist WHERE id = ?").get(result.lastInsertRowid) as {
    id: number;
    value: string;
    type: "email" | "domain";
    enabled: number;
    notes: string | null;
    created_at: string;
  };

  return normalizeBlacklist(created);
};

export const deleteBlacklistEntry = (id: number): boolean => {
  const db = getDb();
  const result = db.prepare("DELETE FROM blacklist WHERE id = ?").run(id);
  return result.changes > 0;
};

const normalizeQuarantine = (row: {
  id: number;
  direction: "inbound" | "outbound";
  from_addr: string;
  to_addr: string;
  subject: string;
  reason: string;
  raw_message: string;
  status: "quarantined" | "released" | "discarded" | "flagged-forwarded";
  matched_rules: string;
  created_at: string;
  imap_uid?: number | null;
}): QuarantineMessage => ({
  id: row.id,
  direction: row.direction,
  fromAddr: row.from_addr,
  toAddr: row.to_addr,
  subject: row.subject,
  reason: row.reason,
  rawMessage: row.raw_message,
  status: row.status,
  matchedRules: row.matched_rules,
  createdAt: row.created_at,
  imapUid: row.imap_uid ?? null,
});

export const listQuarantine = (limit = 100): QuarantineMessage[] => {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM quarantine_messages ORDER BY id DESC LIMIT ?")
    .all(limit) as Array<{
    id: number;
    direction: "inbound" | "outbound";
    from_addr: string;
    to_addr: string;
    subject: string;
    reason: string;
    raw_message: string;
    status: "quarantined" | "released" | "discarded" | "flagged-forwarded";
    matched_rules: string;
    created_at: string;
    imap_uid?: number | null;
  }>;

  return rows.map(normalizeQuarantine);
};

export const getQuarantineMessage = (id: number): QuarantineMessage | null => {
  const db = getDb();
  const row = db.prepare("SELECT * FROM quarantine_messages WHERE id = ?").get(id) as
    | {
        id: number;
        direction: "inbound" | "outbound";
        from_addr: string;
        to_addr: string;
        subject: string;
        reason: string;
        raw_message: string;
        status: "quarantined" | "released" | "discarded" | "flagged-forwarded";
        matched_rules: string;
        created_at: string;
        imap_uid?: number | null;
      }
    | undefined;

  return row ? normalizeQuarantine(row) : null;
};

export const saveQuarantineMessage = (input: {
  direction: "inbound" | "outbound";
  fromAddr: string;
  toAddr: string;
  subject: string;
  reason: string;
  rawMessage: string;
  status?: "quarantined" | "released" | "discarded" | "flagged-forwarded";
  matchedRules: string;
  imapUid?: number | null;
}): number => {
  const db = getDb();
  const result = db
    .prepare(
      `INSERT INTO quarantine_messages
      (direction, from_addr, to_addr, subject, reason, raw_message, status, matched_rules, imap_uid)
      VALUES (@direction, @fromAddr, @toAddr, @subject, @reason, @rawMessage, @status, @matchedRules, @imapUid)`
    )
    .run({
      ...input,
      status: input.status ?? "quarantined",
      imapUid: input.imapUid ?? null,
    });

  return Number(result.lastInsertRowid);
};

export const updateQuarantineStatus = (
  id: number,
  status: "quarantined" | "released" | "discarded" | "flagged-forwarded"
): boolean => {
  const db = getDb();
  const result = db
    .prepare("UPDATE quarantine_messages SET status = ? WHERE id = ?")
    .run(status, id);

  return result.changes > 0;
};

export const getSyncState = (key: string): string | null => {
  const db = getDb();
  const row = db.prepare("SELECT value FROM sync_state WHERE key = ?").get(key) as
    | { value: string }
    | undefined;
  return row?.value ?? null;
};

export const setSyncState = (key: string, value: string): void => {
  const db = getDb();
  db.prepare(
    `INSERT INTO sync_state (key, value, updated_at)
     VALUES (@key, @value, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET
      value = excluded.value,
      updated_at = datetime('now')`
  ).run({ key, value });
};

const REJECTED_UIDS_KEY = "imap.rejected_uids";

/** Returns the set of INBOX UIDs that are rejected by policy (hidden from proxy clients). */
export const getRejectedUids = (): Set<number> => {
  const raw = getSyncState(REJECTED_UIDS_KEY);
  if (!raw?.trim()) return new Set();
  return new Set(
    raw
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0)
  );
};

/** Persists the set of rejected INBOX UIDs (used by the IMAP poller). */
export const setRejectedUids = (uids: Set<number>): void => {
  const value = [...uids].sort((a, b) => a - b).join(",");
  setSyncState(REJECTED_UIDS_KEY, value);
};

const QUARANTINED_UIDS_KEY = "imap.quarantined_uids";

/** Returns the set of INBOX UIDs that are quarantined (hidden from proxy until released). */
export const getQuarantinedUids = (): Set<number> => {
  const raw = getSyncState(QUARANTINED_UIDS_KEY);
  if (!raw?.trim()) return new Set();
  return new Set(
    raw
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0)
  );
};

/** Persists the set of quarantined INBOX UIDs. */
export const setQuarantinedUids = (uids: Set<number>): void => {
  const value = [...uids].sort((a, b) => a - b).join(",");
  setSyncState(QUARANTINED_UIDS_KEY, value);
};

/** Removes one UID from the quarantined set (call when an inbound message is released). */
export const removeQuarantinedUid = (uid: number): void => {
  const set = getQuarantinedUids();
  set.delete(uid);
  setQuarantinedUids(set);
};

const FLAGGED_UIDS_KEY = "imap.flagged_uids";

/** Returns the set of INBOX UIDs that are flagged by policy (hidden from proxy). */
export const getFlaggedUids = (): Set<number> => {
  const raw = getSyncState(FLAGGED_UIDS_KEY);
  if (!raw?.trim()) return new Set();
  return new Set(
    raw
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0)
  );
};

/** Persists the set of flagged INBOX UIDs. */
export const setFlaggedUids = (uids: Set<number>): void => {
  const value = [...uids].sort((a, b) => a - b).join(",");
  setSyncState(FLAGGED_UIDS_KEY, value);
};

const CLIENT_DELETED_UIDS_KEY = "imap.client_deleted_uids";

/** Returns the set of INBOX UIDs that the client thinks are deleted (hidden from proxy). */
export const getClientDeletedUids = (): Set<number> => {
  const raw = getSyncState(CLIENT_DELETED_UIDS_KEY);
  if (!raw?.trim()) return new Set();
  return new Set(
    raw
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0)
  );
};

/** Persists the set of client-deleted INBOX UIDs. */
export const setClientDeletedUids = (uids: Set<number>): void => {
  const value = [...uids].sort((a, b) => a - b).join(",");
  setSyncState(CLIENT_DELETED_UIDS_KEY, value);
};

/** Adds one UID to the client-deleted set (call when client deletes but we intercept). */
export const addClientDeletedUid = (uid: number): void => {
  const set = getClientDeletedUids();
  set.add(uid);
  setClientDeletedUids(set);
};

/** Removes one UID from the client-deleted set (call to "undelete"). */
export const removeClientDeletedUid = (uid: number): void => {
  const set = getClientDeletedUids();
  set.delete(uid);
  setClientDeletedUids(set);
};

const RELEASED_QUARANTINE_UIDS_KEY = "imap.released_quarantine_uids";

/** UIDs that were quarantined then released; poller must not re-hide them. */
export const getReleasedQuarantineUids = (): Set<number> => {
  const raw = getSyncState(RELEASED_QUARANTINE_UIDS_KEY);
  if (!raw?.trim()) return new Set();
  return new Set(
    raw
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0)
  );
};

export const addReleasedQuarantineUid = (uid: number): void => {
  const set = getReleasedQuarantineUids();
  set.add(uid);
  setSyncState(RELEASED_QUARANTINE_UIDS_KEY, [...set].sort((a, b) => a - b).join(","));
};

/** Ensures UIDs of inbound released messages in DB are in the released set (so poller does not re-hide them). */
export const ensureReleasedQuarantineUidsFromDb = (): void => {
  const db = getDb();
  const rows = db
    .prepare(
      "SELECT imap_uid FROM quarantine_messages WHERE direction = 'inbound' AND status = 'released' AND imap_uid IS NOT NULL"
    )
    .all() as Array<{ imap_uid: number }>;
  if (rows.length === 0) return;
  const set = getReleasedQuarantineUids();
  for (const row of rows) {
    set.add(row.imap_uid);
  }
  setSyncState(RELEASED_QUARANTINE_UIDS_KEY, [...set].sort((a, b) => a - b).join(","));
};
