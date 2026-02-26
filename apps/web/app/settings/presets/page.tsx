"use client";

import { useEffect, useMemo, useState } from "react";
import { PageHeader } from "../../../components/page-header";
import { api } from "../../../lib/api";
import { presetManagedKeys, presetProfiles, prettifyConfigKey, toConfigMap } from "../../../lib/configuration";

const profileDescriptions: Record<string, { purpose: string; features: string[]; recommended: string }> = {
  "strict-enforcement": {
    purpose: "Maximum security with aggressive filtering and minimal false negatives",
    features: [
      "IMAP proxy and polling fully enabled for complete inbound/outbound coverage",
      "Fast 45-second scan intervals catch threats quickly",
      "All services active for comprehensive protection",
    ],
    recommended: "Enterprise environments where security is paramount and false positives are acceptable",
  },
  "balanced-protection": {
    purpose: "Balanced approach between security and usability",
    features: [
      "IMAP proxy and polling enabled but with moderate settings",
      "Standard 45-second intervals provide good coverage",
      "Suitable for most production use cases",
    ],
    recommended: "General business use where you need security without being overly aggressive",
  },
  "dev-testing": {
    purpose: "Development and testing with minimal interference",
    features: [
      "IMAP proxy and polling disabled for manual control",
      "Longer intervals (300 seconds) to reduce noise during development",
      "Easy to test individual components without automatic interference",
    ],
    recommended: "Development, testing, or troubleshooting when you need manual control",
  },
};

