export type RuleAction = "allow" | "flag" | "quarantine" | "reject";

export type RuleField = "from" | "to" | "subject" | "body" | "any";

export interface Rule {
  id: number;
  name: string;
  field: RuleField;
  pattern: string;
  isRegex: boolean;
  caseSensitive: boolean;
  action: RuleAction;
  enabled: boolean;
  createdAt: string;
}

export interface BlacklistEntry {
  id: number;
  value: string;
  type: "email" | "domain";
  enabled: boolean;
  notes: string | null;
  createdAt: string;
}

export interface FirewallMessage {
  direction: "inbound" | "outbound";
  from: string;
  to: string[];
  subject: string;
  text: string;
  html: string;
  raw: string;
}

export interface RuleMatch {
  source: "rule" | "blacklist";
  id: number | null;
  label: string;
  action: RuleAction;
  reason: string;
}

export interface RuleDecision {
  action: RuleAction;
  matches: RuleMatch[];
}

export interface AppConfig {
  apiPort: number;
  smtpListenPort: number;
  imapProxyListenPort: number;
  imapProxyEnabled: boolean;
  imapPollEnabled: boolean;
  imapPollIntervalSec: number;
  quarantineMailbox: string;
  upstreamSmtpHost: string;
  upstreamSmtpPort: number;
  upstreamSmtpSecure: boolean;
  upstreamSmtpUser: string;
  upstreamSmtpPass: string;
  upstreamImapHost: string;
  upstreamImapPort: number;
  upstreamImapSecure: boolean;
  upstreamImapTlsRejectUnauthorized: boolean;
  upstreamImapRejectMailbox: string;
  upstreamImapUser: string;
  upstreamImapPass: string;
  smtpAuthUser: string;
  smtpAuthPass: string;
  imapAuthUser: string;
  imapAuthPass: string;
  frontendOrigin: string;
  preventClientDeletion: boolean;
}

export interface QuarantineMessage {
  id: number;
  direction: "inbound" | "outbound";
  fromAddr: string;
  toAddr: string;
  subject: string;
  reason: string;
  rawMessage: string;
  status: "quarantined" | "released" | "discarded" | "flagged-forwarded";
  matchedRules: string;
  createdAt: string;
  /** Set for inbound quarantined messages; used to unhide from proxy when released. */
  imapUid: number | null;
}
