# Email Deletion Prevention - FIXED ✅

## Problem Solved

Previously, when `preventClientDeletion` was enabled:

- ❌ Client deleted message → Proxy said "OK" → Message stayed on server → **Message reappeared on next sync**

Now with the fix:

- ✅ Client deletes message → Proxy says "OK" → **UID stored in database** → Message hidden from future syncs → **Message stays hidden permanently**

---

## How It Works Now

### 1. Delete Interception with UID Tracking

When the client tries to delete a message:

```
Client: MOVE 16 Trash
Proxy:  Intercepts command
        Extracts UID (16)
        Stores in client_deleted_uids table
        Returns: OK MOVE completed
Client: "Success! Message deleted"
```

### 2. Next Sync - Message Hidden

When the client syncs again:

```
Client: SELECT INBOX
Proxy:  Gets all UIDs from server: [1, 2, ..., 16, ..., 100]
        Filters out hidden UIDs: rejected, quarantined, flagged, CLIENT-DELETED
        Returns: visibleUids = [1, 2, ..., 15, 17, ..., 100]  (16 is missing)
Client: Sees inbox without message 16
```

---

## Implementation Details

### Database Changes

**New Sync State Key:**

```typescript
const CLIENT_DELETED_UIDS_KEY = "imap.client_deleted_uids";
```

Stores comma-separated UIDs: `"12,16,24,35"`

**Repository Functions Added:**

```typescript
export const getClientDeletedUids = (): Set<number>
export const setClientDeletedUids = (uids: Set<number>): void
export const addClientDeletedUid = (uid: number): void
export const removeClientDeletedUid = (uid: number): void
```

### IMAP Proxy Changes

**Updated `isHiddenUid` function:**

```typescript
const isHiddenUid = (uid: number): boolean => {
  const rej = getRejectedUids();
  const quar = getQuarantinedUids();
  const flag = getFlaggedUids();
  const clientDel = getClientDeletedUids(); // NEW!
  return rej.has(uid) || quar.has(uid) || flag.has(uid) || clientDel.has(uid);
};
```

**Enhanced Delete Interception:**

Now extracts UIDs and stores them:

```typescript
// For MOVE command (Himalaya's method)
if (command === "MOVE") {
  const seqSet = match[1]; // Extract sequence numbers
  const uids = seqSetToUids(seqSet); // Convert to UIDs
  uids.forEach((uid) => addClientDeletedUid(uid)); // Store in DB
  console.log(`[imap-proxy] Intercepted MOVE for UIDs ${uids.join(",")}...`);
  sendLine(clientSocket, `${tag} OK MOVE completed...`);
  return;
}

// Similar for UID MOVE, STORE, COPY, EXPUNGE
```

---

## Testing

### Test the Fix

```bash
# 1. Restart server to load new code
cd /fireclaw
pnpm dev

# 2. Enable the feature
# Go to: http://localhost:3000/settings/custom
# Set: Prevent Client Deletion = true
# Click: Save Advanced

# 3. Delete a message with Himalaya
himalaya message delete 16

# Expected output:
# Message(s) successfully removed from INBOX!

# 4. Check server logs
# Should see:
# [imap-proxy] Intercepted UID MOVE for UIDs 16 (preventClientDeletion enabled)

# 5. Sync again
himalaya

# Expected: Message 16 does NOT appear (stays hidden)

# 6. Verify on Gmail
# Log into Gmail web interface
# Message 16 should still be there!
```

### Verify Database

```bash
# Check stored UIDs
sqlite3 apps/server/data/firewall.db

SELECT * FROM sync_state WHERE key = 'imap.client_deleted_uids';
# Should show: 16 (or other deleted UIDs)
```

---

## Commands Intercepted

All delete methods are now tracked:

| Command       | Example                          | UID Extraction   | Notes                  |
| ------------- | -------------------------------- | ---------------- | ---------------------- |
| `STORE`       | `STORE 5 +FLAGS (\Deleted)`      | Seq→UID mapping  | Flag-based delete      |
| `UID STORE`   | `UID STORE 16 +FLAGS (\Deleted)` | Direct UID       | Flag-based delete      |
| `MOVE`        | `MOVE 5 Trash`                   | Seq→UID mapping  | **Himalaya uses this** |
| `UID MOVE`    | `UID MOVE 16 Trash`              | Direct UID       | Direct move            |
| `COPY`        | `COPY 5 Trash`                   | Seq→UID mapping  | Copy to Trash          |
| `UID COPY`    | `UID COPY 16 Trash`              | Direct UID       | Direct copy            |
| `EXPUNGE`     | `EXPUNGE`                        | No specific UIDs | Purge deleted flags    |
| `UID EXPUNGE` | `UID EXPUNGE 16`                 | Direct UID       | Purge specific UID     |

---

## Benefits

✅ **Persistent hiding** - Messages stay hidden across syncs
✅ **Server preservation** - Messages remain on Gmail/upstream
✅ **Client satisfaction** - Client thinks deletion succeeded
✅ **Transparent logging** - All intercepted UIDs logged
✅ **Reversible** - Can remove UIDs from hidden list if needed

---

## Advanced: Unhide Messages

If you want to "undelete" and make a message visible again:

```typescript
// In Node.js console or script
import { removeClientDeletedUid } from "./apps/server/src/db/repository.js";

// Unhide UID 16
removeClientDeletedUid(16);
```

Or directly in database:

```sql
-- Remove from sync_state
UPDATE sync_state
SET value = REPLACE(value, '16,', '')
WHERE key = 'imap.client_deleted_uids';
```

Then restart the client and sync again - message will reappear!

---

## Files Modified

### Backend

- `apps/server/src/db/database.ts` - Added table schema (commented out, using sync_state instead)
- `apps/server/src/db/repository.ts` - Added 4 new UID management functions
- `apps/server/src/imap/imapProxy.ts` - Enhanced interception with UID extraction and storage

### Documentation

- `docs/DELETE_PREVENTION_FIX.md` - This file
- `docs/NEW_FEATURES_SUMMARY.md` - Updated with database details

---

## Troubleshooting

### Message still reappears

**Check:**

1. Is `preventClientDeletion` enabled?
2. Are you in INBOX mailbox? (only works in INBOX)
3. Check logs for "Intercepted" messages
4. Verify UID was stored: `SELECT * FROM sync_state WHERE key LIKE '%deleted%'`

### Wrong message hidden

**Fix:**

```typescript
removeClientDeletedUid(WRONG_UID); // Unhide it
```

### Want to clear all client-deleted UIDs

**Reset:**

```typescript
import { setClientDeletedUids } from "./apps/server/src/db/repository.js";
setClientDeletedUids(new Set()); // Clear all
```

---

## Summary

**Before:** Client deletes → Proxy blocks → Message returns → 😞
**After:** Client deletes → Proxy blocks + stores UID → Message hidden → 🎉

The key insight: **Hiding requires persistence**. We can't just say "OK" and do nothing - we must track which UIDs the client thinks are deleted and actively filter them from future syncs.

**Status: FULLY FIXED ✅**
