"use client";

import { useEffect, useMemo, useState } from "react";
import { PageHeader } from "../../../components/page-header";
import { api } from "../../../lib/api";
import { boolConfigKeys, presetManagedKeys, prettifyConfigKey, toConfigMap, userManagedKeys } from "../../../lib/configuration";

interface FieldSpec {
  key: string;
  label: string;
  placeholder: string;
  helper: string;
  password?: boolean;
}

const localClientFields: FieldSpec[] = [
  {
    key: "smtpAuthUser",
    label: "Firewall SMTP Username",
    placeholder: "firewall-user",
    helper:
      "ELI5: this is the username your email app uses to log into OC Firewall. It is not your Gmail login.",
  },
  {
    key: "smtpAuthPass",
    label: "Firewall SMTP Password",
    placeholder: "strong-local-password",
    helper:
      "ELI5: this is the password your email app uses to send through OC Firewall. If left empty, SMTP auth is optional.",
    password: true,
  },
  {
    key: "imapAuthUser",
    label: "Firewall IMAP Username",
    placeholder: "firewall-imap-user",
    helper:
      "ELI5: this is the username your email app uses to read mail through OC Firewall IMAP proxy. It is not your Gmail login.",
  },
  {
    key: "imapAuthPass",
    label: "Firewall IMAP Password",
    placeholder: "strong-local-imap-password",
    helper:
      "ELI5: this is the IMAP password your client uses when connecting to OC Firewall. Keep it different from upstream credentials.",
    password: true,
  },
  {
    key: "frontendOrigin",
    label: "Dashboard URL (Frontend Origin)",
    placeholder: "http://localhost:3000",
    helper: "ELI5: this tells the backend which dashboard URL is allowed to call the API.",
  },
];

const upstreamSmtpFields: FieldSpec[] = [
  {
    key: "upstreamSmtpUser",
    label: "Upstream SMTP Username",
    placeholder: "your-account@gmail.com",
    helper:
      "ELI5: this is your real mailbox login used by OC Firewall when it sends mail to the real provider (Gmail or similar).",
  },
  {
    key: "upstreamSmtpPass",
    label: "Upstream SMTP Password / App Password",
    placeholder: "gmail-app-password",
    helper:
      "ELI5: this is your real mailbox SMTP password (often an app password). OC Firewall uses it to deliver outgoing mail upstream.",
    password: true,
  },
];

const upstreamImapFields: FieldSpec[] = [
  {
    key: "upstreamImapUser",
    label: "Upstream IMAP Username",
    placeholder: "your-account@gmail.com",
    helper:
      "ELI5: this is your real mailbox login used by OC Firewall to read/sync incoming mail from the upstream IMAP server.",
  },
  {
    key: "upstreamImapPass",
    label: "Upstream IMAP Password / App Password",
    placeholder: "gmail-app-password",
    helper:
      "ELI5: this is your real mailbox IMAP password. OC Firewall needs it to fetch and scan inbound messages.",
    password: true,
  },
];

