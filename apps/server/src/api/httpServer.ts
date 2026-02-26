import express from "express";
import cors from "cors";
import nodemailer from "nodemailer";
import { z } from "zod";
import { createBackupBuffer } from "../db/database.js";
import {
  addReleasedQuarantineUid,
  clearQuarantineOnly,
  createBlacklistEntry,
  createRule,
  deleteBlacklistEntry,
  deleteRule,
  ensureReleasedQuarantineUidsFromDb,
  getConfig,
  getQuarantineMessage,
  listBlacklist,
  listConfigEntries,
  listQuarantine,
  listRules,
  removeQuarantinedUid,
  resetDatabase,
  updateQuarantineStatus,
  updateRule,
  upsertConfig,
} from "../db/repository.js";
import { runImapGuardCycle } from "../imap/imapPoller.js";

const ruleSchema = z.object({
  name: z.string().min(1),
  field: z.enum(["from", "to", "subject", "body", "any"]),
  pattern: z.string().min(1),
  isRegex: z.boolean().default(false),
  caseSensitive: z.boolean().default(false),
  action: z.enum(["allow", "flag", "quarantine", "reject"]),
  enabled: z.boolean().default(true),
});

const blacklistSchema = z.object({
  value: z.string().min(1),
  type: z.enum(["email", "domain"]),
  notes: z.string().nullable().optional(),
  enabled: z.boolean().default(true),
});

const configSchema = z.record(z.string(), z.string());

