# Business Logic Verification

Double-check of firewall business logic against requirements.

---

## Inbound logic

### 1. Firewall fetches all email from server and processes them, saving in local DB with proper classification

| Location | Behavior |
|----------|----------|
| `imapPoller.ts` | Connects to upstream IMAP, opens INBOX, fetches messages (`startUid:*` with `uid`, `envelope`, `source`). |
| `imapPoller.ts` | For each message: builds `FirewallMessage`, runs `evaluateMessageDetailed(parsed, rules, blacklist)`. |
| `imapPoller.ts` | On **reject**: `saveQuarantineMessage(…, status: "discarded")`, `setSyncState(auditKey(uid, "reject"), "1")`. |
| `imapPoller.ts` | On **quarantine**: `saveQuarantineMessage(…, status: "quarantined", imapUid)`, `setSyncState(auditKey(uid, "quarantine"), "1")`. |
| `imapPoller.ts` | On **flag**: `saveQuarantineMessage(…, status: "flagged-forwarded")`, `setSyncState(auditKey(uid, "flag"), "1")`. |
| `evaluator.ts` | Classification = highest-priority action among matches (allow &lt; flag &lt; quarantine &lt; reject). |

**Status:** Implemented. Allow is not stored (no DB row); reject/quarantine/flag are stored with correct status.

---

### 2. Apply flags based on blacklist (inbound/outbound)

| Location | Behavior |
|----------|----------|
| `evaluator.ts` | `findBlacklistMatches`: from/to participants vs blacklist (email or domain). Action = **quarantine**. |
| `imapPoller.ts` | Uses `listBlacklist()` and passes to `evaluateMessageDetailed` for inbound. |
| `smtpFirewallServer.ts` | Uses `listBlacklist()` and passes to `evaluateMessage` for outbound. |

**Status:** Implemented. Blacklist applies to both directions with quarantine action.

---

### 3. Apply flags based on filtering rules (inbound/outbound)

| Location | Behavior |
|----------|----------|
| `evaluator.ts` | `findRuleMatches`: field (from/to/subject/body/any) vs rule pattern (regex or substring). Action from rule. |
| `imapPoller.ts` | Uses `listRules()` for inbound. |
| `smtpFirewallServer.ts` | Uses `listRules()` for outbound. |

**Status:** Implemented. Same rules and evaluator for both directions.

---

### 4. Inbound reject, quarantine, flagged: not returned to client. Released quarantine: returned

| Location | Behavior |
|----------|----------|
| `imapProxy.ts` | `isHiddenUid(uid)` = `getRejectedUids().has(uid) \|\| getQuarantinedUids().has(uid) \|\| getFlaggedUids().has(uid)`. |
| `imapProxy.ts` | SELECT INBOX: `visibleUids = allUids.filter(uid => !isHiddenUid(uid))`; FETCH only those UIDs. |
| `imapPoller.ts` | Reject → add to `rejectedSet`. Quarantine → add to `quarantinedSet` (unless in `releasedQuarantineUids`). Flag → add to `flaggedSet`. |
| `httpServer.ts` | Release inbound: `removeQuarantinedUid(imapUid)`, `addReleasedQuarantineUid(imapUid)`. Poller then skips re-adding that UID. |

**Status:** Implemented. Reject/quarantine/flag are hidden; released quarantine UIDs are not re-hidden.

---

### 5. Outbound reject, quarantine, flagged: not sent. Released quarantine: sent to server

| Location | Behavior |
|----------|----------|
| `smtpFirewallServer.ts` | **Reject**: `saveQuarantineMessage(…, status: "discarded")`, `callback(smtpErr)` → not sent. |
| `smtpFirewallServer.ts` | **Quarantine**: `saveQuarantineMessage(…, status: "quarantined")`, `callback()` → not sent. |
| `smtpFirewallServer.ts` | **Flag**: send via `transport.sendMail`, then `saveQuarantineMessage(…, status: "flagged-forwarded")`. |
| `httpServer.ts` | Release outbound: `transport.sendMail({ raw: message.rawMessage })`, then `updateQuarantineStatus(id, "released")`. |

**Status:** Implemented. Reject and quarantine are held; release sends the message.

---

### 6. Outbound processing applied like inbound

| Location | Behavior |
|----------|----------|
| `evaluator.ts` | Same `evaluateMessage` / `evaluateMessageDetailed` for both. |
| `smtpFirewallServer.ts` | Builds `FirewallMessage` with `direction: "outbound"`, uses same rules and blacklist. |

**Status:** Implemented. Same rules, blacklist, and priority (reject &gt; quarantine &gt; flag &gt; allow).

---

### 7. Reactive: rule/blacklist changes → old messages reprocessed

| Location | Behavior |
|----------|----------|
| `imapPoller.ts` | On **allow**: `rejectedSet.delete(uid)`, `quarantinedSet.delete(uid)`, `flaggedSet.delete(uid)` so looser rules show messages again. |
| `imapPoller.ts` | `fullRescan: true` → `startUid = 1` so full INBOX is re-evaluated. |
| `httpServer.ts` | After create/update/delete **rule**: `runImapGuardCycle({ force: true, fullRescan: true, reason: "rules-changed" })`. |
| `httpServer.ts` | After create/delete **blacklist**: `runImapGuardCycle({ force: true, fullRescan: true, reason: "blacklist-changed" })`. |

**Status:** Implemented. Stricter rules: full rescan re-evaluates and adds UIDs to reject/quarantine/flag. Looser rules: when a message now gets “allow”, it is removed from those sets and becomes visible again.

---

## Summary of code changes (this pass)

1. **Inbound flagged hidden from client** – Added `getFlaggedUids` / `setFlaggedUids`; poller adds to `flaggedSet` on action=flag; proxy hides reject + quarantine + **flag**.
2. **Reactive loosen** – When `decision.action === "allow"`, poller removes UID from `rejectedSet`, `quarantinedSet`, and `flaggedSet`.
3. **Reactive rule/blacklist** – On rule or blacklist create/update/delete, API triggers `runImapGuardCycle({ force: true, fullRescan: true })` so all INBOX messages are re-evaluated.

---

## Data flow summary

- **Inbound:** IMAP poller fetches → evaluator (rules + blacklist) → reject/quarantine/flag/allow → DB + sync_state (rejected_uids, quarantined_uids, flagged_uids). Proxy hides those UIDs from client; release removes from quarantined and adds to released set.
- **Outbound:** SMTP receives → evaluator (rules + blacklist) → reject (554) / quarantine (hold) / flag (send + log) / allow (send). Release sends held quarantine message via upstream SMTP.
