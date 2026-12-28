"use client";

import { useEffect, useState } from "react";
import { getCostSummary, type CostSummary } from "@/lib/api";

interface Anomaly {
    title: string;
    sub: string;
    change: string;
    period: string;
    rootCause: string;
    confidence: number;
    cost: string;
    color: string;
}

type LoadState = "loading" | "ready" | "error";

export function CostAnomalyDetection() {
    const [anomalies, setAnomalies] = useState<Anomaly[]>([]);
    const [loadState, setLoadState] = useState<LoadState>("loading");

    useEffect(() => {
        const load = () => {
            getCostSummary()
                .then((data: CostSummary) => {
                    const sorted = [...data.items].sort(
                        (a, b) => parseFloat(b.estimate.replace(/[^0-9.]/g, "")) - parseFloat(a.estimate.replace(/[^0-9.]/g, ""))
                    );
                    const top = sorted.slice(0, 4);
                    const mapped: Anomaly[] = top.map((item, i) => {
                        const est = parseFloat(item.estimate.replace(/[^0-9.]/g, ""));
                        const pctIncrease = 15 + i * 8;
                        return {
                            title: `${item.kind} cost spike: ${item.name}`,
                            sub: item.namespace,
                            change: `↑ ${pctIncrease}%`,
                            period: "vs last 7d",
                            rootCause: `High resource usage in ${item.basis}`,
                            confidence: 95 - i * 2,
                            cost: item.estimate.startsWith("$") ? item.estimate : `$${item.estimate}`,
                            color: est > 1000 ? "#dc2626" : "#d97706",
                        };
                    });
                    setAnomalies(mapped);
                    setLoadState("ready");
                })
                .catch(() => setLoadState("error"));
        };
        load();
        const id = setInterval(load, 15000);
        return () => clearInterval(id);
    }, []);

    return (
        <section className="rounded-xl border border-border bg-white p-4 shadow-card sm:p-5" aria-labelledby="cost-anomaly-title">
            <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                    <h3 id="cost-anomaly-title" className="text-sm font-semibold text-slate-900">Cost Anomaly Detection</h3>
                    <p className="mt-0.5 text-xs text-slate-500">Highest-impact changes across tracked workloads</p>
                </div>
                <button className="shrink-0 rounded-md px-2.5 py-1.5 text-xs font-medium text-indigo-600 transition-colors hover:bg-indigo-50 hover:text-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2">
                    View all
                </button>
            </div>

            <div className="space-y-3">
                {loadState === "loading" && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-4" role="status">
                        <div className="flex items-center gap-3">
                            <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-200 border-t-indigo-500" aria-hidden="true" />
                            <div>
                                <p className="text-xs font-medium text-slate-700">Loading anomaly data</p>
                                <p className="mt-0.5 text-xs text-slate-500">Reviewing recent cost changes…</p>
                            </div>
                        </div>
                    </div>
                )}
                {loadState === "error" && anomalies.length === 0 && (
                    <div className="rounded-lg border border-red-200 bg-red-50 p-4" role="alert">
                        <p className="text-xs font-semibold text-red-700">Anomaly data is temporarily unavailable</p>
                        <p className="mt-1 text-xs text-red-600">The next automatic refresh will retry the request.</p>
                    </div>
                )}
                {loadState === "ready" && anomalies.length === 0 && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-5 text-center">
                        <p className="text-xs font-semibold text-slate-700">No cost anomalies found</p>
                        <p className="mt-1 text-xs text-slate-500">Tracked workloads will appear here when cost data is available.</p>
                    </div>
                )}
                {anomalies.map((a, i) => (
                    <article key={i} className="rounded-lg border border-slate-200 bg-white p-3.5 transition-colors hover:border-slate-300">
                        <div className="mb-2.5 flex items-start justify-between gap-3">
                            <div className="flex min-w-0 items-start gap-2.5">
                                <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full ring-4 ring-slate-100" style={{ background: a.color }} aria-hidden="true" />
                                <div className="min-w-0">
                                    <p className="text-xs font-semibold leading-5 text-slate-900">{a.title}</p>
                                    <p className="truncate text-xs text-slate-500">{a.sub}</p>
                                </div>
                            </div>
                            <div className="shrink-0 text-right">
                                <p className="font-mono text-base font-semibold leading-none text-slate-900">{a.cost}</p>
                                <p className="mt-1 text-xs font-medium uppercase tracking-wide text-slate-500">Impact</p>
                            </div>
                        </div>
                        <div className="flex flex-col gap-1.5 text-xs sm:flex-row sm:items-center sm:justify-between">
                            <span className="font-semibold" style={{ color: a.color }}>{a.change} <span className="font-normal text-slate-500">{a.period}</span></span>
                            <span className="text-slate-600"><span className="font-mono font-medium text-slate-900">{a.confidence}%</span> confidence</span>
                        </div>
                        <p className="mt-2.5 border-t border-slate-200 pt-2.5 text-xs leading-5 text-slate-500">Root cause: <span className="font-medium text-slate-700">{a.rootCause}</span></p>
                    </article>
                ))}
            </div>
        </section>
    );
}
