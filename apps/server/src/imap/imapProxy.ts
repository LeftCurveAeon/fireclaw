import net from "node:net";
import tls from "node:tls";
import { getConfig, getFlaggedUids, getQuarantinedUids, getRejectedUids, getClientDeletedUids, addClientDeletedUid } from "../db/repository.js";
import { runImapGuardCycle } from "./imapPoller.js";

type UpstreamSocket = net.Socket | tls.TLSSocket;

interface ParsedCommand {
  tag: string;
  command: string;
  args: string;
}

interface LineReader {
  readLine: (timeoutMs?: number) => Promise<string>;
  dispose: () => void;
}

/** Reads IMAP responses; supports literals via readBytes. */
interface UpstreamReader {
  readLine: (timeoutMs?: number) => Promise<string>;
  readBytes: (n: number, timeoutMs?: number) => Promise<Buffer>;
  dispose: () => void;
}

const IMAP_GREETING = "* OK OC Firewall IMAP proxy ready";
const PROXY_CAPABILITY = "IMAP4rev1 AUTH=PLAIN AUTH=LOGIN IDLE UIDPLUS MOVE";

const quote = (value: string): string => `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

const sendLine = (socket: net.Socket, line: string): void => {
  socket.write(`${line}\r\n`);
};

const parseCommand = (line: string): ParsedCommand | null => {
  const match = line.match(/^(\S+)\s+(\S+)(?:\s+(.*))?$/);
  if (!match) {
    return null;
  }

  return {
    tag: match[1],
    command: match[2].toUpperCase(),
    args: match[3] ?? "",
  };
};

const tokenizeArgs = (input: string): string[] => {
  const values: string[] = [];
  let current = "";
  let inQuotes = false;
  let escaping = false;

  for (const char of input.trim()) {
    if (escaping) {
      current += char;
      escaping = false;
      continue;
    }

    if (char === "\\") {
      escaping = true;
      continue;
    }

    if (char === '"') {
      inQuotes = !inQuotes;
      continue;
    }

    if (!inQuotes && char === " ") {
      if (current) {
        values.push(current);
        current = "";
      }
      continue;
    }

    current += char;
  }

  if (current) {
    values.push(current);
  }

  return values;
};

const decodeAuthPlain = (value: string): { username: string; password: string } | null => {
  try {
    const decoded = Buffer.from(value, "base64").toString("utf-8");
    const parts = decoded.split("\u0000");
    if (parts.length >= 3) {
      return {
        username: parts[1] ?? "",
        password: parts[2] ?? "",
      };
    }

    if (parts.length === 2) {
      return {
        username: parts[0] ?? "",
        password: parts[1] ?? "",
      };
    }

    return null;
  } catch {
    return null;
  }
};

const createLineReader = (socket: UpstreamSocket): LineReader => {
  let buffer = "";
  const lines: string[] = [];
  const waiters: Array<(line: string) => void> = [];

  const onData = (chunk: Buffer) => {
    buffer += chunk.toString("utf-8");

    while (true) {
      const idx = buffer.indexOf("\r\n");
      if (idx === -1) {
        break;
      }

      const line = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);

      const waiter = waiters.shift();
      if (waiter) {
        waiter(line);
      } else {
        lines.push(line);
      }
    }
  };

  socket.on("data", onData);

  return {
    readLine(timeoutMs = 10000) {
      if (lines.length) {
        return Promise.resolve(lines.shift() as string);
      }

      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          const idx = waiters.indexOf(waiter);
          if (idx >= 0) {
            waiters.splice(idx, 1);
          }
          reject(new Error("Timeout waiting IMAP upstream response"));
        }, timeoutMs);

        const waiter = (line: string) => {
          clearTimeout(timer);
          resolve(line);
        };

        waiters.push(waiter);
      });
    },
    dispose() {
      socket.off("data", onData);
    },
  };
};

const createUpstreamReader = (socket: UpstreamSocket): UpstreamReader => {
  let buffer = Buffer.alloc(0);
  const lineWaiters: Array<{ resolve: (line: string) => void; reject: (err: Error) => void; timeout: ReturnType<typeof setTimeout> }> = [];
  const bytesWaiters: Array<{ need: number; resolve: (b: Buffer) => void; reject: (err: Error) => void; timeout: ReturnType<typeof setTimeout> }> = [];
  const defaultTimeout = 60000;

  const flushWaiters = () => {
    while (buffer.length > 0 && lineWaiters.length > 0) {
      const crlfIdx = buffer.indexOf("\r\n");
      if (crlfIdx < 0) break;
      const line = buffer.slice(0, crlfIdx).toString("utf-8");
      buffer = buffer.slice(crlfIdx + 2);
      const w = lineWaiters.shift()!;
      clearTimeout(w.timeout);
      w.resolve(line);
    }
    bytesWaiters.sort((a, b) => a.need - b.need);
    while (bytesWaiters.length > 0 && buffer.length >= bytesWaiters[0].need) {
      const w = bytesWaiters.shift()!;
      clearTimeout(w.timeout);
      const n = w.need;
      w.resolve(buffer.slice(0, n));
      buffer = buffer.slice(n);
    }
  };

  socket.on("data", (chunk: Buffer) => {
    buffer = Buffer.concat([buffer, chunk]);
    flushWaiters();
  });

  return {
    async readLine(timeoutMs = defaultTimeout) {
      const crlfIdx = buffer.indexOf("\r\n");
      if (crlfIdx >= 0) {
        const line = buffer.slice(0, crlfIdx).toString("utf-8");
        buffer = buffer.slice(crlfIdx + 2);
        return line;
      }
      return new Promise<string>((resolve, reject) => {
        const timeout = setTimeout(() => {
          const i = lineWaiters.findIndex((x) => x.resolve === resolve);
          if (i >= 0) lineWaiters.splice(i, 1);
          reject(new Error("Timeout waiting for upstream line"));
        }, timeoutMs);
        lineWaiters.push({ resolve, reject, timeout });
        flushWaiters();
      });
    },
    async readBytes(n: number, timeoutMs = defaultTimeout) {
      if (buffer.length >= n) {
        const out = buffer.slice(0, n);
        buffer = buffer.slice(n);
        return out;
      }
      return new Promise<Buffer>((resolve, reject) => {
        const timeout = setTimeout(() => {
          const i = bytesWaiters.findIndex((x) => x.resolve === resolve);
          if (i >= 0) bytesWaiters.splice(i, 1);
          reject(new Error("Timeout waiting for upstream bytes"));
        }, timeoutMs);
        bytesWaiters.push({ need: n, resolve, reject, timeout });
        bytesWaiters.sort((a, b) => a.need - b.need);
        flushWaiters();
      });
    },
    dispose() {
      socket.removeAllListeners("data");
    },
  };
};

/** Consume one line; if it ends with a literal size {n}, consume n bytes too. Returns full response (line + optional literal). */
const readLineMaybeLiteral = async (
  reader: UpstreamReader,
  timeoutMs: number
): Promise<{ line: string; literal?: Buffer }> => {
  const line = await reader.readLine(timeoutMs);
  const litMatch = line.match(/\{(\d+)\}\s*$/);
  if (litMatch) {
    const n = Number(litMatch[1]);
    const literal = await reader.readBytes(n, timeoutMs);
    return { line, literal };
  }
  return { line };
};

const connectUpstream = async (): Promise<{ socket: UpstreamSocket; reader: UpstreamReader }> => {
  const cfg = getConfig();

  const socket = await new Promise<UpstreamSocket>((resolve, reject) => {
    const onError = (error: Error) => reject(error);

    if (cfg.upstreamImapSecure) {
      const tlsSocket = tls.connect(
        {
          port: cfg.upstreamImapPort,
          host: cfg.upstreamImapHost,
          rejectUnauthorized: cfg.upstreamImapTlsRejectUnauthorized,
        },
        () => {
          tlsSocket.off("error", onError);
          resolve(tlsSocket);
        }
      );
      tlsSocket.once("error", onError);
      return;
    }

    const netSocket = net.connect(cfg.upstreamImapPort, cfg.upstreamImapHost, () => {
      netSocket.off("error", onError);
      resolve(netSocket);
    });
    netSocket.once("error", onError);
  });

  const reader = createUpstreamReader(socket);
  const greeting = await reader.readLine(12000);
  if (!greeting.startsWith("*")) {
    reader.dispose();
    socket.destroy();
    throw new Error("Invalid upstream IMAP greeting");
  }

  return { socket, reader };
};

const upstreamLogin = async (socket: UpstreamSocket, reader: UpstreamReader): Promise<void> => {
  const cfg = getConfig();
  if (!cfg.upstreamImapUser || !cfg.upstreamImapPass) {
    throw new Error("Upstream IMAP credentials are missing");
  }

  const tag = "XFWLOGIN";
  socket.write(`${tag} LOGIN ${quote(cfg.upstreamImapUser)} ${quote(cfg.upstreamImapPass)}\r\n`);

  while (true) {
    const line = await reader.readLine(12000);
    if (!line.toUpperCase().startsWith(`${tag} `)) {
      continue;
    }

    if (!line.toUpperCase().includes(" OK")) {
      throw new Error("Upstream IMAP login failed");
    }

    break;
  }
};

const isLocalImapAuthValid = (username: string, password: string): boolean => {
  const cfg = getConfig();

  const authConfigured = Boolean(cfg.imapAuthUser && cfg.imapAuthPass);
  if (!authConfigured) {
    return true;
  }

  return username === cfg.imapAuthUser && password === cfg.imapAuthPass;
};

export const startImapProxy = (): net.Server | null => {
  const config = getConfig();

  if (!config.imapProxyEnabled) {
    // eslint-disable-next-line no-console
    console.log("[imap-proxy] disabled");
    return null;
  }

  const server = net.createServer((clientSocket) => {
    // eslint-disable-next-line no-console
    console.log("[imap-proxy] client connected");
    sendLine(clientSocket, IMAP_GREETING);

    let upstreamSocket: UpstreamSocket | null = null;
    let clientBuffer = "";
    let passThrough = false;
    let authInProgress = false;
    let pendingAuthTag: string | null = null;

    const closeAll = () => {
      upstreamSocket?.destroy();
      clientSocket.destroy();
    };

    const enablePassThrough = () => {
      if (!upstreamSocket || passThrough) {
        return;
      }

      passThrough = true;

      if (clientBuffer) {
        upstreamSocket.write(clientBuffer);
        clientBuffer = "";
      }

      clientSocket.pipe(upstreamSocket);
      upstreamSocket.pipe(clientSocket);
    };

    type MailboxState = {
      mailbox: string;
      exists: number;
      uidToClientSeq: Map<number, number>;
      visibleUids: number[];
    };

    let filterMode = false;
    const commandQueue: string[] = [];
    let processing = false;
    let mailboxState: MailboxState | null = null;
    const isHiddenUid = (uid: number): boolean => {
      const rej = getRejectedUids();
      const quar = getQuarantinedUids();
      const flag = getFlaggedUids();
      const clientDel = getClientDeletedUids();
      return rej.has(uid) || quar.has(uid) || flag.has(uid) || clientDel.has(uid);
    };

    const processOneResponse = async (
      reader: UpstreamReader,
      tag: string,
      sendToClient: (line: string, literal?: Buffer) => void,
      timeoutMs: number
    ): Promise<void> => {
      while (true) {
        const { line, literal } = await readLineMaybeLiteral(reader, timeoutMs);
        sendToClient(line, literal);
        if (line.startsWith(tag + " ")) break;
      }
    };

    const processCommand = async (rawLine: string): Promise<void> => {
      if (!upstreamSocket || !reader) return;
      const parsed = parseCommand(rawLine);
      if (!parsed) {
        sendLine(clientSocket, "* BAD Could not parse command");
        return;
      }
      const { tag, command, args } = parsed;
      const fullCmd = `${tag} ${command}${args ? " " + args : ""}`;
      const timeout = 60000;

      // Helper to convert sequence set to UIDs
      const seqSetToUids = (seqSet: string): number[] => {
        if (!mailboxState || mailboxState.mailbox !== "INBOX") return [];
        const uids: number[] = [];
        const parts = seqSet.split(",");
        for (const p of parts) {
          if (p.includes(":")) {
            const [lo, hi] = p.split(":");
            const low = lo === "*" ? mailboxState.visibleUids.length : Number(lo);
            const high = hi === "*" ? mailboxState.visibleUids.length : Number(hi);
            for (let i = low; i <= high; i++) {
              const uid = mailboxState.visibleUids[i - 1];
              if (uid) uids.push(uid);
            }
          } else {
            const seq = p === "*" ? mailboxState.visibleUids.length : Number(p);
            const uid = mailboxState.visibleUids[seq - 1];
            if (uid) uids.push(uid);
          }
        }
        return uids;
      };

      // Helper to parse UID set
      const parseUidSet = (uidSet: string): number[] => {
        const uids: number[] = [];
        const parts = uidSet.split(",");
        for (const p of parts) {
          if (p.includes(":")) {
            const [lo, hi] = p.split(":");
            const low = Number(lo);
            const high = Number(hi);
            for (let i = low; i <= high; i++) {
              uids.push(i);
            }
          } else {
            uids.push(Number(p));
          }
        }
        return uids.filter((n) => Number.isFinite(n) && n > 0);
      };

      // Prevent client deletion if configured
      const cfg = getConfig();
      if (cfg.preventClientDeletion && mailboxState?.mailbox === "INBOX") {
        // Intercept STORE commands that add \Deleted flag
        if (command === "STORE" && args?.toUpperCase().includes("\\DELETED")) {
          const match = args?.match(/^(\S+)\s+/);
          if (match) {
            const seqSet = match[1];
            const uids = seqSetToUids(seqSet);
            uids.forEach((uid) => addClientDeletedUid(uid));
            // eslint-disable-next-line no-console
            console.log(`[imap-proxy] Intercepted STORE \\Deleted for UIDs ${uids.join(",")} (preventClientDeletion enabled)`);
          }
          sendLine(clientSocket, `${tag} OK STORE completed (local only, not synced to server)`);
          return;
        }

        // Intercept UID STORE commands
        if (command === "UID" && args?.toUpperCase().startsWith("STORE") && args?.toUpperCase().includes("\\DELETED")) {
          const match = args?.match(/^STORE\s+(\S+)\s+/i);
          if (match) {
            const uidSet = match[1];
            const uids = parseUidSet(uidSet);
            uids.forEach((uid) => addClientDeletedUid(uid));
            // eslint-disable-next-line no-console
            console.log(`[imap-proxy] Intercepted UID STORE \\Deleted for UIDs ${uids.join(",")} (preventClientDeletion enabled)`);
          }
          sendLine(clientSocket, `${tag} OK UID STORE completed (local only, not synced to server)`);
          return;
        }

        // Intercept MOVE commands
        if (command === "MOVE") {
          const match = args?.match(/^(\S+)\s+/);
          if (match) {
            const seqSet = match[1];
            const uids = seqSetToUids(seqSet);
            uids.forEach((uid) => addClientDeletedUid(uid));
            // eslint-disable-next-line no-console
            console.log(`[imap-proxy] Intercepted MOVE for UIDs ${uids.join(",")} (preventClientDeletion enabled)`);
          }
          sendLine(clientSocket, `${tag} OK MOVE completed (local only, not synced to server)`);
          return;
        }

        // Intercept UID MOVE commands
        if (command === "UID" && args?.toUpperCase().startsWith("MOVE")) {
          const match = args?.match(/^MOVE\s+(\S+)\s+/i);
          if (match) {
            const uidSet = match[1];
            const uids = parseUidSet(uidSet);
            uids.forEach((uid) => addClientDeletedUid(uid));
            // eslint-disable-next-line no-console
            console.log(`[imap-proxy] Intercepted UID MOVE for UIDs ${uids.join(",")} (preventClientDeletion enabled)`);
          }
          sendLine(clientSocket, `${tag} OK UID MOVE completed (local only, not synced to server)`);
          return;
        }

        // Intercept COPY commands to Trash
        if (command === "COPY" && args?.toUpperCase().includes("TRASH")) {
          const match = args?.match(/^(\S+)\s+/);
          if (match) {
            const seqSet = match[1];
            const uids = seqSetToUids(seqSet);
            uids.forEach((uid) => addClientDeletedUid(uid));
            // eslint-disable-next-line no-console
            console.log(`[imap-proxy] Intercepted COPY to Trash for UIDs ${uids.join(",")} (preventClientDeletion enabled)`);
          }
          sendLine(clientSocket, `${tag} OK COPY completed (local only, not synced to server)`);
          return;
        }

        // Intercept UID COPY to Trash
        if (command === "UID" && args?.toUpperCase().startsWith("COPY") && args?.toUpperCase().includes("TRASH")) {
          const match = args?.match(/^COPY\s+(\S+)\s+/i);
          if (match) {
            const uidSet = match[1];
            const uids = parseUidSet(uidSet);
            uids.forEach((uid) => addClientDeletedUid(uid));
            // eslint-disable-next-line no-console
            console.log(`[imap-proxy] Intercepted UID COPY to Trash for UIDs ${uids.join(",")} (preventClientDeletion enabled)`);
          }
          sendLine(clientSocket, `${tag} OK UID COPY completed (local only, not synced to server)`);
          return;
        }

        // Intercept EXPUNGE commands - no specific UIDs, just acknowledge
        if (command === "EXPUNGE") {
          // eslint-disable-next-line no-console
          console.log("[imap-proxy] Intercepted EXPUNGE (preventClientDeletion enabled)");
          sendLine(clientSocket, `${tag} OK EXPUNGE completed (local only, not synced to server)`);
          return;
        }

        // Intercept UID EXPUNGE commands
        if (command === "UID" && args?.toUpperCase().startsWith("EXPUNGE")) {
          const match = args?.match(/^EXPUNGE\s+(\S+)/i);
          if (match) {
            const uidSet = match[1];
            const uids = parseUidSet(uidSet);
            uids.forEach((uid) => addClientDeletedUid(uid));
            // eslint-disable-next-line no-console
            console.log(`[imap-proxy] Intercepted UID EXPUNGE for UIDs ${uids.join(",")} (preventClientDeletion enabled)`);
          }
          sendLine(clientSocket, `${tag} OK UID EXPUNGE completed (local only, not synced to server)`);
          return;
        }
      }

      if (command === "SELECT") {
        const mb = args?.trim().replace(/^"|"$/g, "") ?? "";
        if (mb !== "INBOX") {
          mailboxState = null;
          upstreamSocket.write(fullCmd + "\r\n");
          await processOneResponse(reader, tag, (line, lit) => {
            sendLine(clientSocket, line);
            if (lit) clientSocket.write(lit);
          }, timeout);
          return;
        }
        upstreamSocket.write(fullCmd + "\r\n");
        const selectLines: string[] = [];
        while (true) {
          const line = await reader.readLine(timeout);
          selectLines.push(line);
          if (line.startsWith(tag + " ")) break;
        }
        const fetchTag = "XFW" + Date.now();
        upstreamSocket.write(`${fetchTag} UID FETCH 1:* (UID)\r\n`);
        const allUids: number[] = [];
        while (true) {
          const line = await reader.readLine(timeout);
          const m = line.match(/^\*\s+\d+\s+FETCH\s+\(UID\s+(\d+)\)/);
          if (m) allUids.push(Number(m[1]));
          if (line.startsWith(fetchTag + " ")) break;
        }
        const visibleUids = allUids.filter((uid) => !isHiddenUid(uid)).sort((a, b) => a - b);
        const uidToClientSeq = new Map<number, number>();
        visibleUids.forEach((uid, i) => uidToClientSeq.set(uid, i + 1));
        mailboxState = { mailbox: "INBOX", exists: visibleUids.length, uidToClientSeq, visibleUids };
        for (const ln of selectLines) {
          if (/^\*\d+\s+EXISTS/.test(ln)) {
            sendLine(clientSocket, `* ${visibleUids.length} EXISTS`);
          } else {
            sendLine(clientSocket, ln);
          }
        }
        return;
      }

      if (command === "FETCH" && mailboxState?.mailbox === "INBOX" && mailboxState.visibleUids.length > 0) {
        const seqAttrMatch = args?.match(/^(\d+:\*|\d+(?::\d+)?(?:,\d+(?::\d+)?)*)\s+\((.*)\)/);
        if (seqAttrMatch) {
          const seqSet = seqAttrMatch[1];
          const fetchAttrs = seqAttrMatch[2];
          let uidsToFetch: number[];
          if (seqSet === "1:*" || seqSet === "*") {
            uidsToFetch = [...mailboxState.visibleUids];
          } else {
            uidsToFetch = [];
            const parts = seqSet.split(",");
            for (const p of parts) {
              if (p.includes(":")) {
                const [lo, hi] = p.split(":");
                const low = lo === "*" ? 1 : Number(lo);
                const high = hi === "*" ? mailboxState.visibleUids.length : Number(hi);
                for (let i = low; i <= high; i++) {
                  const uid = mailboxState.visibleUids[i - 1];
                  if (uid) uidsToFetch.push(uid);
                }
              } else {
                const uid = mailboxState.visibleUids[Number(p) - 1];
                if (uid) uidsToFetch.push(uid);
              }
            }
          }
          if (uidsToFetch.length === 0) {
            sendLine(clientSocket, `${tag} OK FETCH completed`);
            return;
          }
          upstreamSocket.write(`${tag} UID FETCH ${uidsToFetch.join(",")} (${fetchAttrs})\r\n`);
          while (true) {
            const { line, literal } = await readLineMaybeLiteral(reader, timeout);
            if (line.startsWith(tag + " ")) {
              sendLine(clientSocket, line);
              break;
            }
            const fetchMatch = line.match(/^\*\s+(\d+)\s+FETCH/);
            if (fetchMatch) {
              const uidM = line.match(/UID\s+(\d+)/);
              const uid = uidM ? Number(uidM[1]) : 0;
              const clientSeq = mailboxState.uidToClientSeq.get(uid);
              if (clientSeq !== undefined) {
                const newLine = line.replace(/^\*\s+\d+/, "* " + String(clientSeq));
                sendLine(clientSocket, newLine);
                if (literal) clientSocket.write(literal);
              }
            } else {
              sendLine(clientSocket, line);
              if (literal) clientSocket.write(literal);
            }
          }
          return;
        }
      }

      upstreamSocket.write(fullCmd + "\r\n");
      await processOneResponse(reader, tag, (line, lit) => {
        sendLine(clientSocket, line);
        if (lit) clientSocket.write(lit);
      }, timeout);
    };

    const maybeProcessNext = (): void => {
      if (processing || commandQueue.length === 0) return;
      const cmd = commandQueue.shift()!;
      processing = true;
      processCommand(cmd)
        .catch((err) => {
          // eslint-disable-next-line no-console
          console.error("[imap-proxy] filter process error", (err as Error).message);
          sendLine(clientSocket, "* BAD " + (err as Error).message);
        })
        .finally(() => {
          processing = false;
          if (commandQueue.length > 0) setTimeout(() => maybeProcessNext(), 0);
        });
    };

    let reader: UpstreamReader | null = null;

    const startFilterMode = (upstreamReader: UpstreamReader) => {
      if (!upstreamSocket || passThrough) return;
      passThrough = true;
      filterMode = true;
      reader = upstreamReader;
      while (clientBuffer.includes("\r\n")) {
        const idx = clientBuffer.indexOf("\r\n");
        const line = clientBuffer.slice(0, idx);
        clientBuffer = clientBuffer.slice(idx + 2);
        if (line.trim()) commandQueue.push(line);
      }
      maybeProcessNext();
    };

    const authenticateAndConnect = async (
      tag: string,
      username: string,
      password: string
    ): Promise<void> => {
      if (authInProgress || passThrough) {
        return;
      }

      authInProgress = true;
      // eslint-disable-next-line no-console
      console.log(`[imap-proxy] auth attempt user=${JSON.stringify(username)} tag=${tag}`);

      if (!isLocalImapAuthValid(username, password)) {
        sendLine(clientSocket, `${tag} NO [AUTHENTICATIONFAILED] Invalid IMAP proxy credentials`);
        // eslint-disable-next-line no-console
        console.warn("[imap-proxy] local auth failed");
        authInProgress = false;
        return;
      }

      try {
        // Run guard cycle in background so login is not blocked (avoids client timeouts)
        void runImapGuardCycle({ force: true, reason: "imap-client-login" }).then(() => {
          // eslint-disable-next-line no-console
          console.log("[imap-proxy] guard cycle completed (background)");
        });

        const { socket, reader: upstreamReader } = await connectUpstream();
        upstreamSocket = socket;
        await upstreamLogin(socket, upstreamReader);
        // eslint-disable-next-line no-console
        console.log("[imap-proxy] upstream login success, enabling filter mode (rejected UIDs hidden)");

        sendLine(clientSocket, `${tag} OK LOGIN completed`);
        startFilterMode(upstreamReader);
      } catch (error) {
        sendLine(clientSocket, `${tag} NO ${quote((error as Error).message)}`);
        // eslint-disable-next-line no-console
        console.error("[imap-proxy] auth/connect failed", (error as Error).message);
        upstreamSocket?.destroy();
        upstreamSocket = null;
      } finally {
        authInProgress = false;
      }
    };

    const onData = (chunk: Buffer) => {
      if (passThrough && !filterMode) {
        return;
      }

      clientBuffer += chunk.toString("utf-8");

      while (true) {
        const idx = clientBuffer.indexOf("\r\n");
        if (idx === -1) {
          break;
        }

        const line = clientBuffer.slice(0, idx);
        clientBuffer = clientBuffer.slice(idx + 2);

        if (!line.trim()) {
          continue;
        }

        if (filterMode) {
          commandQueue.push(line);
          maybeProcessNext();
          continue;
        }

        if (pendingAuthTag) {
          const plain = decodeAuthPlain(line.trim());
          if (!plain) {
            sendLine(clientSocket, `${pendingAuthTag} NO Invalid AUTHENTICATE PLAIN payload`);
            pendingAuthTag = null;
            continue;
          }

          const tag = pendingAuthTag;
          pendingAuthTag = null;
          void authenticateAndConnect(tag, plain.username, plain.password);
          continue;
        }

        const parsed = parseCommand(line);
        if (!parsed) {
          sendLine(clientSocket, "* BAD Could not parse command");
          continue;
        }

        if (parsed.command === "CAPABILITY") {
          sendLine(clientSocket, `* CAPABILITY ${PROXY_CAPABILITY}`);
          sendLine(clientSocket, `${parsed.tag} OK CAPABILITY completed`);
          continue;
        }

        if (parsed.command === "NOOP") {
          sendLine(clientSocket, `${parsed.tag} OK NOOP completed`);
          continue;
        }

        if (parsed.command === "LOGOUT") {
          sendLine(clientSocket, "* BYE Logging out");
          sendLine(clientSocket, `${parsed.tag} OK LOGOUT completed`);
          closeAll();
          return;
        }

        if (parsed.command === "LOGIN") {
          // eslint-disable-next-line no-console
          console.log("[imap-proxy] command LOGIN received");
          const [username, password] = tokenizeArgs(parsed.args);
          if (!username || !password) {
            sendLine(clientSocket, `${parsed.tag} BAD LOGIN requires username and password`);
            continue;
          }

          void authenticateAndConnect(parsed.tag, username, password);
          continue;
        }

        if (parsed.command === "AUTHENTICATE") {
          // eslint-disable-next-line no-console
          console.log("[imap-proxy] command AUTHENTICATE received");
          const args = tokenizeArgs(parsed.args);
          const method = (args[0] ?? "").toUpperCase();
          if (method !== "PLAIN") {
            sendLine(clientSocket, `${parsed.tag} NO Only AUTHENTICATE PLAIN is supported`);
            continue;
          }

          if (args[1]) {
            const plain = decodeAuthPlain(args[1]);
            if (!plain) {
              sendLine(clientSocket, `${parsed.tag} NO Invalid AUTHENTICATE PLAIN payload`);
              continue;
            }
            void authenticateAndConnect(parsed.tag, plain.username, plain.password);
            continue;
          }

          pendingAuthTag = parsed.tag;
          sendLine(clientSocket, "+ Ready for base64 credentials");
          continue;
        }

        sendLine(clientSocket, `${parsed.tag} NO Authenticate first using LOGIN or AUTHENTICATE PLAIN`);
      }
    };

    clientSocket.on("data", onData);

    clientSocket.on("error", (error) => {
      // eslint-disable-next-line no-console
      console.error("[imap-proxy] client error", error.message);
      upstreamSocket?.destroy();
    });

    clientSocket.on("close", () => {
      // eslint-disable-next-line no-console
      console.log("[imap-proxy] client closed");
      upstreamSocket?.destroy();
    });
  });

  server.listen(config.imapProxyListenPort, () => {
    // eslint-disable-next-line no-console
    console.log(
      `[imap-proxy] listening on ${config.imapProxyListenPort}, upstream=${config.upstreamImapHost}:${config.upstreamImapPort}`
    );
  });

  server.on("error", (error) => {
    // eslint-disable-next-line no-console
    console.error("[imap-proxy] server error", error.message);
  });

  return server;
};
