import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { evaluateMessageDetailed } from "../rules/evaluator.js";
import {
  getConfig,
  getFlaggedUids,
  getQuarantinedUids,
  getRejectedUids,
  getReleasedQuarantineUids,
  getSyncState,
  listBlacklist,
  listRules,
  saveQuarantineMessage,
  setFlaggedUids,
  setQuarantinedUids,
  setRejectedUids,
  setSyncState,
} from "../db/repository.js";
import type { FirewallMessage } from "../types/index.js";

const STATE_KEY_LAST_UID = "imap.last_processed_uid";

let cycleRunning = false;
let cyclePromise: Promise<boolean> | null = null;
const IMAP_GUARD_TIMEOUT_MS = 60000;

const toAddress = (value?: { address?: string; name?: string }[]): string[] => {
  if (!value) {
    return [];
  }

  return value.map((entry) => entry.address ?? "").filter(Boolean);
};

const extractParsedAddresses = (
  value:
    | { value?: Array<{ address?: string }> }
    | Array<{ value?: Array<{ address?: string }> }>
    | undefined
): string[] => {
  if (!value) {
    return [];
  }

  if (Array.isArray(value)) {
    return value
      .flatMap((item) => item.value ?? [])
      .map((entry) => entry.address ?? "")
      .filter(Boolean);
  }

  return (value.value ?? []).map((entry) => entry.address ?? "").filter(Boolean);
};

const buildMessage = async (raw: Buffer): Promise<FirewallMessage> => {
  const parsed = await simpleParser(raw);
  const from = extractParsedAddresses(parsed.from as { value?: Array<{ address?: string }> })[0] ?? "";
  const to = extractParsedAddresses(
    parsed.to as
      | { value?: Array<{ address?: string }> }
      | Array<{ value?: Array<{ address?: string }> }>
      | undefined
  );

  return {
    direction: "inbound",
    from,
    to,
    subject: parsed.subject ?? "",
    text: parsed.text ?? "",
    html: parsed.html ? String(parsed.html) : "",
    raw: raw.toString("utf-8"),
  };
};

const shouldScan = (uid: number, lastUid: number): boolean => uid > lastUid;
const auditKey = (uid: number, action: "reject" | "quarantine" | "flag") =>
  `imap.audit.uid.${uid}.${action}`;

const withTimeout = async <T>(
  promise: Promise<T>,
  timeoutMs: number,
  label: string
): Promise<T> => {
  return await Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(`Timeout: ${label}`)), timeoutMs)
    ),
  ]);
};

