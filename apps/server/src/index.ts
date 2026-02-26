import "dotenv/config";
import { getDb } from "./db/database.js";
import { ensureDefaultConfig, ensureDefaultRules } from "./db/repository.js";
import { startApiServer } from "./api/httpServer.js";
import { startImapPoller } from "./imap/imapPoller.js";
import { startImapProxy } from "./imap/imapProxy.js";
import { startSmtpFirewallServer } from "./smtp/smtpFirewallServer.js";

const bootstrap = (): void => {
  getDb();
  ensureDefaultConfig();
  ensureDefaultRules();

  startApiServer();
  startSmtpFirewallServer();
  startImapProxy();
  startImapPoller();

  // eslint-disable-next-line no-console
  console.log("[fireclaw] services initialized");
};

bootstrap();
