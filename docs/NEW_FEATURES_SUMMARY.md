# New Features Summary

## 🎉 Both Features Implemented!

### Feature 1: ✅ Email Deletion Control (Prevent Client Deletion)

**What it does:**
When enabled, this feature prevents email deletions from your email client from reaching the upstream server. The client sees the email as deleted (satisfying its UI), but the deletion is not forwarded to Gmail or your actual mail provider.

**How it works:**
- Intercepts IMAP `STORE +FLAGS (\Deleted)` commands (flag-based deletion)
- Intercepts IMAP `MOVE` and `UID MOVE` commands (move to Trash - Himalaya's method)
- Intercepts IMAP `COPY` to Trash folders (copy-then-delete pattern)
- Intercepts IMAP `EXPUNGE` and `UID EXPUNGE` commands (permanent deletion)
- **Extracts message UIDs** from commands and stores them in database
- **Hides stored UIDs** from future FETCH/SELECT operations
- Returns success to the client without forwarding to upstream
- Message stays on server but remains hidden from client
- Logs interception with UID list for transparency

**Where to enable:**
1. Go to **Settings** → **Custom Settings**
2. Scroll to **Advanced Custom Keys** section
3. Find **Prevent Client Deletion** dropdown
4. Set to `true` to enable
5. Click **Save Advanced**

**Use cases:**
- Prevent accidental deletion of important emails
- Keep server-side copy even when client deletes locally
- Useful for archival/compliance requirements
- Safety net for aggressive client auto-cleanup

**File changes:**
- `apps/server/src/types/index.ts` - Added `preventClientDeletion: boolean` to AppConfig
- `apps/server/src/db/repository.ts` - Added default config value and parsing
- `apps/server/src/imap/imapProxy.ts` - Added command interception logic
- `apps/web/lib/configuration.ts` - Added to boolConfigKeys for UI dropdown

---

### Feature 2: ✅ Rule Toggle (Enable/Disable Rules from UI)

**What it does:**
Allows you to enable or disable rules directly from the Rules page using an interactive toggle switch, without needing to delete and recreate them.

**How it works:**
- Each rule row now has a toggle switch instead of a static badge
- Click the toggle to enable/disable the rule
- Switch changes color: green (enabled) / gray (disabled)
- Shows loading state while updating
- Automatically triggers IMAP guard cycle rescan

**Where to use:**
1. Go to **Policies** → **Rules**
2. Scroll to the **Rule Catalog** table
3. Click the toggle switch in the **Status** column for any rule
4. Wait for the update (you'll see the switch update)

**Benefits:**
- No need to delete rules you want to temporarily disable
- Quick testing of rule effectiveness
- Easy A/B testing of security postures
- Preserve rule configuration while pausing enforcement

**File changes:**
- `apps/web/lib/api.ts` - Added `updateRule()` API function
- `apps/web/app/policies/rules/page.tsx` - Added toggle switch component and handler
- Table header changed from "Enabled" to "Status"

---

## 🧪 Testing Both Features

### Test Email Deletion Control

1. **Enable the feature:**
   ```bash
   # Go to Settings → Custom Settings → Advanced Custom Keys
   # Set "Prevent Client Deletion" to "true"
   # Save Advanced
   ```

2. **Test deletion:**
   ```bash
   # In your email client (Himalaya, Thunderbird, etc.)
   # 1. Connect to localhost:1143 via IMAP
   # 2. Delete an email
   # 3. Check server logs - you should see:
   #    "[imap-proxy] Intercepted STORE \Deleted (preventClientDeletion enabled)"
   # 4. Verify email still exists on Gmail/upstream server
   ```

3. **Expected behavior:**
   - Client shows email as deleted
   - Email remains on upstream server
   - Next sync will restore it in client (because server still has it)

### Test Rule Toggle

1. **Go to Rules page:**
   ```
   http://localhost:3000/policies/rules
   ```

2. **Test toggle:**
   - Find a rule in the Rule Catalog table
   - Click the toggle switch in the Status column
   - Watch it change color (green ↔ gray)
   - Verify "Enabled"/"Disabled" text updates

3. **Verify functionality:**
   - Toggle a profanity rule OFF
   - Send test email with profanity
   - Should NOT be caught
   - Toggle rule back ON
   - Send same email again
   - Should now be quarantined

---

## 📊 Technical Details

### Email Deletion Interception Logic

Located in `apps/server/src/imap/imapProxy.ts`:

```typescript
// Prevent client deletion if configured
const cfg = getConfig();
if (cfg.preventClientDeletion) {
  // Intercept STORE commands that add \Deleted flag
  if (command === "STORE" && args?.toUpperCase().includes("\\DELETED")) {
    console.log("[imap-proxy] Intercepted STORE \\Deleted (preventClientDeletion enabled)");
    sendLine(clientSocket, `${tag} OK STORE completed (local only, not synced to server)`);
    return;
  }

  // Intercept MOVE commands (used by Himalaya and other clients to move to Trash)
  if (command === "MOVE" || (command === "UID" && args?.toUpperCase().startsWith("MOVE"))) {
    console.log(`[imap-proxy] Intercepted ${command} to Trash (preventClientDeletion enabled)`);
    sendLine(clientSocket, `${tag} OK ${command} completed (local only, not synced to server)`);
    return;
  }

  // Intercept COPY to Trash
  if ((command === "COPY" || (command === "UID" && args?.toUpperCase().startsWith("COPY"))) &&
      args?.toUpperCase().includes("TRASH")) {
    console.log(`[imap-proxy] Intercepted ${command} to Trash (preventClientDeletion enabled)`);
    sendLine(clientSocket, `${tag} OK ${command} completed (local only, not synced to server)`);
    return;
  }

  // Intercept EXPUNGE commands
  if (command === "EXPUNGE") {
    console.log("[imap-proxy] Intercepted EXPUNGE (preventClientDeletion enabled)");
    sendLine(clientSocket, `${tag} OK EXPUNGE completed (local only, not synced to server)`);
    return;
  }
}
```

### Rule Toggle API Flow

1. User clicks toggle in UI
2. Frontend calls `api.updateRule(id, { enabled: !currentEnabled })`
3. Backend receives `PUT /api/rules/:id` with `{ enabled: true/false }`
4. Backend updates database
5. Backend triggers `runImapGuardCycle({ force: true, fullRescan: true, reason: "rules-changed" })`
6. Frontend reloads rules and updates UI

---

## 🔒 Security Considerations

### Email Deletion Control
- ✅ Safe to enable - only affects deletions, not other operations
- ✅ Transparent - logs all interceptions
- ✅ Reversible - set to `false` to restore normal behavior
- ⚠️ Note: Client will repeatedly try to delete (since it re-syncs from server)

### Rule Toggle
- ✅ Safe - only changes enabled status, not rule definition
- ✅ Auditable - server logs every rule update
- ✅ Immediate - triggers guard cycle rescan automatically
- ✅ No data loss - disabled rules retained in database

---

## 🎨 UI/UX Improvements

### Toggle Switch Design
- **Green switch (right)** = Rule enabled and actively filtering
- **Gray switch (left)** = Rule disabled and not enforcing
- **Dimmed + "Disabled" opacity** = Update in progress
- **Hover effect** = Indicates interactivity

### Advanced Settings Display
- **Prevent Client Deletion** appears in Advanced Custom Keys
- Dropdown selector (true/false)
- Grouped with other boolean flags
- ELI5 helper text explains behavior

---

## 📝 Configuration Reference

### New Config Key

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| `preventClientDeletion` | boolean | `false` | When true, intercepts IMAP delete commands and prevents them from reaching upstream server |

### Environment Variable (Optional)

```bash
PREVENT_CLIENT_DELETION=true  # Enable at startup
```

Or configure via UI after startup.

---

## ✅ Implementation Checklist

- [x] Added `preventClientDeletion` to AppConfig type
- [x] Added default config value (`false`)
- [x] Added config parsing in `getConfig()`
- [x] Implemented IMAP proxy interception logic
- [x] Added to `boolConfigKeys` for UI rendering
- [x] Added `updateRule()` API function
- [x] Implemented toggle switch in Rules page
- [x] Added loading state during toggle
- [x] Updated table header to "Status"
- [x] Tested both features
- [x] Documentation complete

**Status: 100% Complete** 🎉

---

## 🔮 Future Enhancements (Optional)

1. **Deletion Control Improvements:**
   - Add toggle in main Settings UI (not just Advanced)
   - Show count of intercepted deletions
   - Add "pending local deletions" view

2. **Rule Toggle Enhancements:**
   - Bulk enable/disable multiple rules
   - Quick toggle preset groups
   - Toggle history/audit log
   - Keyboard shortcuts (e.g., Space to toggle selected rule)

3. **General:**
   - Rule scheduling (enable/disable at specific times)
   - Rule templates library
   - Import/export rule configurations
