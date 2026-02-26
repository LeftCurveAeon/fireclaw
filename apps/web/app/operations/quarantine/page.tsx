"use client";

import { useEffect, useMemo, useState } from "react";
import { PageHeader } from "../../../components/page-header";
import { api } from "../../../lib/api";
import type { QuarantineMessage } from "../../../lib/types";

const statusStyle: Record<QuarantineMessage["status"], string> = {
  quarantined: "bg-amber-100 text-amber-800",
  released: "bg-emerald-100 text-emerald-700",
  discarded: "bg-rose-100 text-rose-700",
  "flagged-forwarded": "bg-blue-100 text-blue-700",
};

const DirectionIcon = ({ direction }: { direction: "inbound" | "outbound" }) => {
  if (direction === "inbound") {
    return (
      <svg className="h-5 w-5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16l-4-4m0 0l4-4m-4 4h18" />
      </svg>
    );
  }
  return (
    <svg className="h-5 w-5 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8l4 4m0 0l-4 4m4-4H3" />
    </svg>
  );
};

export default function QuarantinePage() {
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<QuarantineMessage[]>([]);
  const [selectedMessage, setSelectedMessage] = useState<QuarantineMessage | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [activeTab, setActiveTab] = useState<"details" | "raw">("details");

  // Filters
  const [filterDirection, setFilterDirection] = useState<"all" | "inbound" | "outbound">("all");
  const [filterStatus, setFilterStatus] = useState<"all" | QuarantineMessage["status"]>("all");
  const [filterAddress, setFilterAddress] = useState("");

  const loadMessages = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await api.getQuarantine();
      setMessages(response.messages);
    } catch (loadError) {
      setError((loadError as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadMessages();
  }, []);

  const actOnMessage = async (id: number, action: "release" | "discard") => {
    setProcessingId(id);
    setError(null);
    try {
      if (action === "release") {
        await api.releaseQuarantine(id);
      } else {
        await api.discardQuarantine(id);
      }
      setShowModal(false);
      setSelectedMessage(null);
      await loadMessages();
    } catch (actionError) {
      setError((actionError as Error).message);
    } finally {
      setProcessingId(null);
    }
  };

  // Get unique addresses for filter dropdown
  const uniqueAddresses = useMemo(() => {
    const addresses = new Set<string>();
    messages.forEach((msg) => {
      addresses.add(msg.fromAddr);
      msg.toAddr.split(",").forEach((addr) => addresses.add(addr.trim()));
    });
    return Array.from(addresses).sort();
  }, [messages]);

  // Filter messages
  const filteredMessages = useMemo(() => {
    return messages.filter((msg) => {
      if (filterDirection !== "all" && msg.direction !== filterDirection) return false;
      if (filterStatus !== "all" && msg.status !== filterStatus) return false;
      if (filterAddress) {
        const addressLower = filterAddress.toLowerCase();
        const matchesFrom = msg.fromAddr.toLowerCase().includes(addressLower);
        const matchesTo = msg.toAddr.toLowerCase().includes(addressLower);
        if (!matchesFrom && !matchesTo) return false;
      }
      return true;
    });
  }, [messages, filterDirection, filterStatus, filterAddress]);

  const summary = useMemo(
    () => ({
      total: messages.length,
      pending: messages.filter((message) => message.status === "quarantined").length,
      released: messages.filter((message) => message.status === "released").length,
      discarded: messages.filter((message) => message.status === "discarded").length,
    }),
    [messages]
  );

  if (loading) {
    return <section className="panel">Loading quarantine queue...</section>;
  }

  return (
    <>
      <PageHeader
        kicker="Operations"
        title="Quarantine Desk"
        description="Review and manage quarantined messages. Click any message for full details."
      />

      {error ? <section className="panel border-rose-200 bg-rose-50 text-rose-700">{error}</section> : null}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <article className="panel">
          <p className="text-xs uppercase tracking-wide text-slate-500">Total Events</p>
          <p className="mt-1 text-3xl font-semibold text-slate-900">{summary.total}</p>
        </article>
        <article className="panel">
          <p className="text-xs uppercase tracking-wide text-slate-500">Pending Review</p>
          <p className="mt-1 text-3xl font-semibold text-slate-900">{summary.pending}</p>
        </article>
        <article className="panel">
          <p className="text-xs uppercase tracking-wide text-slate-500">Released</p>
          <p className="mt-1 text-3xl font-semibold text-slate-900">{summary.released}</p>
        </article>
        <article className="panel">
          <p className="text-xs uppercase tracking-wide text-slate-500">Discarded</p>
          <p className="mt-1 text-3xl font-semibold text-slate-900">{summary.discarded}</p>
        </article>
      </section>

      {/* Filters */}
      <section className="panel">
        <h3 className="mb-4 text-sm font-semibold text-slate-900">🔍 Filters</h3>
        <div className="grid gap-4 md:grid-cols-3">
          <label>
            <span className="field-label">Direction</span>
            <select
              className="input-control"
              value={filterDirection}
              onChange={(e) => setFilterDirection(e.target.value as typeof filterDirection)}
            >
              <option value="all">All Directions</option>
              <option value="inbound">Inbound Only</option>
              <option value="outbound">Outbound Only</option>
            </select>
          </label>
          <label>
            <span className="field-label">Status</span>
            <select
              className="input-control"
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as typeof filterStatus)}
            >
              <option value="all">All Statuses</option>
              <option value="quarantined">Quarantined</option>
              <option value="released">Released</option>
              <option value="discarded">Discarded</option>
              <option value="flagged-forwarded">Flagged-Forwarded</option>
            </select>
          </label>
          <label>
            <span className="field-label">Email Address</span>
            <input
              type="text"
              className="input-control"
              placeholder="Filter by sender or recipient..."
              value={filterAddress}
              onChange={(e) => setFilterAddress(e.target.value)}
              list="addresses"
            />
            <datalist id="addresses">
              {uniqueAddresses.map((addr) => (
                <option key={addr} value={addr} />
              ))}
            </datalist>
          </label>
        </div>
        {(filterDirection !== "all" || filterStatus !== "all" || filterAddress) && (
          <div className="mt-3 flex items-center gap-2">
            <span className="text-sm text-slate-600">
              Showing {filteredMessages.length} of {messages.length} messages
            </span>
            <button
              className="text-sm text-blue-600 hover:text-blue-800"
              onClick={() => {
                setFilterDirection("all");
                setFilterStatus("all");
                setFilterAddress("");
              }}
            >
              Clear filters
            </button>
          </div>
        )}
      </section>

      {/* Message Table */}
      <section className="panel">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-semibold text-slate-900">Message Queue</h3>
          <button className="btn-secondary" onClick={() => void loadMessages()}>
            Refresh Queue
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="px-3 py-2">Direction</th>
                <th className="px-3 py-2">From</th>
                <th className="px-3 py-2">To</th>
                <th className="px-3 py-2">Subject</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredMessages.map((message) => (
                <tr
                  key={message.id}
                  className="cursor-pointer transition-colors hover:bg-slate-50"
                  onClick={() => {
                    setSelectedMessage(message);
                    setShowModal(true);
                    setActiveTab("details");
                  }}
                >
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-2">
                      <DirectionIcon direction={message.direction} />
                      <span className="text-xs text-slate-600">{message.direction}</span>
                    </div>
                  </td>
                  <td className="max-w-[200px] truncate px-3 py-3 text-slate-700" title={message.fromAddr}>
                    {message.fromAddr}
                  </td>
                  <td className="max-w-[200px] truncate px-3 py-3 text-slate-700" title={message.toAddr}>
                    {message.toAddr}
                  </td>
                  <td className="max-w-[250px] truncate px-3 py-3 text-slate-700" title={message.subject}>
                    {message.subject || "(no subject)"}
                  </td>
                  <td className="px-3 py-3">
                    <span className={`status-chip ${statusStyle[message.status]}`}>{message.status}</span>
                  </td>
                  <td className="px-3 py-3 text-slate-600">{new Date(message.createdAt).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Modal */}
      {showModal && selectedMessage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 p-4">
          <div className="max-h-[90vh] w-full max-w-4xl overflow-hidden rounded-lg bg-white shadow-xl">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-6 py-4">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">Message Details</h3>
                <p className="text-sm text-slate-600">ID: {selectedMessage.id}</p>
              </div>
              <button
                className="text-slate-400 hover:text-slate-600"
                onClick={() => {
                  setShowModal(false);
                  setSelectedMessage(null);
                }}
              >
                <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Tabs */}
            <div className="flex border-b border-slate-200">
              <button
                className={`px-6 py-3 text-sm font-medium ${
                  activeTab === "details"
                    ? "border-b-2 border-blue-600 text-blue-600"
                    : "text-slate-600 hover:text-slate-900"
                }`}
                onClick={() => setActiveTab("details")}
              >
                Details
              </button>
              <button
                className={`px-6 py-3 text-sm font-medium ${
                  activeTab === "raw"
                    ? "border-b-2 border-blue-600 text-blue-600"
                    : "text-slate-600 hover:text-slate-900"
                }`}
                onClick={() => setActiveTab("raw")}
              >
                Raw Message
              </button>
            </div>

            {/* Modal Content */}
            <div className="max-h-[60vh] overflow-y-auto p-6">
              {activeTab === "details" && (
                <div className="space-y-4">
                  <div className="grid gap-4 md:grid-cols-2">
                    <div>
                      <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">Direction</label>
                      <div className="mt-1 flex items-center gap-2">
                        <DirectionIcon direction={selectedMessage.direction} />
                        <span className="text-sm text-slate-900">{selectedMessage.direction}</span>
                      </div>
                    </div>
                    <div>
                      <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">Status</label>
                      <div className="mt-1">
                        <span className={`status-chip ${statusStyle[selectedMessage.status]}`}>
                          {selectedMessage.status}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">From</label>
                    <p className="mt-1 text-sm text-slate-900">{selectedMessage.fromAddr}</p>
                  </div>

                  <div>
                    <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">To</label>
                    <p className="mt-1 text-sm text-slate-900">{selectedMessage.toAddr}</p>
                  </div>

                  <div>
                    <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">Subject</label>
                    <p className="mt-1 text-sm text-slate-900">{selectedMessage.subject || "(no subject)"}</p>
                  </div>

                  <div>
                    <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Quarantine Reason
                    </label>
                    <p className="mt-1 rounded-md bg-amber-50 p-3 text-sm text-amber-900">{selectedMessage.reason}</p>
                  </div>

                  <div>
                    <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">Matched Rules</label>
                    <div className="mt-1">
                      {(() => {
                        try {
                          const matches = JSON.parse(selectedMessage.matchedRules);
                          if (matches.length === 0) {
                            return <p className="text-sm text-slate-600">No rules matched</p>;
                          }
                          return (
                            <ul className="space-y-1">
                              {matches.map((match: { label: string; action: string }, idx: number) => (
                                <li key={idx} className="rounded bg-slate-50 px-3 py-2 text-sm text-slate-700">
                                  <span className="font-medium">{match.label}</span> → {match.action}
                                </li>
                              ))}
                            </ul>
                          );
                        } catch {
                          return <p className="text-sm text-slate-600">Invalid rule data</p>;
                        }
                      })()}
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Created At
                    </label>
                    <p className="mt-1 text-sm text-slate-900">{new Date(selectedMessage.createdAt).toLocaleString()}</p>
                  </div>
                </div>
              )}

              {activeTab === "raw" && (
                <div>
                  <pre className="overflow-x-auto rounded-md bg-slate-900 p-4 text-xs text-slate-100">
                    {selectedMessage.rawMessage}
                  </pre>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            {selectedMessage.status === "quarantined" && (
              <div className="flex justify-end gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4">
                <button
                  className="btn-secondary"
                  disabled={processingId === selectedMessage.id}
                  onClick={() => void actOnMessage(selectedMessage.id, "release")}
                >
                  {processingId === selectedMessage.id ? "Releasing..." : "Release"}
                </button>
                <button
                  className="btn-danger"
                  disabled={processingId === selectedMessage.id}
                  onClick={() => void actOnMessage(selectedMessage.id, "discard")}
                >
                  {processingId === selectedMessage.id ? "Discarding..." : "Discard"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
