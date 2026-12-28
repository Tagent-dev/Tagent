"use client";

import { useEffect, useState } from "react";
import { getPredictivePredictions } from "@/lib/api";

// ─── Scaling Anomaly Detection (compact card layout) ─────────────────────────

// Demo data removed: real values come from the API.
const FALLBACK_ANOMALIES: Array<{ icon: string; title: string; sub: string; confidence: number; color: string }> = [];

function issueColor(probability: number): string {
    if (probability >= 0.9) return "#dc2626";
    if (probability >= 0.7) return "#d97706";
    return "#2861d5";
}

export function ScalingAnomalyDetection() {
    const [anomalies, setAnomalies] = useState<typeof FALLBACK_ANOMALIES>([]);

    useEffect(() => {
        let active = true;
        const fetchData = () => {
            getPredictivePredictions()
                .then((data) => {
                    if (!active) return;
                    const mapped = data.predictions.slice(0, 4).map((p, i) => ({
                        icon: i === 0 ? "warning" : i === 1 ? "oscillate" : i === 2 ? "frequency" : "flapping",
                        title: p.predicted_issue,
                        sub: i === 0 ? `${p.resource} — ${p.preventive_action}` : "",
                        confidence: Math.round(p.probability * 100),
                        color: issueColor(p.probability),
                    }));
                    if (mapped.length > 0) setAnomalies(mapped);
                })
                .catch(() => { });
        };
        fetchData();
        const interval = setInterval(fetchData, 15_000);
        return () => { active = false; clearInterval(interval); };
    }, []);
    return (
        <section className="rounded-xl border border-border bg-white p-4 shadow-card sm:p-5">
            {/* Header */}
            <div className="mb-3 flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-slate-900">Scaling Anomaly Detection</h3>
                <button className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2">View all</button>
            </div>

            {anomalies.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-10 text-center"><p className="text-sm font-medium text-slate-700">No anomalies detected</p><p className="mt-1 text-xs text-slate-500">Prediction findings will appear here when available.</p></div>
            ) : (
                <>
                    {/* Main anomaly (featured) */}
                    <div className="mb-3 flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50/60 p-3">
                        <div className="w-10 h-10 rounded-full flex items-center justify-center shrink-0" style={{ background: `${anomalies[0]?.color ?? "#d97706"}20`, border: `2px solid ${anomalies[0]?.color ?? "#d97706"}` }}>
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={anomalies[0]?.color ?? "#d97706"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                                <line x1="12" y1="9" x2="12" y2="13" />
                                <line x1="12" y1="17" x2="12.01" y2="17" />
                            </svg>
                        </div>
                        <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-slate-900">{anomalies[0]?.title}</p>
                            <p className="mt-1 text-xs text-slate-500">{anomalies[0]?.sub}</p>
                        </div>
                        <div className="shrink-0 text-right">
                            <p className="text-xs text-slate-500">Confidence</p>
                            <p className="font-mono text-base font-bold text-slate-900">{anomalies[0]?.confidence}%</p>
                        </div>
                    </div>

                    {/* Secondary anomalies (compact list) */}
                    <div className="space-y-1.5 mb-3">
                        {anomalies.slice(1).map((a, i) => (
                            <div key={i} className="flex items-center gap-2 text-xs">
                                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: a.color }} />
                                <span className="flex-1 text-slate-700">{a.title}</span>
                                <span className="shrink-0 font-mono text-slate-500">{a.confidence}%</span>
                            </div>
                        ))}
                    </div>

                    {/* Root Cause section */}
                    {anomalies.length > 0 && (
                        <div className="border-t border-slate-200 pt-3">
                            <p className="mb-1 text-xs font-semibold text-slate-500">Root Cause</p>
                            <p className="text-xs text-slate-900">{anomalies[0]?.sub || "—"}</p>
                            <p className="mt-2 text-xs text-slate-500">Affected</p>
                            <p className="text-xs text-slate-900">{anomalies[0]?.title || "—"}</p>
                            <p className="mt-2 text-xs text-slate-500">Recommended Action</p>
                            <p className="text-xs text-slate-900">Investigate and remediate</p>
                            <button className="mt-3 rounded-md bg-red-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2">
                                Investigate
                            </button>
                        </div>
                    )}
                </>
            )}
        </section>
    );
}
