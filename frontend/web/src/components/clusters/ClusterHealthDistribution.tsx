"use client";

import { useEffect, useState } from "react";
import { getFleetClusters, type ClusterRegistration } from "@/lib/api";

// ─── Cluster Health Distribution (donut chart) ───────────────────────────────

interface Segment {
    label: string;
    count: number;
    percent: number;
    color: string;
}

function deriveSegments(clusters: ClusterRegistration[]): Segment[] {
    if (clusters.length === 0) return [];
    const total = clusters.length;
    const healthy = clusters.filter(c => c.status === "healthy" || c.health_score >= 80).length;
    const warning = clusters.filter(c => (c.health_score >= 50 && c.health_score < 80)).length;
    const critical = clusters.filter(c => c.health_score < 50).length;
    const unknown = Math.max(0, total - healthy - warning - critical);
    return [
        { label: "Healthy", count: healthy, percent: total > 0 ? Math.round((healthy / total) * 100) : 0, color: "#059669" },
        { label: "Warning", count: warning, percent: total > 0 ? Math.round((warning / total) * 100) : 0, color: "#d97706" },
        { label: "Critical", count: critical, percent: total > 0 ? Math.round((critical / total) * 100) : 0, color: "#dc2626" },
        { label: "Unknown", count: unknown, percent: total > 0 ? Math.round((unknown / total) * 100) : 0, color: "#64748b" },
    ];
}

export function ClusterHealthDistribution() {
    const [segments, setSegments] = useState<Segment[]>([]);

    useEffect(() => {
        async function load() {
            try {
                const data = await getFleetClusters().catch(() => ({ clusters: [], total: 0 }));
                setSegments(deriveSegments(data.clusters || []));
            } catch { }
        }
        load();
        const interval = setInterval(load, 15000);
        return () => clearInterval(interval);
    }, []);

    const total = segments.reduce((s, seg) => s + seg.count, 0);
    const r = 40;
    const c = 2 * Math.PI * r;

    // Build donut segments
    let accumulated = 0;
    const arcs = segments.filter(s => s.percent > 0).map(s => {
        const start = accumulated;
        accumulated += s.percent;
        return { ...s, startOffset: c - (start / 100) * c, length: (s.percent / 100) * c };
    });

    return (
        <section className="rounded-xl border border-border bg-white p-4 shadow-card" aria-labelledby="health-distribution-title">
            <h3 id="health-distribution-title" className="mb-4 text-sm font-semibold text-slate-900">Cluster Health Distribution</h3>
            {total === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-8 text-center text-xs text-slate-500">No cluster health data is available.</div>
            ) : (
                <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
                    <div className="relative shrink-0">
                        <svg width="112" height="112" viewBox="0 0 100 100" role="img" aria-label={`Health distribution for ${total} clusters`}>
                            <circle cx="50" cy="50" r={r} fill="none" stroke="#e2e8f0" strokeWidth="8" />
                            {arcs.map((arc, i) => (
                                <circle
                                    key={i}
                                    cx="50" cy="50" r={r}
                                    fill="none"
                                    stroke={arc.color}
                                    strokeWidth="8"
                                    strokeLinecap="round"
                                    strokeDasharray={`${arc.length} ${c - arc.length}`}
                                    strokeDashoffset={arc.startOffset}
                                    transform="rotate(-90 50 50)"
                                />
                            ))}
                        </svg>
                        <div className="absolute inset-0 flex flex-col items-center justify-center">
                            <span className="font-mono text-xl font-bold leading-none text-slate-900">{total}</span>
                            <span className="mt-1 text-xs text-slate-500">Total</span>
                        </div>
                    </div>
                    <div className="w-full min-w-0 space-y-2.5">
                        {segments.map((s, i) => (
                            <div key={i} className="flex items-center gap-2">
                                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: s.color }} />
                                <span className="text-xs text-slate-500">{s.label}</span>
                                <span className="ml-auto font-mono text-xs font-semibold text-slate-900">{s.count} ({s.percent}%)</span>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </section>
    );
}