function SettingField({
  field,
  value,
  onChange,
}: {
  field: FieldSpec;
  value: string;
  onChange: (next: string) => void;
}) {
  return (
    <label className="rounded-xl border border-slate-200 bg-white p-3">
      <span className="field-label">{field.label}</span>
      <input
        className="input-control"
        type={field.password ? "password" : "text"}
        placeholder={field.placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoComplete="off"
      />
      <p className="mt-2 text-xs leading-5 text-slate-500">{field.helper}</p>
    </label>
  );
}

function ReadOnlySetting({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <p className="field-label">{label}</p>
      <p className="text-sm font-semibold text-slate-800">{value || "-"}</p>
    </div>
  );
}

export default function CustomSettingsPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const [config, setConfig] = useState<Record<string, string>>({});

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

  const additionalCustomKeys = useMemo(() => {
    const excluded = new Set([...presetManagedKeys, ...userManagedKeys]);
    return Object.keys(config)
      .filter((key) => !excluded.has(key as never))
      .sort();
  }, [config]);

  const saveSection = async (keys: string[], successMessage: string) => {
    setSaving(true);
    setError(null);
    setSavedMessage(null);
    try {
      const payload: Record<string, string> = {};
      for (const key of keys) {
        payload[key] = config[key] ?? "";
      }
      await api.putConfig(payload);
      setSavedMessage(successMessage);
    } catch (saveError) {
      setError((saveError as Error).message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <section className="panel">Loading user settings...</section>;
  }

  const smtpAuthConfigured = !!(config.smtpAuthUser && config.smtpAuthPass);
  const imapAuthConfigured = !!(config.imapAuthUser && config.imapAuthPass);

  return (
    <>
      <PageHeader
        kicker="Configuration"
        title="Custom Settings"
        description="Separate local client credentials from upstream mailbox credentials so setup is clear and safe."
      />

      {error ? <section className="panel border-rose-200 bg-rose-50 text-rose-700">{error}</section> : null}
      {savedMessage ? <section className="panel border-emerald-200 bg-emerald-50 text-emerald-700">{savedMessage}</section> : null}

      <section className="panel">
        <h3 className="text-lg font-semibold text-slate-900">How Data Flows (ELI5)</h3>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <article className="rounded-xl border border-brand-200 bg-brand-50 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">Step 1</p>
            <p className="mt-1 font-semibold text-slate-900">Your Client -&gt; OC Firewall</p>
            <p className="mt-2 text-sm text-slate-600">
              Your app (Himalaya, Thunderbird, etc.) connects to the local OC Firewall SMTP/IMAP endpoints.
            </p>
          </article>
          <article className="rounded-xl border border-accent-200 bg-accent-50 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-accent-700">Step 2</p>
            <p className="mt-1 font-semibold text-slate-900">OC Firewall Checks Rules</p>
            <p className="mt-2 text-sm text-slate-600">
              Messages are evaluated for blacklist/keywords and either allowed, flagged, quarantined, or rejected.
            </p>
          </article>
          <article className="rounded-xl border border-slate-300 bg-slate-50 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Step 3</p>
            <p className="mt-1 font-semibold text-slate-900">OC Firewall -&gt; Real Mail Provider</p>
            <p className="mt-2 text-sm text-slate-600">
              OC Firewall uses upstream SMTP/IMAP credentials to talk to Gmail (or another provider).
            </p>
          </article>
        </div>
      </section>

      <section className="panel">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">Client to Firewall Credentials (Local Connection)</h3>
            <p className="mt-1 text-sm text-slate-500">
              Use these values in your client when sending mail to OC Firewall's local SMTP endpoint.
            </p>
          </div>
          <button
            className="btn-primary"
            disabled={saving}
            onClick={() =>
              void saveSection(
                localClientFields.map((field) => field.key),
                "Local client connection settings saved."
              )
            }
          >
            {saving ? "Saving..." : "Save Local Connection"}
          </button>
        </div>

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {localClientFields.map((field) => (
            <SettingField
              key={field.key}
              field={field}
              value={config[field.key] ?? ""}
              onChange={(next) => setConfig((prev) => ({ ...prev, [field.key]: next }))}
            />
          ))}
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <ReadOnlySetting label="Local SMTP Host (Client uses this)" value="localhost" />
          <ReadOnlySetting label="Local SMTP Port (Client uses this)" value={config.smtpListenPort ?? "2525"} />
          <ReadOnlySetting label="Local IMAP Host (Client uses this)" value="localhost" />
          <ReadOnlySetting label="Local IMAP Port (Client uses this)" value={config.imapProxyListenPort ?? "1143"} />
          <ReadOnlySetting
            label="SMTP Auth Mode"
            value={smtpAuthConfigured ? "Username/password required" : "Auth optional (username/password empty)"}
          />
          <ReadOnlySetting
            label="IMAP Auth Mode"
            value={imapAuthConfigured ? "Username/password required" : "Auth optional (username/password empty)"}
          />
        </div>
      </section>

      <section className="panel">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">Firewall to Upstream SMTP (Sending)</h3>
            <p className="mt-1 text-sm text-slate-500">
              These credentials are used by OC Firewall to deliver outbound messages to your real provider.
            </p>
          </div>
          <button
            className="btn-primary"
            disabled={saving}
            onClick={() =>
              void saveSection(
                upstreamSmtpFields.map((field) => field.key),
                "Upstream SMTP credentials saved."
              )
            }
          >
            {saving ? "Saving..." : "Save Upstream SMTP"}
          </button>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {upstreamSmtpFields.map((field) => (
            <SettingField
              key={field.key}
              field={field}
              value={config[field.key] ?? ""}
              onChange={(next) => setConfig((prev) => ({ ...prev, [field.key]: next }))}
            />
          ))}
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <ReadOnlySetting label="Upstream SMTP Host" value={config.upstreamSmtpHost ?? "smtp.gmail.com"} />
          <ReadOnlySetting label="Upstream SMTP Port" value={config.upstreamSmtpPort ?? "587"} />
          <ReadOnlySetting
            label="Upstream SMTP Security"
            value={(config.upstreamSmtpSecure ?? "false") === "true" ? "TLS/SSL enabled" : "STARTTLS / plain mode"}
          />
        </div>
      </section>

      <section className="panel">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">Firewall to Upstream IMAP (Receiving)</h3>
            <p className="mt-1 text-sm text-slate-500">
              These credentials are used by OC Firewall to read and scan incoming messages from your real mailbox.
            </p>
          </div>
          <button
            className="btn-primary"
            disabled={saving}
            onClick={() =>
              void saveSection(
                [
                  ...upstreamImapFields.map((field) => field.key),
                  "upstreamImapTlsRejectUnauthorized",
                  "upstreamImapRejectMailbox",
                ],
                "Upstream IMAP credentials saved."
              )
            }
          >
            {saving ? "Saving..." : "Save Upstream IMAP"}
          </button>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {upstreamImapFields.map((field) => (
            <SettingField
              key={field.key}
              field={field}
              value={config[field.key] ?? ""}
              onChange={(next) => setConfig((prev) => ({ ...prev, [field.key]: next }))}
            />
          ))}
          <label className="rounded-xl border border-slate-200 bg-white p-3">
            <span className="field-label">Validate Upstream IMAP TLS Certificate</span>
            <select
              className="input-control"
              value={config.upstreamImapTlsRejectUnauthorized ?? "true"}
              onChange={(event) =>
                setConfig((prev) => ({
                  ...prev,
                  upstreamImapTlsRejectUnauthorized: event.target.value,
                }))
              }
            >
              <option value="true">true (recommended)</option>
              <option value="false">false (temporary workaround)</option>
            </select>
            <p className="mt-2 text-xs leading-5 text-slate-500">
              ELI5: keep this on <strong>true</strong> to verify the server certificate. Set to{" "}
              <strong>false</strong> only if your machine/network injects a custom CA and you trust that environment.
            </p>
          </label>
          <label className="rounded-xl border border-slate-200 bg-white p-3">
            <span className="field-label">Reject Destination Mailbox (Upstream IMAP)</span>
            <input
              className="input-control"
              value={config.upstreamImapRejectMailbox ?? "[Gmail]/Trash"}
              onChange={(event) =>
                setConfig((prev) => ({
                  ...prev,
                  upstreamImapRejectMailbox: event.target.value,
                }))
              }
            />
            <p className="mt-2 text-xs leading-5 text-slate-500">
              ELI5: when rule action is <strong>reject</strong>, OC Firewall moves the email here so clients do not see it in inbox lists. Gmail usually uses <strong>[Gmail]/Trash</strong>.
            </p>
          </label>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <ReadOnlySetting label="Upstream IMAP Host" value={config.upstreamImapHost ?? "imap.gmail.com"} />
          <ReadOnlySetting label="Upstream IMAP Port" value={config.upstreamImapPort ?? "993"} />
          <ReadOnlySetting
            label="Upstream IMAP Security"
            value={(config.upstreamImapSecure ?? "true") === "true" ? "TLS/SSL enabled" : "Plain mode"}
          />
          <ReadOnlySetting
            label="Reject Destination Mailbox"
            value={config.upstreamImapRejectMailbox ?? "[Gmail]/Trash"}
          />
        </div>
      </section>

      <section className="panel">
        <h3 className="text-lg font-semibold text-slate-900">Client Setup Summary (Himalaya and compatible clients)</h3>
        <p className="mt-1 text-sm text-slate-500">
          Use this table as a copy guide to avoid mixing local firewall credentials with upstream provider credentials.
        </p>

        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="px-3 py-2">Where You Configure</th>
                <th className="px-3 py-2">Purpose</th>
                <th className="px-3 py-2">Host</th>
                <th className="px-3 py-2">Port</th>
                <th className="px-3 py-2">Username</th>
                <th className="px-3 py-2">Password</th>
                <th className="px-3 py-2">Security/Auth</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td className="px-3 py-3 font-semibold text-slate-800">Your mail client (SMTP)</td>
                <td className="px-3 py-3 text-slate-600">Send mail into OC Firewall</td>
                <td className="px-3 py-3 text-slate-700">localhost</td>
                <td className="px-3 py-3 text-slate-700">{config.smtpListenPort ?? "2525"}</td>
                <td className="px-3 py-3 text-slate-700">{config.smtpAuthUser || "(optional)"}</td>
                <td className="px-3 py-3 text-slate-700">{config.smtpAuthPass ? "••••••••" : "(optional)"}</td>
                <td className="px-3 py-3 text-slate-700">{smtpAuthConfigured ? "Auth enabled" : "Auth optional"}</td>
              </tr>
              <tr>
                <td className="px-3 py-3 font-semibold text-slate-800">Your mail client (IMAP)</td>
                <td className="px-3 py-3 text-slate-600">Read mailbox through OC Firewall tunnel</td>
                <td className="px-3 py-3 text-slate-700">localhost</td>
                <td className="px-3 py-3 text-slate-700">{config.imapProxyListenPort ?? "1143"}</td>
                <td className="px-3 py-3 text-slate-700">{config.imapAuthUser || "(optional)"}</td>
                <td className="px-3 py-3 text-slate-700">{config.imapAuthPass ? "••••••••" : "(optional)"}</td>
                <td className="px-3 py-3 text-slate-700">{imapAuthConfigured ? "Auth enabled" : "Auth optional"}</td>
              </tr>
              <tr>
                <td className="px-3 py-3 font-semibold text-slate-800">OC Firewall internal (SMTP upstream)</td>
                <td className="px-3 py-3 text-slate-600">Forward outbound mail to real provider</td>
                <td className="px-3 py-3 text-slate-700">{config.upstreamSmtpHost ?? "smtp.gmail.com"}</td>
                <td className="px-3 py-3 text-slate-700">{config.upstreamSmtpPort ?? "587"}</td>
                <td className="px-3 py-3 text-slate-700">{config.upstreamSmtpUser || "your-real-mailbox-user"}</td>
                <td className="px-3 py-3 text-slate-700">{config.upstreamSmtpPass ? "••••••••" : "your-real-mailbox-pass"}</td>
                <td className="px-3 py-3 text-slate-700">
                  {(config.upstreamSmtpSecure ?? "false") === "true" ? "TLS/SSL" : "STARTTLS/plain"}
                </td>
              </tr>
              <tr>
                <td className="px-3 py-3 font-semibold text-slate-800">OC Firewall internal (IMAP upstream)</td>
                <td className="px-3 py-3 text-slate-600">Fetch/scan inbound mail from real provider</td>
                <td className="px-3 py-3 text-slate-700">{config.upstreamImapHost ?? "imap.gmail.com"}</td>
                <td className="px-3 py-3 text-slate-700">{config.upstreamImapPort ?? "993"}</td>
                <td className="px-3 py-3 text-slate-700">{config.upstreamImapUser || "your-real-mailbox-user"}</td>
                <td className="px-3 py-3 text-slate-700">{config.upstreamImapPass ? "••••••••" : "your-real-mailbox-pass"}</td>
                <td className="px-3 py-3 text-slate-700">
                  {(config.upstreamImapSecure ?? "true") === "true" ? "TLS/SSL" : "Plain"}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {additionalCustomKeys.length ? (
        <section className="panel">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-semibold text-slate-900">Advanced Custom Keys</h3>
              <p className="mt-1 text-sm text-slate-500">
                Extra settings not mapped in the guided UI. Use carefully.
              </p>
            </div>
            <button className="btn-secondary" disabled={saving} onClick={() => void saveSection(additionalCustomKeys, "Advanced settings saved.")}>
              Save Advanced
            </button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {additionalCustomKeys.map((key) => (
              <label key={key} className="rounded-xl border border-slate-200 bg-white p-3">
                <span className="field-label">{prettifyConfigKey(key)}</span>
                {boolConfigKeys.has(key) ? (
                  <select
                    className="input-control"
                    value={config[key] ?? "false"}
                    onChange={(event) => setConfig((prev) => ({ ...prev, [key]: event.target.value }))}
                  >
                    <option value="true">true</option>
                    <option value="false">false</option>
                  </select>
                ) : (
                  <input
                    className="input-control"
                    value={config[key] ?? ""}
                    onChange={(event) => setConfig((prev) => ({ ...prev, [key]: event.target.value }))}
                  />
                )}
                <p className="mt-2 text-xs text-slate-500">
                  ELI5: this is an advanced key. Change it only if you know exactly which behavior you want to modify.
                </p>
              </label>
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}
