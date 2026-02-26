"use client";

import { useEffect, useMemo, useState } from "react";
import { PageHeader } from "../../../components/page-header";
import { api } from "../../../lib/api";
import type { BlacklistEntry } from "../../../lib/types";

const emptyEntry: Omit<BlacklistEntry, "id" | "createdAt"> = {
  value: "",
  type: "email",
  notes: null,
  enabled: true,
};

export default function BlacklistPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState(emptyEntry);
  const [entries, setEntries] = useState<BlacklistEntry[]>([]);

  const loadEntries = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await api.getBlacklist();
      setEntries(response.blacklist);
    } catch (loadError) {
      setError((loadError as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadEntries();
  }, []);

  const createEntry = async () => {
    setSaving(true);
    setError(null);
    try {
      await api.createBlacklist(form);
      setForm(emptyEntry);
      await loadEntries();
    } catch (createError) {
      setError((createError as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const removeEntry = async (id: number) => {
    setDeletingId(id);
    setError(null);
    try {
      await api.deleteBlacklist(id);
      await loadEntries();
    } catch (deleteError) {
      setError((deleteError as Error).message);
    } finally {
      setDeletingId(null);
    }
  };

  const summary = useMemo(
    () => ({
      emailEntries: entries.filter((entry) => entry.type === "email").length,
      domainEntries: entries.filter((entry) => entry.type === "domain").length,
      activeEntries: entries.filter((entry) => entry.enabled).length,
    }),
    [entries]
  );

  if (loading) {
    return <section className="panel">Loading blacklist registry...</section>;
  }

  return (
    <>
      <PageHeader
        kicker="Policy"
        title="Blacklist Registry"
        description="Register known abusive senders and domains to enforce immediate quarantine handling."
      />

      {error ? <section className="panel border-rose-200 bg-rose-50 text-rose-700">{error}</section> : null}

      <section className="grid gap-4 sm:grid-cols-3">
        <article className="panel">
          <p className="text-xs uppercase tracking-wide text-slate-500">Total Entries</p>
          <p className="mt-1 text-3xl font-semibold text-slate-900">{entries.length}</p>
        </article>
        <article className="panel">
          <p className="text-xs uppercase tracking-wide text-slate-500">Email Entries</p>
          <p className="mt-1 text-3xl font-semibold text-slate-900">{summary.emailEntries}</p>
        </article>
        <article className="panel">
          <p className="text-xs uppercase tracking-wide text-slate-500">Domain Entries</p>
          <p className="mt-1 text-3xl font-semibold text-slate-900">{summary.domainEntries}</p>
        </article>
      </section>

      <section className="panel">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-semibold text-slate-900">Create Blacklist Entry</h3>
          <button className="btn-primary" onClick={() => void createEntry()} disabled={saving || !form.value}>
            {saving ? "Saving..." : "Add Entry"}
          </button>
        </div>

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <label>
            <span className="field-label">Value</span>
            <input
              className="input-control"
              placeholder="name@example.com or bad-domain.com"
              value={form.value}
              onChange={(event) => setForm((prev) => ({ ...prev, value: event.target.value }))}
            />
          </label>
          <label>
            <span className="field-label">Type</span>
            <select
              className="input-control"
              value={form.type}
              onChange={(event) => setForm((prev) => ({ ...prev, type: event.target.value as "email" | "domain" }))}
            >
              <option value="email">Email</option>
              <option value="domain">Domain</option>
            </select>
          </label>
          <label className="md:col-span-2 xl:col-span-2">
            <span className="field-label">Notes</span>
            <input
              className="input-control"
              value={form.notes ?? ""}
              onChange={(event) => setForm((prev) => ({ ...prev, notes: event.target.value || null }))}
            />
          </label>
        </div>

        <div className="mt-4">
          <label className="inline-flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={form.enabled}
              onChange={(event) => setForm((prev) => ({ ...prev, enabled: event.target.checked }))}
            />
            <span className="font-medium">Entry enabled</span>
          </label>
          <p className="ml-6 mt-1 text-xs text-slate-500">
            When enabled, this blacklist entry will actively block matching emails. Disable temporarily to pause enforcement without deleting the entry.
          </p>
        </div>
      </section>

      <section className="panel">
        <h3 className="mb-4 text-lg font-semibold text-slate-900">Blacklist Table</h3>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="px-3 py-2">ID</th>
                <th className="px-3 py-2">Value</th>
                <th className="px-3 py-2">Type</th>
                <th className="px-3 py-2">Notes</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {entries.map((entry) => (
                <tr key={entry.id}>
                  <td className="px-3 py-3 text-slate-700">{entry.id}</td>
                  <td className="px-3 py-3 font-medium text-slate-800">{entry.value}</td>
                  <td className="px-3 py-3 text-slate-700">{entry.type}</td>
                  <td className="px-3 py-3 text-slate-600">{entry.notes ?? "-"}</td>
                  <td className="px-3 py-3">
                    <span className={`status-chip ${entry.enabled ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"}`}>
                      {entry.enabled ? "ACTIVE" : "INACTIVE"}
                    </span>
                  </td>
                  <td className="px-3 py-3">
                    <button className="btn-danger" onClick={() => void removeEntry(entry.id)} disabled={deletingId === entry.id}>
                      {deletingId === entry.id ? "Deleting..." : "Delete"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
