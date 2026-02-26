import {
  SMTPServer,
  type SMTPServerAuthentication,
  type SMTPServerAuthenticationResponse,
  type SMTPServerDataStream,
  type SMTPServerSession,
} from "smtp-server";
import nodemailer from "nodemailer";
import { simpleParser } from "mailparser";
import { evaluateMessage } from "../rules/evaluator.js";
import {
  getConfig,
  listBlacklist,
  listRules,
  saveQuarantineMessage,
} from "../db/repository.js";
import type { FirewallMessage, RuleMatch } from "../types/index.js";

const extractAddresses = (input: unknown): string[] => {
  if (!input || typeof input !== "object" || !("value" in input)) {
    return [];
  }

  const value = (input as { value: Array<{ address: string }> }).value;
  return value.map((entry) => entry.address).filter(Boolean);
};

const buildFirewallMessage = async (
  raw: Buffer,
  direction: "inbound" | "outbound"
): Promise<FirewallMessage> => {
  const parsed = await simpleParser(raw);
  const from = extractAddresses(parsed.from)[0] ?? "";
  const to = extractAddresses(parsed.to);

  return {
    direction,
    from,
    to,
    subject: parsed.subject ?? "",
    text: parsed.text ?? "",
    html: parsed.html ? String(parsed.html) : "",
    raw: raw.toString("utf-8"),
  };
};

const reasons = (matches: RuleMatch[]): string => matches.map((item) => item.reason).join("; ");

export const startSmtpFirewallServer = (): SMTPServer => {
  const server = new SMTPServer({
    secure: false,
    authOptional: true,
    disabledCommands: ["STARTTLS"],
    onAuth(
      auth: SMTPServerAuthentication,
      _session: SMTPServerSession,
      callback: (err: Error | null | undefined, response?: SMTPServerAuthenticationResponse) => void
    ) {
      const config = getConfig();

      if (!config.smtpAuthUser || !config.smtpAuthPass) {
        callback(null, { user: "anonymous" });
        return;
      }

      if (auth.username === config.smtpAuthUser && auth.password === config.smtpAuthPass) {
        callback(null, { user: auth.username });
        return;
      }

      callback(new Error("Invalid credentials"));
    },
    onData(
      stream: SMTPServerDataStream,
      session: SMTPServerSession,
      callback: (err?: Error | null) => void
    ) {
      const chunks: Buffer[] = [];

      stream.on("data", (chunk: Buffer) => chunks.push(chunk));
      stream.on("error", (error: Error) => callback(error));
      stream.on("end", async () => {
        try {
          const config = getConfig();
          const raw = Buffer.concat(chunks);
          const message = await buildFirewallMessage(raw, "outbound");
          const rules = listRules();
          const blacklist = listBlacklist();
          const decision = evaluateMessage(message, rules, blacklist);
          const ruleJson = JSON.stringify(decision.matches);

          // Debug logging - show actual content being searched
          // eslint-disable-next-line no-console
          console.log("[smtp] ===== MESSAGE RECEIVED =====");
          // eslint-disable-next-line no-console
          console.log("[smtp] From:", message.from);
          // eslint-disable-next-line no-console
          console.log("[smtp] To:", message.to);
          // eslint-disable-next-line no-console
          console.log("[smtp] Subject:", message.subject);
          // eslint-disable-next-line no-console
          console.log("[smtp] Text content:", message.text);
          // eslint-disable-next-line no-console
          console.log("[smtp] HTML content:", message.html);
          // eslint-disable-next-line no-console
          console.log("[smtp] ----- RULES EVALUATION -----");
          // eslint-disable-next-line no-console
          console.log("[smtp] Rules checked:", rules.filter(r => r.enabled).map(r => ({
            id: r.id,
            name: r.name,
            field: r.field,
            pattern: r.pattern,
            isRegex: r.isRegex,
            caseSensitive: r.caseSensitive,
            action: r.action
          })));
          // eslint-disable-next-line no-console
          console.log("[smtp] ----- RESULT -----");
          // eslint-disable-next-line no-console
          console.log("[smtp] Action:", decision.action);
          // eslint-disable-next-line no-console
          console.log("[smtp] Match count:", decision.matches.length);
          // eslint-disable-next-line no-console
          console.log("[smtp] Matches:", decision.matches);
          // eslint-disable-next-line no-console
          console.log("[smtp] ===========================\n");
          const destinationList = (session.envelope?.rcptTo ?? []).map((entry) => entry.address);
          const mailFrom = session.envelope?.mailFrom;
          const forwardFrom =
            mailFrom && typeof mailFrom === "object" && "address" in mailFrom
              ? mailFrom.address
              : message.from;

          if (decision.action === "reject") {
            saveQuarantineMessage({
              direction: "outbound",
              fromAddr: message.from,
              toAddr: destinationList.join(", "),
              subject: message.subject,
              reason: `Rejected: ${reasons(decision.matches) || "manual policy"}`,
              rawMessage: message.raw,
              status: "discarded",
              matchedRules: ruleJson,
            });

            const smtpErr = new Error("Message rejected by OC firewall policy") as Error & {
              responseCode?: number;
            };
            smtpErr.responseCode = 554;
            callback(smtpErr);
            return;
          }

          if (decision.action === "quarantine") {
            saveQuarantineMessage({
              direction: "outbound",
              fromAddr: message.from,
              toAddr: destinationList.join(", "),
              subject: message.subject,
              reason: reasons(decision.matches) || "Policy quarantine",
              rawMessage: message.raw,
              status: "quarantined",
              matchedRules: ruleJson,
            });

            callback();
            return;
          }

          const transport = nodemailer.createTransport({
            host: config.upstreamSmtpHost,
            port: config.upstreamSmtpPort,
            secure: config.upstreamSmtpSecure,
            auth:
              config.upstreamSmtpUser && config.upstreamSmtpPass
                ? {
                    user: config.upstreamSmtpUser,
                    pass: config.upstreamSmtpPass,
                  }
                : undefined,
          });

          await transport.sendMail({
            envelope: {
              from: forwardFrom,
              to: destinationList,
            },
            raw,
          });

          if (decision.action === "flag") {
            saveQuarantineMessage({
              direction: "outbound",
              fromAddr: message.from,
              toAddr: destinationList.join(", "),
              subject: message.subject,
              reason: reasons(decision.matches) || "Flagged by policy",
              rawMessage: message.raw,
              status: "flagged-forwarded",
              matchedRules: ruleJson,
            });
          }

          callback();
        } catch (error) {
          callback(error as Error);
        }
      });
    },
  });

  const { smtpListenPort } = getConfig();
  server.listen(smtpListenPort, () => {
    // eslint-disable-next-line no-console
    console.log(`[smtp] listening on ${smtpListenPort}`);
  });

  server.on("error", (error: Error) => {
    // eslint-disable-next-line no-console
    console.error("[smtp] server error", error.message);
  });

  return server;
};
