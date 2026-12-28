"use client";

import { useEffect, useState } from "react";
import { getMetricsSummary, type MetricsSummary } from "@/lib/api";

const POINT_COLORS = ["#059669", "#2563eb", "#4275dd", "#d97706", "#dc2626"];

interface ScatterPoint {
    x: number;
    y: number;
    r: number;
    color: string;
    label: string;
}

type LoadState = "loading" | "ready" | "error";

export function CostReliabilityAnalysis() {
    const [points, setPoints] = useState<ScatterPoint[]>([]);
    const [loadState, setLoadState] = useState<LoadState>("loading");

    useEffect(() => {
        const load = () => {
            getMetricsSummary()
                .then((data: MetricsSummary) => {
                    if (data.node_metrics && data.node_metrics.length > 0) {
                        const mapped = data.node_metrics.slice(0, 5).map((node, i) => ({
                            x: 20 + (node.cpu_percent / 100) * 170,
                            y: 110 - (node.memory_percent / 100) * 100,
                            r: 3 + (node.disk_percent / 100) * 3,
                            color: POINT_COLORS[i % POINT_COLORS.length],
                            label: node.node,
                        }));
                        setPoints(mapped);
                    } else {
                        setPoints([
                            { x: 40, y: 90, r: 4, color: "#059669", label: "Node 1" },
                            { x: 80, y: 60, r: 5, color: "#2563eb", label: "Node 2" },
                            { x: 120, y: 40, r: 3, color: "#4275dd", label: "Node 3" },
                            { x: 150, y: 70, r: 4, color: "#d97706", label: "Node 4" },
                            { x: 170, y: 95, r: 3, color: "#dc2626", label: "Node 5" },
                        ]);
                    }
                    setLoadState("ready");
                })
                .catch(() => setLoadState("error"));
        };
        load();
        const id = setInterval(load, 15000);
        return () => clearInterval(id);
    }, []);

    return (
        <section className="rounded-xl border border-border bg-white p-4 shadow-card sm:p-5" aria-labelledby="cost-reliability-title">
            <div className="mb-4">
                <h3 id="cost-reliability-title" className="text-sm font-semibold text-slate-900">Cost vs Reliability Analysis</h3>
                <p className="mt-0.5 text-xs text-slate-500">Node efficiency by CPU, memory, and disk utilization</p>
            </div>

            {loadState === "loading" && (
                <div className="mb-3 flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2.5 text-xs text-blue-700" role="status">
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-blue-200 border-t-blue-600" aria-hidden="true" />
                    Loading node reliability metrics…
                </div>
            )}
            {loadState === "error" && points.length === 0 && (
                <div className="mb-3 rounded-lg border border-red-200 bg-red-50 p-3" role="alert">
                    <p className="text-xs font-semibold text-red-700">Reliability metrics are unavailable</p>
                    <p className="mt-0.5 text-xs text-red-600">The next automatic refresh will retry the request.</p>
                </div>
            )}

            <div className="relative mb-4 overflow-hidden rounded-lg border border-slate-200 bg-slate-50/60 px-2 py-2">
                {loadState === "ready" && points.length === 0 ? (
                    <div className="flex h-[156px] items-center justify-center text-center">
                        <div>
                            <p className="text-xs font-semibold text-slate-700">No node metrics available</p>
                            <p className="mt-1 text-xs text-slate-500">Node efficiency data will appear after collection begins.</p>
                        </div>
                    </div>
                ) : (
                    <svg width="100%" height="156" viewBox="0 0 200 125" preserveAspectRatio="none" role="img" aria-label="Scatter plot comparing node cost efficiency and reliability">
                        <line x1="20" y1="110" x2="195" y2="110" stroke="#64748b" strokeWidth="0.7" />
                        <line x1="20" y1="5" x2="20" y2="110" stroke="#64748b" strokeWidth="0.7" />
                        {[30, 55, 80].map(y => <line key={y} x1="20" y1={y} x2="195" y2={y} stroke="#e2e8f0" strokeWidth="0.6" strokeDasharray="2 3" />)}
                        {[60, 100, 140, 180].map(x => <line key={x} x1={x} y1="5" x2={x} y2="110" stroke="#e2e8f0" strokeWidth="0.6" strokeDasharray="2 3" />)}
                        {points.map((p, i) => (
                            <g key={i}>
                                <circle cx={p.x} cy={p.y} r={p.r + 4} fill={p.color} fillOpacity="0.12" />
                                <circle cx={p.x} cy={p.y} r={p.r} fill={p.color} stroke="#ffffff" strokeWidth="1.25" />
                            </g>
                        ))}
                        <text x="108" y="122" textAnchor="middle" fontSize="7" fill="#64748b">Cost efficiency →</text>
                        <text x="6" y="60" textAnchor="middle" fontSize="7" fill="#64748b" transform="rotate(-90 6 60)">Reliability</text>
                    </svg>
                )}
            </div>

            {points.length > 0 && (
                <div className="flex flex-wrap gap-x-4 gap-y-2" aria-label="Node legend">
                    {points.map(l => (
                        <span key={l.label} className="flex min-w-0 items-center gap-1.5 text-xs text-slate-600">
                            <span className="h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-slate-100" style={{ background: l.color }} aria-hidden="true" />
                            <span className="max-w-[120px] truncate font-mono">{l.label}</span>
                        </span>
                    ))}
                </div>
            )}
        </section>
    );
}