export default function PresetSettingsPage() {
  const [loading, setLoading] = useState(true);
  const [busyPresetId, setBusyPresetId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [config, setConfig] = useState<Record<string, string>>({});
  const [showComparison, setShowComparison] = useState(false);

  const loadConfig = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await api.getConfig();
      setConfig(toConfigMap(response.entries));
    } catch (loadError) {
      setError((loadError as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadConfig();
  }, []);

  const activePresetId = useMemo(() => {
    const matched = presetProfiles.find((preset) =>
      Object.entries(preset.profile).every(([key, value]) => (config[key] ?? "") === value)
    );
    return matched?.id ?? null;
  }, [config]);

  const applyPreset = async (presetId: string) => {
    const preset = presetProfiles.find((item) => item.id === presetId);
    if (!preset) {
      return;
    }

    setBusyPresetId(presetId);
    setError(null);
    setSuccess(null);
    try {
      await api.putConfig(preset.profile);
      await loadConfig();
      setSuccess(`✓ ${preset.name} profile applied successfully! Settings are now active.`);
      // Clear success message after 5 seconds
      setTimeout(() => setSuccess(null), 5000);
    } catch (applyError) {
      setError((applyError as Error).message);
    } finally {
      setBusyPresetId(null);
    }
  };

  if (loading) {
    return <section className="panel">Loading preset profiles...</section>;
  }

  return (
    <>
      <PageHeader
        kicker="Configuration"
        title="Preset Profiles"
        description="Quick-apply security profiles optimized for different use cases. Profiles only change policy settings, never credentials."
      />

      {error ? <section className="panel border-rose-200 bg-rose-50 text-rose-700">{error}</section> : null}
      {success ? <section className="panel border-emerald-200 bg-emerald-50 text-emerald-700">{success}</section> : null}

      {/* Info Panel */}
      <section className="panel bg-blue-50 border-blue-200">
        <h3 className="mb-2 text-sm font-semibold text-blue-900">🛡️ About Preset Profiles</h3>
        <div className="space-y-2 text-sm text-blue-800">
          <p>
            <strong>What they change:</strong> Profiles adjust policy enforcement settings like IMAP proxy state, polling intervals, and service toggles.
          </p>
          <p>
            <strong>What they DON'T change:</strong> Your SMTP/IMAP credentials, server addresses, and authentication settings remain untouched.
          </p>
          <p>
            <strong>Safe to switch:</strong> You can switch between profiles anytime. Changes take effect immediately.
          </p>
        </div>
      </section>

      {/* Profile Cards */}
      <section className="grid gap-4 xl:grid-cols-3">
        {presetProfiles.map((preset) => {
          const isActive = activePresetId === preset.id;
          const isBusy = busyPresetId === preset.id;
          const desc = profileDescriptions[preset.id];
          return (
            <article key={preset.id} className="panel flex h-full flex-col justify-between">
              <div>
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h3 className="text-lg font-semibold text-slate-900">{preset.name}</h3>
                  {isActive ? <span className="status-chip bg-emerald-100 text-emerald-700">ACTIVE</span> : null}
                </div>
                <p className="text-sm text-slate-600">{preset.description}</p>

                {desc && (
                  <div className="mt-4 space-y-3">
                    <div className="rounded-lg bg-slate-50 p-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Purpose</p>
                      <p className="mt-1 text-sm text-slate-700">{desc.purpose}</p>
                    </div>

                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Key Features</p>
                      <ul className="mt-2 space-y-1">
                        {desc.features.map((feature, idx) => (
                          <li key={idx} className="flex items-start gap-2 text-xs text-slate-600">
                            <span className="text-emerald-600">✓</span>
                            <span>{feature}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="rounded-lg bg-amber-50 p-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">Recommended For</p>
                      <p className="mt-1 text-xs text-amber-900">{desc.recommended}</p>
                    </div>
                  </div>
                )}

                <div className="mt-4">
                  <button
                    className="text-xs text-blue-600 hover:text-blue-800"
                    onClick={() => setShowComparison(!showComparison)}
                  >
                    {showComparison ? "Hide" : "Show"} technical settings →
                  </button>
                </div>

                {showComparison && (
                  <div className="mt-3 grid gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                    {Object.entries(preset.profile).map(([key, value]) => (
                      <div key={key} className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-700">{prettifyConfigKey(key)}</span>
                        <span className="rounded-md bg-white px-2 py-0.5 text-slate-600">{value}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <button
                className={`mt-4 w-full ${isActive ? "btn-secondary" : "btn-primary"}`}
                onClick={() => void applyPreset(preset.id)}
                disabled={isBusy || isActive}
              >
                {isBusy ? "Applying..." : isActive ? "Currently Active" : "Apply This Profile"}
              </button>
            </article>
          );
        })}
      </section>

      {/* Comparison Table */}
      {showComparison && (
        <section className="panel">
          <h3 className="mb-4 text-lg font-semibold text-slate-900">Profile Comparison</h3>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-2">Setting</th>
                  {presetProfiles.map((preset) => (
                    <th key={preset.id} className="px-3 py-2">
                      {preset.name}
                      {activePresetId === preset.id && <span className="ml-2 text-emerald-600">✓</span>}
                    </th>
                  ))}
                  <th className="px-3 py-2">Current Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {presetManagedKeys.map((key) => (
                  <tr key={key}>
                    <td className="px-3 py-3 font-medium text-slate-800">{prettifyConfigKey(key)}</td>
                    {presetProfiles.map((preset) => (
                      <td key={preset.id} className="px-3 py-3 text-slate-700">
                        {preset.profile[key] ?? "-"}
                      </td>
                    ))}
                    <td className="px-3 py-3">
                      <span className="rounded bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700">
                        {config[key] ?? "-"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Current Settings */}
      <section className="panel">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 className="text-lg font-semibold text-slate-900">Current Runtime Settings</h3>
          <span className="text-xs uppercase tracking-wide text-slate-500">
            {activePresetId ? `Active: ${presetProfiles.find((p) => p.id === activePresetId)?.name}` : "Custom Configuration"}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="px-3 py-2">Setting</th>
                <th className="px-3 py-2">Current Value</th>
                <th className="px-3 py-2">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {presetManagedKeys.map((key) => (
                <tr key={key}>
                  <td className="px-3 py-3 font-medium text-slate-800">{prettifyConfigKey(key)}</td>
                  <td className="px-3 py-3">
                    <span className="rounded bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700">
                      {config[key] ?? "-"}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-xs text-slate-600">
                    {key === "imapProxyEnabled" && "Enable IMAP proxy for client connections"}
                    {key === "imapPollEnabled" && "Enable automatic IMAP inbox scanning"}
                    {key === "imapPollIntervalSec" && "Seconds between IMAP scans (lower = more frequent)"}
                    {key === "quarantineMailbox" && "IMAP folder name for quarantined messages"}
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
