"use client";

import { useState } from "react";
import { PageHeader } from "../../../components/page-header";
import { api } from "../../../lib/api";

const CONFIRM_TEXT = "DELETE";

export default function DatabaseSettingsPage() {
  const [backupLoading, setBackupLoading] = useState(false);
  const [clearLoading, setClearLoading] = useState(false);
  const [quarantineLoading, setQuarantineLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [quarantineModalOpen, setQuarantineModalOpen] = useState(false);
  const [confirmInput, setConfirmInput] = useState("");

  const handleDownloadBackup = async () => {
    setBackupLoading(true);
    setError(null);
    setSuccessMessage(null);
    try {
      await api.downloadDatabaseBackup();
      setSuccessMessage("Backup downloaded.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBackupLoading(false);
    }
  };

  const handleClearClick = () => {
    setModalOpen(true);
    setConfirmInput("");
    setError(null);
  };

  const handleClearConfirm = async () => {
    if (confirmInput !== CONFIRM_TEXT) return;
    setClearLoading(true);
    setError(null);
    setSuccessMessage(null);
    try {
      await api.clearDatabase();
      setSuccessMessage("Database cleared. Configuration was preserved.");
      setModalOpen(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setClearLoading(false);
    }
  };

  const handleClearQuarantineClick = () => {
    setQuarantineModalOpen(true);
    setError(null);
  };

  const handleClearQuarantineConfirm = async () => {
    setQuarantineLoading(true);
    setError(null);
    setSuccessMessage(null);
    try {
      await api.clearQuarantineOnly();
      setSuccessMessage("Quarantine list cleared. It will be recomputed with current rules on next sync.");
      setQuarantineModalOpen(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setQuarantineLoading(false);
    }
  };

  const canConfirm = confirmInput === CONFIRM_TEXT && !clearLoading;

  return (
    <>
      <PageHeader
        kicker="Configuration"
        title="Database"
        description="Download a backup, clear quarantine only, or clear all data (config is preserved)."
      />

      {error ? (
        <section className="panel border-rose-200 bg-rose-50 text-rose-700">{error}</section>
      ) : null}
      {successMessage ? (
        <section className="panel border-emerald-200 bg-emerald-50 text-emerald-700">{successMessage}</section>
      ) : null}

      <section className="panel">
        <h3 className="text-lg font-semibold text-slate-900">Backup</h3>
        <p className="mt-2 text-sm text-slate-600">
          Download a full copy of the SQLite database (rules, blacklist, quarantine, config, sync state) for backup or
          restore elsewhere.
        </p>
        <div className="mt-4">
          <button
            type="button"
            onClick={handleDownloadBackup}
            disabled={backupLoading}
            className="rounded-xl bg-brand-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-brand-700 disabled:opacity-50"
          >
            {backupLoading ? "Preparing…" : "Download backup"}
          </button>
        </div>
      </section>

      <section className="panel border-slate-200 bg-slate-50/50">
        <h3 className="text-lg font-semibold text-slate-900">Clear quarantine only</h3>
        <p className="mt-2 text-sm text-slate-600">
          Delete the quarantine list and sync state so they can be recomputed with current rules (e.g. after changing
          rules). Rules, blacklist, and configuration are left unchanged.
        </p>
        <div className="mt-4">
          <button
            type="button"
            onClick={handleClearQuarantineClick}
            disabled={quarantineLoading}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
          >
            {quarantineLoading ? "Clearing…" : "Clear quarantine list"}
          </button>
        </div>
      </section>

      <section className="panel border-amber-200 bg-amber-50/50">
        <h3 className="text-lg font-semibold text-slate-900">Clear database</h3>
        <p className="mt-2 text-sm text-slate-600">
          Permanently delete all rules, blacklist entries, quarantine messages, and sync state. Configuration is
          preserved. This cannot be undone.
        </p>
        <div className="mt-4">
          <button
            type="button"
            onClick={handleClearClick}
            className="rounded-xl border border-rose-300 bg-rose-100 px-4 py-2 text-sm font-medium text-rose-800 transition hover:bg-rose-200"
          >
            Clear database
          </button>
        </div>
      </section>

      {modalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-db-title"
        >
          <div className="panel max-w-md" onClick={(e) => e.stopPropagation()}>
            <h3 id="clear-db-title" className="text-lg font-semibold text-slate-900">
              Confirm clear database
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              This will delete all rules, blacklist, quarantine, and sync state. Configuration is preserved. This
              cannot be undone.
            </p>
            <p className="mt-3 text-sm font-medium text-slate-700">
              Type <code className="rounded bg-slate-200 px-1 font-mono">{CONFIRM_TEXT}</code> to confirm:
            </p>
            <input
              type="text"
              value={confirmInput}
              onChange={(e) => setConfirmInput(e.target.value)}
              placeholder={CONFIRM_TEXT}
              className="input-control mt-2"
              autoComplete="off"
              aria-label="Type DELETE to confirm"
            />
            <div className="mt-6 flex gap-3">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                disabled={clearLoading}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleClearConfirm}
                disabled={!canConfirm}
                className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-rose-700 disabled:opacity-50"
              >
                {clearLoading ? "Clearing…" : "Clear database"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {quarantineModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-quarantine-title"
        >
          <div className="panel max-w-md" onClick={(e) => e.stopPropagation()}>
            <h3 id="clear-quarantine-title" className="text-lg font-semibold text-slate-900">
              Clear quarantine list
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              The quarantine list and sync state will be cleared so they can be recomputed with your current rules on
              the next sync. Rules, blacklist, and configuration are not changed.
            </p>
            <div className="mt-6 flex gap-3">
              <button
                type="button"
                onClick={() => setQuarantineModalOpen(false)}
                disabled={quarantineLoading}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleClearQuarantineConfirm}
                disabled={quarantineLoading}
                className="rounded-xl bg-brand-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-brand-700 disabled:opacity-50"
              >
                {quarantineLoading ? "Clearing…" : "Clear quarantine"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
