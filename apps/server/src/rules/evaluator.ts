import type { BlacklistEntry, FirewallMessage, Rule, RuleAction, RuleDecision, RuleMatch } from "../types/index.js";

const ACTION_PRIORITY: Record<RuleAction, number> = {
  allow: 0,
  flag: 1,
  quarantine: 2,
  reject: 3,
};

const normalizeAddress = (value: string): string => value.trim().toLowerCase();

const extractDomain = (email: string): string => {
  const idx = email.lastIndexOf("@");
  if (idx < 0) {
    return "";
  }

  return email.slice(idx + 1).toLowerCase();
};

const matchesPattern = (value: string, rule: Rule): boolean => {
  if (rule.isRegex) {
    try {
      const regex = new RegExp(rule.pattern, rule.caseSensitive ? "" : "i");
      const result = regex.test(value);

      // Debug logging for regex matches
      if (result) {
        // eslint-disable-next-line no-console
        console.log(`[evaluator] REGEX MATCH - Rule: "${rule.name}", Pattern: "${rule.pattern}", Matched in: "${value.substring(0, 100)}..."`);
      }

      return result;
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error(`[evaluator] Invalid regex pattern in rule "${rule.name}": ${rule.pattern}`, err);
      return false;
    }
  }

  if (rule.caseSensitive) {
    return value.includes(rule.pattern);
  }

  return value.toLowerCase().includes(rule.pattern.toLowerCase());
};

const valuesForField = (message: FirewallMessage, field: Rule["field"]): string[] => {
  if (field === "from") {
    return [message.from];
  }

  if (field === "to") {
    return message.to;
  }

  if (field === "subject") {
    return [message.subject];
  }

  if (field === "body") {
    return [message.text, message.html].filter(Boolean);
  }

  return [message.from, message.subject, message.text, message.html, ...message.to];
};

export interface EvaluationCheck {
  kind: "blacklist" | "rule";
  label: string;
  action: RuleAction;
  matched: boolean;
  detail: string;
}

const findBlacklistMatches = (message: FirewallMessage, entries: BlacklistEntry[]): RuleMatch[] => {
  const participants = [message.from, ...message.to].map(normalizeAddress);

  const matches: RuleMatch[] = [];
  for (const entry of entries) {
    if (!entry.enabled) {
      continue;
    }

    const normalized = entry.value.toLowerCase().trim();
    const matched = participants.some((address) => {
      if (entry.type === "email") {
        return address === normalized;
      }
      return extractDomain(address) === normalized;
    });

    if (!matched) {
      continue;
    }

    matches.push({
      source: "blacklist",
      id: entry.id,
      label: `blacklist:${entry.type}:${entry.value}`,
      action: "quarantine",
      reason: `Matched blacklist ${entry.type} \"${entry.value}\"`,
    });
  }

  return matches;
};

const findRuleMatches = (message: FirewallMessage, rules: Rule[]): RuleMatch[] => {
  const matches: RuleMatch[] = [];
  for (const rule of rules) {
    if (!rule.enabled) {
      continue;
    }

    const values = valuesForField(message, rule.field);

    // Debug: Show what we're checking
    // eslint-disable-next-line no-console
    console.log(`[evaluator] Checking rule \"${rule.name}\" (${rule.field})`);
    // eslint-disable-next-line no-console
    console.log(`[evaluator]   Pattern: \"${rule.pattern}\" (regex: ${rule.isRegex}, caseSensitive: ${rule.caseSensitive})`);
    // eslint-disable-next-line no-console
    console.log(`[evaluator]   Testing against ${values.length} value(s):`);
    values.forEach((v, i) => {
      // eslint-disable-next-line no-console
      console.log(`[evaluator]     [${i}] ${v.substring(0, 100)}${v.length > 100 ? "..." : ""}`);
    });

    const matched = values.some((value) => matchesPattern(value, rule));

    // eslint-disable-next-line no-console
    console.log(`[evaluator]   Result: ${matched ? "MATCH ✓" : "NO MATCH ✗"}\n`);

    if (!matched) {
      continue;
    }

    matches.push({
      source: "rule",
      id: rule.id,
      label: rule.name,
      action: rule.action,
      reason: `Matched rule \"${rule.name}\" (${rule.field})`,
    });
  }

  return matches;
};

export const evaluateMessage = (
  message: FirewallMessage,
  rules: Rule[],
  blacklist: BlacklistEntry[]
): RuleDecision => {
  const matches = [...findBlacklistMatches(message, blacklist), ...findRuleMatches(message, rules)];

  if (!matches.length) {
    return {
      action: "allow",
      matches: [],
    };
  }

  const action = matches.reduce<RuleAction>((current, match) => {
    return ACTION_PRIORITY[match.action] > ACTION_PRIORITY[current] ? match.action : current;
  }, "allow");

  return { action, matches };
};

export const evaluateMessageDetailed = (
  message: FirewallMessage,
  rules: Rule[],
  blacklist: BlacklistEntry[]
): RuleDecision & { checks: EvaluationCheck[] } => {
  const participants = [message.from, ...message.to].map(normalizeAddress);
  const checks: EvaluationCheck[] = [];

  for (const entry of blacklist) {
    if (!entry.enabled) {
      continue;
    }

    const normalized = entry.value.toLowerCase().trim();
    const matched = participants.some((address) =>
      entry.type === "email" ? address === normalized : extractDomain(address) === normalized
    );

    checks.push({
      kind: "blacklist",
      label: `blacklist:${entry.type}:${entry.value}`,
      action: "quarantine",
      matched,
      detail: matched
        ? `participant matched ${entry.type} ${entry.value}`
        : `no participant matched ${entry.type} ${entry.value}`,
    });
  }

  for (const rule of rules) {
    if (!rule.enabled) {
      continue;
    }

    const values = valuesForField(message, rule.field);
    const matched = values.some((value) => matchesPattern(value, rule));
    checks.push({
      kind: "rule",
      label: `rule:${rule.id}:${rule.name}`,
      action: rule.action,
      matched,
      detail: matched
        ? `matched on field=${rule.field}`
        : `no match on field=${rule.field}`,
    });
  }

  const decision = evaluateMessage(message, rules, blacklist);
  return { ...decision, checks };
};
