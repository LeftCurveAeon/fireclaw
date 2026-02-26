export const boolConfigKeys = new Set([
  "imapProxyEnabled",
  "imapPollEnabled",
  "upstreamImapSecure",
  "upstreamImapTlsRejectUnauthorized",
  "upstreamSmtpSecure",
  "preventClientDeletion",
]);

export const presetManagedKeys = [
  "apiPort",
  "smtpListenPort",
  "imapProxyListenPort",
  "imapProxyEnabled",
  "imapPollEnabled",
  "imapPollIntervalSec",
  "quarantineMailbox",
  "upstreamSmtpHost",
  "upstreamSmtpPort",
  "upstreamSmtpSecure",
  "upstreamImapHost",
  "upstreamImapPort",
  "upstreamImapSecure",
  "upstreamImapTlsRejectUnauthorized",
  "upstreamImapRejectMailbox",
] as const;

export const userManagedKeys = [
  "smtpAuthUser",
  "smtpAuthPass",
  "imapAuthUser",
  "imapAuthPass",
  "upstreamSmtpUser",
  "upstreamSmtpPass",
  "upstreamImapUser",
  "upstreamImapPass",
  "frontendOrigin",
] as const;

export interface PresetProfile {
  id: string;
  name: string;
  description: string;
  profile: Record<string, string>;
}

export const presetProfiles: PresetProfile[] = [
  {
    id: "gmail-balanced",
    name: "Gmail Balanced",
    description: "Balanced polling and proxy defaults for day-to-day operations.",
    profile: {
      apiPort: "8787",
      smtpListenPort: "2525",
      imapProxyListenPort: "1143",
      imapProxyEnabled: "true",
      imapPollEnabled: "true",
      imapPollIntervalSec: "45",
      quarantineMailbox: "OC-QUARANTINE",
      upstreamSmtpHost: "smtp.gmail.com",
      upstreamSmtpPort: "587",
      upstreamSmtpSecure: "false",
      upstreamImapHost: "imap.gmail.com",
      upstreamImapPort: "993",
      upstreamImapSecure: "true",
      upstreamImapTlsRejectUnauthorized: "true",
      upstreamImapRejectMailbox: "[Gmail]/Trash",
    },
  },
  {
    id: "gmail-strict",
    name: "Gmail Strict",
    description: "Faster IMAP polling and hardened enforcement posture for sensitive inboxes.",
    profile: {
      apiPort: "8787",
      smtpListenPort: "2525",
      imapProxyListenPort: "1143",
      imapProxyEnabled: "true",
      imapPollEnabled: "true",
      imapPollIntervalSec: "20",
      quarantineMailbox: "OC-QUARANTINE",
      upstreamSmtpHost: "smtp.gmail.com",
      upstreamSmtpPort: "587",
      upstreamSmtpSecure: "false",
      upstreamImapHost: "imap.gmail.com",
      upstreamImapPort: "993",
      upstreamImapSecure: "true",
      upstreamImapTlsRejectUnauthorized: "true",
      upstreamImapRejectMailbox: "[Gmail]/Trash",
    },
  },
  {
    id: "smtp-focused",
    name: "SMTP Focused",
    description: "Optimized for outbound control with inbound polling disabled.",
    profile: {
      apiPort: "8787",
      smtpListenPort: "2525",
      imapProxyListenPort: "1143",
      imapProxyEnabled: "true",
      imapPollEnabled: "false",
      imapPollIntervalSec: "60",
      quarantineMailbox: "OC-QUARANTINE",
      upstreamSmtpHost: "smtp.gmail.com",
      upstreamSmtpPort: "587",
      upstreamSmtpSecure: "false",
      upstreamImapHost: "imap.gmail.com",
      upstreamImapPort: "993",
      upstreamImapSecure: "true",
      upstreamImapTlsRejectUnauthorized: "true",
      upstreamImapRejectMailbox: "[Gmail]/Trash",
    },
  },
];

export const prettifyConfigKey = (key: string): string =>
  key
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/([A-Z])([A-Z][a-z])/g, "$1 $2")
    .replace(/^./, (value) => value.toUpperCase());

export const toConfigMap = (entries: Array<{ key: string; value: string }>): Record<string, string> => {
  const map: Record<string, string> = {};
  for (const entry of entries) {
    map[entry.key] = entry.value;
  }
  return map;
};
