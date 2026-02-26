"use client";

import { useEffect, useMemo, useState } from "react";
import { PageHeader } from "../components/page-header";
import { api } from "../lib/api";
import {
  countEnabledRules,
  countQuarantineBacklog,
  toPercent,
} from "../lib/dashboard";
import { toConfigMap } from "../lib/configuration";
import type { BlacklistEntry, QuarantineMessage, Rule } from "../lib/types";

type MetricState = "healthy" | "attention" | "risk";

const stateStyle: Record<MetricState, string> = {
  healthy: "bg-emerald-100 text-emerald-700",
  attention: "bg-amber-100 text-amber-700",
  risk: "bg-rose-100 text-rose-700",
};

export default function CommandCenterPage() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [services, setServices] = useState<Record<string, boolean>>({});
  const [config, setConfig] = useState<Record<string, string>>({});
  const [rules, setRules] = useState<Rule[]>([]);
  const [blacklist, setBlacklist] = useState<BlacklistEntry[]>([]);
  const [quarantine, setQuarantine] = useState<QuarantineMessage[]>([]);

  const loadData = async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    setError(null);

    try {
      const [statusRes, configRes, rulesRes, blacklistRes, quarantineRes] =
        await Promise.all([
          api.getStatus(),
          api.getConfig(),
          api.getRules(),
          api.getBlacklist(),
          api.getQuarantine(),
        ]);

      setServices(statusRes.services);
      setConfig(toConfigMap(configRes.entries));
      setRules(rulesRes.rules);
      setBlacklist(blacklistRes.blacklist);
      setQuarantine(quarantineRes.messages);
    } catch (loadError) {
      setError((loadError as Error).message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const summary = useMemo(() => {
    const serviceEntries = Object.entries(services);
    const onlineServices = serviceEntries.filter(([, active]) => active).length;
    const serviceCoverage = toPercent(onlineServices, serviceEntries.length);

    const enabledRules = countEnabledRules(rules);
    const backlog = countQuarantineBacklog(quarantine);
    const flagged = quarantine.filter(
      (item) => item.status === "flagged-forwarded",
    ).length;

    return {
      onlineServices,
      totalServices: serviceEntries.length,
      serviceCoverage,
      enabledRules,
      totalRules: rules.length,
      backlog,
      flagged,
      blacklistEntries: blacklist.length,
      quarantineEvents: quarantine.length,
    };
  }, [services, rules, quarantine, blacklist.length]);

  const kpiRows = useMemo(
    () => [
      {
        metric: "Service Uptime Coverage",
        value: `${summary.serviceCoverage}% (${summary.onlineServices}/${summary.totalServices})`,
        benchmark: "100%",
        state:
          summary.serviceCoverage === 100
            ? ("healthy" as const)
            : ("attention" as const),
        note: "All core listeners should remain active to maintain policy enforcement.",
      },
      {
        metric: "Policy Enforcement Depth",
        value: `${summary.enabledRules} enabled rules`,
        benchmark: "3+ enabled rules",
        state:
          summary.enabledRules >= 3
            ? ("healthy" as const)
            : ("attention" as const),
        note: "Increase enabled rules to avoid blind spots in content inspection.",
      },
      {
        metric: "Quarantine Backlog",
        value: `${summary.backlog} pending messages`,
        benchmark: "< 15 pending",
        state:
          summary.backlog < 15
            ? ("healthy" as const)
            : summary.backlog < 40
              ? ("attention" as const)
              : ("risk" as const),
        note: "Sustained backlog growth suggests manual triage bottlenecks.",
      },
      {
        metric: "Incident Signal Rate",
        value: `${summary.flagged} flagged-forwarded`,
        benchmark: "Trend-based",
        state:
          summary.flagged < 10 ? ("healthy" as const) : ("attention" as const),
        note: "Flagged traffic should be reviewed to tune false-positive patterns.",
      },
    ],
    [summary],
  );

  if (loading) {
    return <section className="panel">Loading command center...</section>;
  }

  return (
    <>
      <PageHeader
        kicker="Dashboard"
        title="OC Firewall Overview"
        description="Monitor your email security at a glance - service health, active protection rules, and quarantine status."
        actions={
          <button
            className="btn-secondary"
            onClick={() => void loadData(true)}
            disabled={refreshing}
          >
            {refreshing ? "Refresh" : "↻ Refresh"}
          </button>
        }
      />

      {error ? (
        <section className="panel border-rose-200 bg-rose-50 text-rose-700">
          {error}
        </section>
      ) : null}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <article className="panel">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Active Rules
              </p>
              <p className="mt-2 text-4xl font-bold text-slate-900">
                {summary.enabledRules}
              </p>
              <p className="mt-2 text-sm text-slate-600">
                {summary.totalRules} total rules defined
              </p>
            </div>
            <div className="rounded-full bg-blue-100 p-3">
              <svg
                className="h-8 w-8 text-blue-600"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                />
              </svg>
            </div>
          </div>
        </article>
        <article className="panel">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Quarantine
              </p>
              <p className="mt-2 text-4xl font-bold text-slate-900">
                {summary.backlog}
              </p>
              <p className="mt-2 text-sm text-slate-600">Pending review</p>
            </div>
            <div
              className={`rounded-full p-3 ${summary.backlog < 15 ? "bg-emerald-100" : summary.backlog < 40 ? "bg-amber-100" : "bg-rose-100"}`}
            >
              <svg
                className={`h-8 w-8 ${summary.backlog < 15 ? "text-emerald-600" : summary.backlog < 40 ? "text-amber-600" : "text-rose-600"}`}
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4"
                />
              </svg>
            </div>
          </div>
        </article>
      </section>

      <section className="panel">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-semibold text-slate-900">
            System Summary
          </h3>
          <span className="text-sm text-slate-500">
            Risk and resilience indicators
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="px-3 py-2">Metric</th>
                <th className="px-3 py-2">Current</th>
                <th className="px-3 py-2">Benchmark</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Executive Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {kpiRows.map((row) => (
                <tr key={row.metric}>
                  <td className="px-3 py-3 font-semibold text-slate-800">
                    {row.metric}
                  </td>
                  <td className="px-3 py-3 text-slate-700">{row.value}</td>
                  <td className="px-3 py-3 text-slate-600">{row.benchmark}</td>
                  <td className="px-3 py-3">
                    <span className={`status-chip ${stateStyle[row.state]}`}>
                      {row.state.toUpperCase()}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-slate-600">{row.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        {Object.entries(services).map(([serviceName, enabled]) => (
          <article
            key={serviceName}
            className="panel flex items-center justify-between gap-4"
          >
            <div>
              <p className="text-sm font-semibold text-slate-800">
                {serviceName}
              </p>
              <p className="text-xs text-slate-500">Runtime listener health</p>
            </div>
            <span
              className={`status-chip ${enabled ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"}`}
            >
              {enabled ? "ONLINE" : "OFFLINE"}
            </span>
          </article>
        ))}
      </section>
    </>
  );
}
