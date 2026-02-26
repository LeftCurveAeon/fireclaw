import type { BlacklistEntry, QuarantineMessage, Rule } from "./types";

const BASE = process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:8787";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `HTTP ${response.status}`);
  }

  return (await response.json()) as T;
}

export const api = {
  getStatus: () =>
    request<{
      ok: boolean;
      services: Record<string, boolean>;
      config: Record<string, unknown>;
    }>("/api/status"),
  getConfig: () =>
    request<{ entries: Array<{ key: string; value: string }> }>("/api/config"),
  putConfig: (entries: Record<string, string>) =>
    request<{ ok: boolean; entries: Array<{ key: string; value: string }> }>(
      "/api/config",
      {
        method: "PUT",
        body: JSON.stringify(entries),
      },
    ),
  getRules: () => request<{ rules: Rule[] }>("/api/rules"),
  createRule: (payload: Omit<Rule, "id" | "createdAt">) =>
    request<{ rule: Rule }>("/api/rules", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateRule: (id: number, payload: Partial<Omit<Rule, "id" | "createdAt">>) =>
    request<{ rule: Rule }>(`/api/rules/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  deleteRule: (id: number) =>
    request<{ ok: boolean }>(`/api/rules/${id}`, {
      method: "DELETE",
    }),
  getBlacklist: () =>
    request<{ blacklist: BlacklistEntry[] }>("/api/blacklist"),
  createBlacklist: (payload: Omit<BlacklistEntry, "id" | "createdAt">) =>
    request<{ entry: BlacklistEntry }>("/api/blacklist", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  deleteBlacklist: (id: number) =>
    request<{ ok: boolean }>(`/api/blacklist/${id}`, {
      method: "DELETE",
    }),
  getQuarantine: () =>
    request<{ messages: QuarantineMessage[] }>("/api/quarantine"),
  releaseQuarantine: (id: number) =>
    request<{ ok: boolean }>(`/api/quarantine/${id}/release`, {
      method: "POST",
    }),
  discardQuarantine: (id: number) =>
    request<{ ok: boolean }>(`/api/quarantine/${id}/discard`, {
      method: "POST",
    }),

  async downloadDatabaseBackup(): Promise<void> {
    const url = `${BASE}/api/database/backup`;
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) {
      const text = await response.text();
      throw new Error(text || `HTTP ${response.status}`);
    }
    const blob = await response.blob();
    const disposition = response.headers.get("Content-Disposition");
    const match = disposition?.match(/filename="?([^";]+)"?/);
    const filename =
      match?.[1] ??
      `fireclaw-backup-${new Date().toISOString().slice(0, 10)}.db`;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
  },

  clearDatabase: () =>
    request<{ ok: boolean }>("/api/database/clear", {
      method: "POST",
    }),

  clearQuarantineOnly: () =>
    request<{ ok: boolean }>("/api/database/clear-quarantine", {
      method: "POST",
    }),
};