export const runImapGuardCycle = async (options?: {
  force?: boolean;
  reason?: string;
  rescanRecentWindow?: boolean;
  /** When true, rescan from UID 1 so all messages are re-evaluated (e.g. after rules/blacklist change). */
  fullRescan?: boolean;
}): Promise<boolean> => {
  if (cycleRunning) {
    if (!options?.force) {
      return false;
    }
    // Do not block IMAP client login waiting for long-running cycles.
    return true;
  }

  const cfg = getConfig();
  if (!cfg.imapPollEnabled && !options?.force) {
    return false;
  }

  if (!cfg.upstreamImapUser || !cfg.upstreamImapPass) {
    // eslint-disable-next-line no-console
    console.warn("[imap-poller] upstream IMAP credentials missing, skipping cycle");
    return false;
  }

  cycleRunning = true;
  cyclePromise = (async () => {
    const client = new ImapFlow({
      host: cfg.upstreamImapHost,
      port: cfg.upstreamImapPort,
      secure: cfg.upstreamImapSecure,
      tls: {
        rejectUnauthorized: cfg.upstreamImapTlsRejectUnauthorized,
      },
      auth: {
        user: cfg.upstreamImapUser,
        pass: cfg.upstreamImapPass,
      },
      logger: false,
      connectionTimeout: 15000,
      greetingTimeout: 10000,
      socketTimeout: IMAP_GUARD_TIMEOUT_MS * 2,
    });
    client.on("error", (error: Error) => {
      // eslint-disable-next-line no-console
      console.error(
        `[imap-poller] imapflow error${options?.reason ? ` (${options.reason})` : ""}`,
        error.message
      );
    });

    let lock: { release: () => void } | null = null;

    try {
      await client.connect();

      lock = await client.getMailboxLock("INBOX");
      const inbox = await client.mailboxOpen("INBOX");
      const exists = inbox.exists ?? 0;
      const savedLastUid = Number(getSyncState(STATE_KEY_LAST_UID) ?? "0");
      const shouldRescanRecentWindow = Boolean(
        options?.force || options?.rescanRecentWindow || options?.fullRescan
      );
      const windowSize = options?.force && !options?.fullRescan ? 25 : 50;
      const startUid =
        options?.fullRescan
          ? 1
          : shouldRescanRecentWindow
            ? Math.max(1, exists - windowSize + 1)
            : savedLastUid > 0
              ? savedLastUid + 1
              : Math.max(1, exists - 50);
      let maxSeenUid = savedLastUid;

      const rules = listRules();
      const blacklist = listBlacklist();
      const rejectedSet = new Set(getRejectedUids());
      const quarantinedSet = new Set(getQuarantinedUids());
      const flaggedSet = new Set(getFlaggedUids());
      const releasedQuarantineUids = getReleasedQuarantineUids();
      // eslint-disable-next-line no-console
      console.log(
        `[imap-poller] cycle start${options?.reason ? ` (${options.reason})` : ""} startUid=${startUid} exists=${exists} savedLastUid=${savedLastUid} rules=${rules.length} blacklist=${blacklist.length} rejectedUids=${rejectedSet.size} quarantinedUids=${quarantinedSet.size} flaggedUids=${flaggedSet.size}`
      );

      for await (const message of client.fetch(`${startUid}:*`, {
        uid: true,
        envelope: true,
        source: true,
      })) {
        const uid = Number(message.uid ?? 0);
        if (!uid || (!shouldRescanRecentWindow && !shouldScan(uid, savedLastUid))) {
          continue;
        }

        maxSeenUid = Math.max(maxSeenUid, uid);
        const source = message.source;
        if (!source) {
          continue;
        }

        const raw = Buffer.isBuffer(source) ? source : Buffer.from(source);
        const parsed = await buildMessage(raw);
        if (!parsed.from && message.envelope?.from?.length) {
          parsed.from = toAddress(message.envelope.from)[0] ?? "";
        }
        if (!parsed.to.length && message.envelope?.to?.length) {
          parsed.to = toAddress(message.envelope.to);
        }

        const decision = evaluateMessageDetailed(parsed, rules, blacklist);
        for (const check of decision.checks) {
          // eslint-disable-next-line no-console
          console.log(
            `[imap-poller] check uid=${uid} kind=${check.kind} label=${JSON.stringify(check.label)} action=${check.action} matched=${check.matched} detail=${JSON.stringify(check.detail)}`
          );
        }
        if (!decision.matches.length) {
          // eslint-disable-next-line no-console
          console.log(
            `[imap-poller] check uid=${uid} no-match subject=${JSON.stringify(parsed.subject)}`
          );
        }
        // eslint-disable-next-line no-console
        console.log(
          `[imap-poller] inbound uid=${uid} subject=${JSON.stringify(parsed.subject)} action=${decision.action} matches=${decision.matches
            .map((match) => `${match.label}:${match.action}`)
            .join("|") || "none"}`
        );

        if (decision.action === "allow") {
          rejectedSet.delete(uid);
          quarantinedSet.delete(uid);
          flaggedSet.delete(uid);
          continue;
        }

        if (decision.action === "reject") {
          rejectedSet.add(uid);
          if (!getSyncState(auditKey(uid, "reject"))) {
            saveQuarantineMessage({
              direction: "inbound",
              fromAddr: parsed.from,
              toAddr: parsed.to.join(", "),
              subject: parsed.subject,
              reason:
                decision.matches.map((match) => match.reason).join("; ") ||
                "Inbound policy reject",
              rawMessage: parsed.raw,
              matchedRules: JSON.stringify(decision.matches),
              status: "discarded",
            });
            setSyncState(auditKey(uid, "reject"), "1");
          }
          // eslint-disable-next-line no-console
          console.log(
            `[imap-poller] inbound rejected uid=${uid} (hidden from proxy, visible in Gmail and quarantine UI)`
          );
          continue;
        }

        if (decision.action === "quarantine") {
          if (releasedQuarantineUids.has(uid)) {
            continue;
          }
          quarantinedSet.add(uid);
          if (!getSyncState(auditKey(uid, "quarantine"))) {
            saveQuarantineMessage({
              direction: "inbound",
              fromAddr: parsed.from,
              toAddr: parsed.to.join(", "),
              subject: parsed.subject,
              reason:
                decision.matches.map((match) => match.reason).join("; ") ||
                "Inbound policy quarantine",
              rawMessage: parsed.raw,
              matchedRules: JSON.stringify(decision.matches),
              status: "quarantined",
              imapUid: uid,
            });
            setSyncState(auditKey(uid, "quarantine"), "1");
          }
          // eslint-disable-next-line no-console
          console.log(
            `[imap-poller] inbound quarantined uid=${uid} (hidden from proxy until released, no upstream move)`
          );
          continue;
        }

        if (decision.action === "flag") {
          flaggedSet.add(uid);
          if (!getSyncState(auditKey(uid, "flag"))) {
            saveQuarantineMessage({
              direction: "inbound",
              fromAddr: parsed.from,
              toAddr: parsed.to.join(", "),
              subject: parsed.subject,
              reason:
                decision.matches.map((match) => match.reason).join("; ") ||
                "Inbound policy flag",
              rawMessage: parsed.raw,
              matchedRules: JSON.stringify(decision.matches),
              status: "flagged-forwarded",
            });
            setSyncState(auditKey(uid, "flag"), "1");
          }
          await client.messageFlagsAdd(uid, ["\\Flagged"], { uid: true });
          // eslint-disable-next-line no-console
          console.log(
            `[imap-poller] inbound flagged uid=${uid} (hidden from proxy, visible in Gmail and quarantine UI)`
          );
        }
      }

      if (maxSeenUid > savedLastUid) {
        setSyncState(STATE_KEY_LAST_UID, String(maxSeenUid));
      }

      setRejectedUids(rejectedSet);
      setQuarantinedUids(quarantinedSet);
      setFlaggedUids(flaggedSet);

      return true;
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error(
        `[imap-poller] cycle failed${options?.reason ? ` (${options.reason})` : ""}`,
        (error as Error).message
      );
      return false;
    } finally {
      lock?.release();
      await client.logout().catch(() => undefined);
      cycleRunning = false;
      cyclePromise = null;
    }
  })();

  return cyclePromise;
};

export const startImapPoller = (): NodeJS.Timeout | null => {
  const config = getConfig();
  if (!config.imapPollEnabled) {
    // eslint-disable-next-line no-console
    console.log("[imap-poller] disabled");
    return null;
  }

  void runImapGuardCycle({ reason: "startup" });
  const interval = setInterval(() => {
    void runImapGuardCycle({ reason: "scheduled" });
  }, config.imapPollIntervalSec * 1000);

  // eslint-disable-next-line no-console
  console.log(`[imap-poller] started, interval=${config.imapPollIntervalSec}s`);

  return interval;
};
