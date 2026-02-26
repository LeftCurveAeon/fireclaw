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
  /** Set for inbound quarantined; used to unhide from proxy when released. */
  imapUid: number | null;
}
