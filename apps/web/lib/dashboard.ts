import type { QuarantineMessage, Rule } from "./types";

export const countEnabledRules = (rules: Rule[]): number => rules.filter((rule) => rule.enabled).length;

export const countQuarantineBacklog = (messages: QuarantineMessage[]): number =>
  messages.filter((message) => message.status === "quarantined").length;

export const toPercent = (value: number, total: number): number => {
  if (!total) {
    return 0;
  }

  return Math.round((value / total) * 100);
};
