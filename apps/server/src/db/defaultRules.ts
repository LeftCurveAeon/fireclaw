/**
 * Default rules seeded on first run
 */

export interface DefaultRule {
  name: string;
  field: "from" | "to" | "subject" | "body" | "any";
  pattern: string;
  isRegex: boolean;
  caseSensitive: boolean;
  action: "allow" | "flag" | "quarantine" | "reject";
  enabled: boolean;
}

export const defaultRules: DefaultRule[] = [
  {
    name: "English Profanity - Common Words",
    field: "body",
    pattern: "\\b(fuck|shit|damn|bitch|ass|cunt|dick|piss|bastard|slut|whore)\\b",
    isRegex: true,
    caseSensitive: false,
    action: "quarantine",
    enabled: false, // Disabled by default, user can enable
  },
  {
    name: "English Profanity - Obfuscated (asterisks/spaces)",
    field: "body",
    pattern: "\\b(f[\\s\\*]*u[\\s\\*]*c[\\s\\*]*k|s[\\s\\*]*h[\\s\\*]*i[\\s\\*]*t|d[\\s\\*]*a[\\s\\*]*m[\\s\\*]*n)\\b",
    isRegex: true,
    caseSensitive: false,
    action: "quarantine",
    enabled: false,
  },
  {
    name: "Suspicious Keywords - Phishing",
    field: "any",
    pattern: "\\b(verify your account|suspended account|urgent action required|confirm your identity|click here immediately)\\b",
    isRegex: true,
    caseSensitive: false,
    action: "flag",
    enabled: false,
  },
  {
    name: "Suspicious Keywords - Financial Scams",
    field: "any",
    pattern: "\\b(wire transfer|bitcoin wallet|crypto investment|guaranteed returns|nigerian prince)\\b",
    isRegex: true,
    caseSensitive: false,
    action: "quarantine",
    enabled: false,
  },
];
