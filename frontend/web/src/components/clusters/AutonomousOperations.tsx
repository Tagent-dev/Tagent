"use client";

import { useEffect, useState } from "react";
import { getRemediationHistory, type RemediationResult } from "@/lib/api";

// ─── Autonomous Operations (bottom-left) ─────────────────────────────────────

interface Op {
    action: string;
    target: string;
    confidence: number;
    risk: string;
    riskColor: string;
    status: string;
    statusColor: string;
}

function deriveOps(history: RemediationResult[]): Op[] {
    return history.slice(0, 5).map(r => ({
        action: r.action.replace(/-/g, " ").replace(/\b\w/g, c => c.toUpperCase()),
        target: r.target,
        // The remediation API doesn't return a confidence score; 0 renders as "—".
        confidence: 0,
        risk: r.dry_run ? "Low Risk" : "Medium Risk",
        riskColor: r.dry_run ? "#059669" : "#d97706",
        status: r.status === "success" ? "Success" : r.status === "failed" ? "Failed" : "Completed",
        statusColor: r.status === "success" ? "#059669" : r.status === "failed" ? "#dc2626" : "#d97706",
    }));
}

export function AutonomousOperations() {
    const [ops, setOps] = useState<Op[]>([]);

    useEffect(() => {
        async function load() {
            try {
                const data = await getRemediationHistory().catch(() => ({ history: [], total: 0 }));
                setOps(deriveOps(data.history || []));
            } catch { }
        }
        load();
        const interval = setInterval(load, 15000);
        return () => clearInterval(interval);
    }, []);
    return (
        <section className="min-w-0 rounded-xl border border-border bg-white p-4 shadow-card" aria-labelledby="autonomous-operations-title">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                    <h3 id="autonomous-operations-title" className="text-sm font-semibold text-slate-900">Autonomous Operations</h3>
                    <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5">
                        <span className="wi-live-pulse h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        <span className="text-xs font-semibold text-emerald-700">Live</span>
                    </div>
                </div>
                <button className="rounded-md px-1.5 py-1 text-xs font-medium text-indigo-600 transition-colors hover:bg-indigo-50 hover:text-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2">View all</button>
            </div>
            <div className="overflow-x-auto">
                {ops.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-8 text-center text-xs text-slate-500">No autonomous operations have run yet.</div>
                ) : (
                    <div className="min-w-[520px] space-y-0.5">
                        {ops.map((op, i) => (
                            <div key={i} className="flex items-center gap-2 border-b border-slate-100 py-2 text-xs last:border-0">
                                <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: op.statusColor }} />
                                <span className="min-w-0 flex-1 truncate font-medium text-slate-900">{op.action}</span>
                                <span className="max-w-[110px] truncate font-mono text-slate-500">{op.target}</span>
                                <span className="shrink-0 font-mono text-slate-500">{op.confidence > 0 ? `${op.confidence}%` : "—"}</span>
                                <span className="shrink-0 rounded-md px-1.5 py-0.5 text-xs font-semibold" style={{ background: `${op.riskColor}12`, color: op.riskColor }}>{op.risk}</span>
                                <span className="shrink-0 text-xs font-semibold" style={{ color: op.statusColor }}>{op.status}</span>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </section>
    );
}
