"use client";

import { useEffect, useMemo, useState } from "react";
import { PageHeader } from "../../../components/page-header";
import { api } from "../../../lib/api";
import type { Rule } from "../../../lib/types";

const emptyRule: Omit<Rule, "id" | "createdAt"> = {
  name: "",
  field: "subject",
  pattern: "",
  isRegex: false,
  caseSensitive: false,
  action: "quarantine",
  enabled: true,
};

export default function RulesPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rules, setRules] = useState<Rule[]>([]);
  const [form, setForm] = useState(emptyRule);

  const loadRules = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await api.getRules();
      setRules(response.rules);
    } catch (loadError) {
      setError((loadError as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRules();
  }, []);

  const createRule = async () => {
    setSaving(true);
    setError(null);
    try {
      // Clean up regex pattern if user accidentally included delimiters
      const cleanedForm = { ...form };
      if (cleanedForm.isRegex && cleanedForm.pattern) {
        // Remove leading/trailing slashes and flags (e.g., /pattern/gi -> pattern)
        const match = cleanedForm.pattern.match(/^\/(.+?)\/([gimsuvy]*)$/);
        if (match) {
          cleanedForm.pattern = match[1];
          // If flags were included, update case sensitivity based on 'i' flag
          if (match[2] && !match[2].includes('i')) {
            cleanedForm.caseSensitive = true;
          }
        }
      }
      await api.createRule(cleanedForm);
      setForm(emptyRule);
      await loadRules();
    } catch (createError) {
      setError((createError as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const removeRule = async (id: number) => {
    setDeletingId(id);
    setError(null);
    try {
      await api.deleteRule(id);
      await loadRules();
    } catch (deleteError) {
      setError((deleteError as Error).message);
    } finally {
      setDeletingId(null);
    }
  };

  const toggleRuleEnabled = async (id: number, currentEnabled: boolean) => {
    setTogglingId(id);
    setError(null);
    try {
      await api.updateRule(id, { enabled: !currentEnabled });
      await loadRules();
    } catch (toggleError) {
      setError((toggleError as Error).message);
    } finally {
      setTogglingId(null);
    }
  };

  const totals = useMemo(() => {
    const enabled = rules.filter((rule) => rule.enabled).length;
    const quarantineActions = rules.filter((rule) => rule.action === "quarantine").length;
    const rejectActions = rules.filter((rule) => rule.action === "reject").length;
    return { enabled, quarantineActions, rejectActions };
  }, [rules]);

  if (loading) {
    return <section className="panel">Loading policy rules...</section>;
  }

  return (
    <>
      <PageHeader
        kicker="Policy"
        title="Rule Management"
        description="Define subject/body/sender patterns with deterministic outcomes across allow, flag, quarantine, and reject actions."
      />

      {error ? <section className="panel border-rose-200 bg-rose-50 text-rose-700">{error}</section> : null}

      <section className="grid gap-4 sm:grid-cols-3">
        <article className="panel">
          <p className="text-xs uppercase tracking-wide text-slate-500">Total Rules</p>
          <p className="mt-1 text-3xl font-semibold text-slate-900">{rules.length}</p>
        </article>
        <article className="panel">
          <p className="text-xs uppercase tracking-wide text-slate-500">Enabled Rules</p>
          <p className="mt-1 text-3xl font-semibold text-slate-900">{totals.enabled}</p>
        </article>
        <article className="panel">
          <p className="text-xs uppercase tracking-wide text-slate-500">High-Impact Rules</p>
          <p className="mt-1 text-3xl font-semibold text-slate-900">{totals.quarantineActions + totals.rejectActions}</p>
        </article>
      </section>

      <section className="panel">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-semibold text-slate-900">Create New Rule</h3>
          <button className="btn-primary" onClick={() => void createRule()} disabled={saving || !form.name || !form.pattern}>
            {saving ? "Saving..." : "Add Rule"}
          </button>
        </div>

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <label>
            <span className="field-label">Rule Name</span>
            <input
              className="input-control"
              value={form.name}
              onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
            />
          </label>
          <label>
            <span className="field-label">Field</span>
            <select
              className="input-control"
              value={form.field}
              onChange={(event) => setForm((prev) => ({ ...prev, field: event.target.value as Rule["field"] }))}
            >
              <option value="from">From</option>
              <option value="to">To</option>
              <option value="subject">Subject</option>
              <option value="body">Body</option>
              <option value="any">Any</option>
            </select>
          </label>
          <label>
            <span className="field-label">Pattern</span>
            <input
              className="input-control"
              value={form.pattern}
              onChange={(event) => setForm((prev) => ({ ...prev, pattern: event.target.value }))}
              placeholder={form.isRegex ? "\\b(fuck|shit|damn)\\b" : "bad word"}
            />
            {form.isRegex && (
              <span className="mt-1 block text-xs text-slate-500">
                Enter pattern only, without / delimiters. Example: \b(word+)\b
              </span>
            )}
          </label>
          <label>
            <span className="field-label">Action</span>
            <select
              className="input-control"
              value={form.action}
              onChange={(event) => setForm((prev) => ({ ...prev, action: event.target.value as Rule["action"] }))}
            >
              <option value="allow">Allow</option>
              <option value="flag">Flag</option>
              <option value="quarantine">Quarantine</option>
              <option value="reject">Reject</option>
            </select>
          </label>
        </div>

        <div className="mt-4 flex flex-wrap gap-5">
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={form.isRegex}
              onChange={(event) => setForm((prev) => ({ ...prev, isRegex: event.target.checked }))}
            />
            Regex Pattern
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={form.caseSensitive}
              onChange={(event) => setForm((prev) => ({ ...prev, caseSensitive: event.target.checked }))}
            />
            Case Sensitive
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={form.enabled}
              onChange={(event) => setForm((prev) => ({ ...prev, enabled: event.target.checked }))}
            />
            Enable Immediately
          </label>
        </div>
      </section>

      <section className="panel bg-blue-50 border-blue-200">
        <h3 className="mb-3 text-sm font-semibold text-blue-900">📘 Pattern Examples</h3>
        <div className="space-y-2 text-sm text-blue-800">
          <div>
            <strong>Simple text (no regex):</strong> <code className="bg-white px-2 py-1 rounded">bad word</code> - matches any occurrence
          </div>
          <div>
            <strong>Multiple words (regex):</strong> <code className="bg-white px-2 py-1 rounded">\b(fuck|shit|damn)\b</code> - matches any of these words
          </div>
          <div>
            <strong>Obfuscated with asterisks:</strong> <code className="bg-white px-2 py-1 rounded">\bf[\s\*]*u[\s\*]*c[\s\*]*k\b</code> - matches "f*u*c*k", "f u c k", etc.
          </div>
          <div>
            <strong>Repeated letters:</strong> <code className="bg-white px-2 py-1 rounded">\bf+u+c+k+\b</code> - matches "fuck", "fuuuck", "fuuuuuck", etc.
          </div>
          <div>
            <strong>⚠️ Important:</strong> Enter patterns WITHOUT <code className="bg-white px-2 py-1 rounded">/</code> delimiters. Just the pattern itself. Check the "Regex Pattern" box below.
          </div>
          <div className="mt-3 pt-3 border-t border-blue-300">
            <strong>💡 Tip:</strong> Default profanity patterns are pre-loaded (disabled). Enable them from the table below or create custom ones!
          </div>
        </div>
      </section>

      <section className="panel">
        <h3 className="mb-4 text-lg font-semibold text-slate-900">Rule Catalog</h3>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="px-3 py-2">ID</th>
                <th className="px-3 py-2">Name</th>
                <th className="px-3 py-2">Field</th>
                <th className="px-3 py-2">Pattern</th>
                <th className="px-3 py-2">Pattern Mode</th>
                <th className="px-3 py-2">Action</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rules.map((rule) => (
                <tr key={rule.id}>
                  <td className="px-3 py-3 text-slate-700">{rule.id}</td>
                  <td className="px-3 py-3 font-medium text-slate-800">{rule.name}</td>
                  <td className="px-3 py-3 text-slate-700">{rule.field}</td>
                  <td className="max-w-sm truncate px-3 py-3 text-slate-600" title={rule.pattern}>
                    {rule.pattern}
                  </td>
                  <td className="px-3 py-3 text-slate-700">
                    <div className="flex flex-col gap-1">
                      <span className={`status-chip ${rule.isRegex ? "bg-indigo-100 text-indigo-700" : "bg-slate-200 text-slate-700"}`}>
                        {rule.isRegex ? "Regex" : "Contains"}
                      </span>
                      <span className={`status-chip ${rule.caseSensitive ? "bg-amber-100 text-amber-700" : "bg-emerald-100 text-emerald-700"}`}>
                        {rule.caseSensitive ? "Case sensitive" : "Case insensitive"}
                      </span>
                    </div>
                  </td>
                  <td className="px-3 py-3 text-slate-700">{rule.action}</td>
                  <td className="px-3 py-3">
                    <button
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                        rule.enabled ? "bg-emerald-600" : "bg-slate-300"
                      } ${togglingId === rule.id ? "opacity-50 cursor-not-allowed" : "cursor-pointer hover:opacity-80"}`}
                      onClick={() => void toggleRuleEnabled(rule.id, rule.enabled)}
                      disabled={togglingId === rule.id}
                      aria-label={rule.enabled ? "Disable rule" : "Enable rule"}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                          rule.enabled ? "translate-x-6" : "translate-x-1"
                        }`}
                      />
                    </button>
                    <span className="ml-2 text-xs text-slate-600">{rule.enabled ? "Enabled" : "Disabled"}</span>
                  </td>
                  <td className="px-3 py-3">
                    <button className="btn-danger" onClick={() => void removeRule(rule.id)} disabled={deletingId === rule.id}>
                      {deletingId === rule.id ? "Deleting..." : "Delete"}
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