export const startApiServer = (): express.Express => {
  const app = express();

  app.use(express.json({ limit: "5mb" }));
  app.use(
    cors({
      origin: (_, callback) => {
        callback(null, true);
      },
      credentials: true,
    }),
  );

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  app.get("/api/status", (_req, res) => {
    const config = getConfig();
    res.json({
      ok: true,
      services: {
        smtpFirewall: true,
        imapProxy: config.imapProxyEnabled,
        imapPoller: config.imapPollEnabled,
      },
      config: {
        ...config,
        upstreamImapPass: config.upstreamImapPass ? "********" : "",
        upstreamSmtpPass: config.upstreamSmtpPass ? "********" : "",
        smtpAuthPass: config.smtpAuthPass ? "********" : "",
        imapAuthPass: config.imapAuthPass ? "********" : "",
      },
    });
  });

  app.get("/api/config", (_req, res) => {
    res.json({ entries: listConfigEntries() });
  });

  app.put("/api/config", (req, res) => {
    const parsed = configSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }

    upsertConfig(parsed.data);
    res.json({ ok: true, entries: listConfigEntries() });
  });

  app.get("/api/rules", (_req, res) => {
    res.json({ rules: listRules() });
  });

  app.post("/api/rules", (req, res) => {
    const parsed = ruleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }

    const created = createRule(parsed.data);
    // eslint-disable-next-line no-console
    console.log(
      `[rules] created id=${created.id} name=${JSON.stringify(created.name)} field=${created.field} action=${created.action} regex=${created.isRegex} caseSensitive=${created.caseSensitive} enabled=${created.enabled} pattern=${JSON.stringify(created.pattern)}`,
    );
    void runImapGuardCycle({
      force: true,
      fullRescan: true,
      reason: "rules-changed",
    });
    res.status(201).json({ rule: created });
  });

  app.put("/api/rules/:id", (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }

    const parsed = ruleSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }

    const updated = updateRule(id, parsed.data);
    if (!updated) {
      res.status(404).json({ error: "Rule not found" });
      return;
    }

    // eslint-disable-next-line no-console
    console.log(
      `[rules] updated id=${updated.id} name=${JSON.stringify(updated.name)} field=${updated.field} action=${updated.action} regex=${updated.isRegex} caseSensitive=${updated.caseSensitive} enabled=${updated.enabled} pattern=${JSON.stringify(updated.pattern)}`,
    );
    void runImapGuardCycle({
      force: true,
      fullRescan: true,
      reason: "rules-changed",
    });
    res.json({ rule: updated });
  });

  app.delete("/api/rules/:id", (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }

    const ok = deleteRule(id);
    void runImapGuardCycle({
      force: true,
      fullRescan: true,
      reason: "rules-changed",
    });
    res.json({ ok });
  });

  app.get("/api/blacklist", (_req, res) => {
    res.json({ blacklist: listBlacklist() });
  });

  app.post("/api/blacklist", (req, res) => {
    const parsed = blacklistSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }

    try {
      const created = createBlacklistEntry({
        ...parsed.data,
        notes: parsed.data.notes ?? null,
      });

      void runImapGuardCycle({
        force: true,
        fullRescan: true,
        reason: "blacklist-changed",
      });
      res.status(201).json({ entry: created });
    } catch (error) {
      res.status(409).json({ error: (error as Error).message });
    }
  });

  app.delete("/api/blacklist/:id", (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }

    const ok = deleteBlacklistEntry(id);
    void runImapGuardCycle({
      force: true,
      fullRescan: true,
      reason: "blacklist-changed",
    });
    res.json({ ok });
  });

  app.get("/api/quarantine", (req, res) => {
    const limit = Number(req.query.limit ?? "100");
    const bounded = Number.isFinite(limit)
      ? Math.min(Math.max(limit, 1), 500)
      : 100;
    res.json({ messages: listQuarantine(bounded) });
  });

  app.post("/api/quarantine/:id/release", async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }

    const message = getQuarantineMessage(id);
    if (!message) {
      res.status(404).json({ error: "Message not found" });
      return;
    }

    if (message.direction !== "outbound") {
      updateQuarantineStatus(id, "released");
      if (message.imapUid != null) {
        removeQuarantinedUid(message.imapUid);
        addReleasedQuarantineUid(message.imapUid);
      }
      res.json({
        ok: true,
        note: "Inbound message marked released; it will appear again in the proxy client on next sync.",
      });
      return;
    }

    try {
      const config = getConfig();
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

      // Parse recipients from stored toAddr (comma-separated)
      const recipients = message.toAddr
        .split(",")
        .map((addr) => addr.trim())
        .filter(Boolean);

      await transport.sendMail({
        envelope: {
          from: message.fromAddr,
          to: recipients,
        },
        raw: message.rawMessage,
      });

      updateQuarantineStatus(id, "released");
      res.json({ ok: true });
    } catch (error) {
      res.status(502).json({ error: (error as Error).message });
    }
  });

  app.post("/api/quarantine/:id/discard", (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }

    const ok = updateQuarantineStatus(id, "discarded");
    res.json({ ok });
  });

  app.get("/api/database/backup", async (_req, res) => {
    try {
      const buffer = await createBackupBuffer();
      const filename = `fireclaw-backup-${new Date().toISOString().slice(0, 10)}.db`;
      res.setHeader("Content-Type", "application/octet-stream");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${filename}"`,
      );
      res.send(buffer);
    } catch (error) {
      res.status(500).json({ error: (error as Error).message });
    }
  });

  app.post("/api/database/clear", (_req, res) => {
    try {
      resetDatabase();
      void runImapGuardCycle({
        force: true,
        fullRescan: true,
        reason: "database-cleared",
      });
      res.json({ ok: true });
    } catch (error) {
      res.status(500).json({ error: (error as Error).message });
    }
  });

  app.post("/api/database/clear-quarantine", (_req, res) => {
    try {
      clearQuarantineOnly();
      void runImapGuardCycle({
        force: true,
        fullRescan: true,
        reason: "quarantine-cleared",
      });
      res.json({ ok: true });
    } catch (error) {
      res.status(500).json({ error: (error as Error).message });
    }
  });

  // Debug endpoint to test pattern matching
  app.post("/api/debug/test-pattern", (req, res) => {
    try {
      const { pattern, text, isRegex, caseSensitive } = req.body;

      if (!pattern || !text) {
        res.status(400).json({ error: "pattern and text are required" });
        return;
      }

      let result = false;
      let error = null;

      if (isRegex) {
        try {
          const regex = new RegExp(pattern, caseSensitive ? "" : "i");
          result = regex.test(text);
        } catch (err) {
          error = (err as Error).message;
        }
      } else {
        if (caseSensitive) {
          result = text.includes(pattern);
        } else {
          result = text.toLowerCase().includes(pattern.toLowerCase());
        }
      }

      res.json({
        pattern,
        text: text.substring(0, 200),
        isRegex,
        caseSensitive,
        result,
        error,
      });
    } catch (error) {
      res.status(500).json({ error: (error as Error).message });
    }
  });

  app.use(
    (
      error: Error,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      // eslint-disable-next-line no-console
      console.error("[api] error", error.message);
      res.status(500).json({ error: "Internal server error" });
    },
  );

  const { apiPort } = getConfig();
  app.listen(apiPort, () => {
    ensureReleasedQuarantineUidsFromDb();
    // eslint-disable-next-line no-console
    console.log(`[api] listening on ${apiPort}`);
  });

  return app;
};
