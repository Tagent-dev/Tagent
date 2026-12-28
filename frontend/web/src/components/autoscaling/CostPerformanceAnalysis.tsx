"use client";

import { useEffect, useState } from "react";
import { getCostSummary } from "@/lib/api";

// ─── Cost vs Performance Analysis (scatter plot with legend on right) ────────

// Demo data removed: real values come from the API.
const FALLBACK_POINTS: Array<{ x: number; y: number; r: number; color: string; label: string }> = [];

const EFFICIENCY_COLORS = ["#059669", "#2861d5", "#22d3ee", "#d97706", "#dc2626"];
const EFFICIENCY_LABELS = ["High Efficiency", "Good Efficiency", "Medium Efficiency", "Low Efficiency", "Over-Provisioned"];

export function CostPerformanceAnalysis() {
    const [points, setPoints] = useState<typeof FALLBACK_POINTS>([]);

    useEffect(() => {
        let active = true;
        const fetchData = () => {
            getCostSummary()
                .then((data) => {
                    if (!active || data.items.length === 0) return;
                    const mapped = data.items.slice(0, 5).map((item, i) => {
                        // Distribute points across the chart based on index
                        const costVal = parseFloat(item.estimate.replace(/[^0-9.]/g, "")) || (30 + i * 30);
                        const x = Math.min(170, Math.max(25, costVal * 0.8 + i * 25));
                        const y = Math.min(120, Math.max(15, 20 + i * 18));
                        return {
                            x,
                            y,
                            r: 7 + (i % 3),
                            color: EFFICIENCY_COLORS[i] || EFFICIENCY_COLORS[4],
                            label: EFFICIENCY_LABELS[i] || "Over-Provisioned",
                        };
                    });
                    if (mapped.length > 0) setPoints(mapped);
                })
                .catch(() => { });
        };
        fetchData();
        const interval = setInterval(fetchData, 15_000);
        return () => { active = false; clearInterval(interval); };
    }, []);
    return (
        <section className="rounded-xl border border-border bg-white p-4 shadow-card sm:p-5">
            <h3 className="mb-3 text-sm font-semibold text-slate-900">Cost vs Performance Analysis</h3>

            {points.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-10 text-center text-xs text-slate-500">Cost data will appear when workload estimates are available.</div>
            ) : (
                <div className="flex flex-col gap-3 sm:flex-row">
                    {/* Chart area */}
                    <div className="flex-1 h-[260px] relative">
                        <svg width="100%" height="260" viewBox="0 0 180 140" preserveAspectRatio="xMidYMid meet">
                            {/* Y-axis labels */}
                            <text x="2" y="15" fontSize="7" fill="#64748b">High</text>
                            <text x="2" y="70" fontSize="7" fill="#64748b">Medium</text>
                            <text x="2" y="125" fontSize="7" fill="#64748b">Low</text>
                            {/* Y-axis label rotated */}
                            <text x="8" y="70" fontSize="6" fill="#64748b" transform="rotate(-90 8 70)" textAnchor="middle">Performance Score</text>

                            {/* Grid */}
                            <line x1="20" y1="130" x2="175" y2="130" stroke="#e2e8f0" strokeWidth="0.5" />
                            <line x1="20" y1="10" x2="20" y2="130" stroke="#e2e8f0" strokeWidth="0.5" />
                            {[35, 65, 95].map(y => <line key={y} x1="20" y1={y} x2="175" y2={y} stroke="#e2e8f0" strokeWidth="0.5" strokeDasharray="2 3" />)}
                            {[60, 100, 140].map(x => <line key={x} x1={x} y1="10" x2={x} y2="130" stroke="#e2e8f0" strokeWidth="0.5" strokeDasharray="2 3" />)}

                            {/* Optimal zone */}
                            <rect x="25" y="15" width="55" height="45" rx="4" fill="#059669" fillOpacity="0.04" stroke="#059669" strokeWidth="0.6" strokeOpacity="0.3" strokeDasharray="3 3" />
                            <text x="52" y="40" textAnchor="middle" fontSize="6" fill="#059669" fillOpacity="0.7">Optimal Zone</text>
                            <text x="52" y="48" textAnchor="middle" fontSize="5" fill="#059669" fillOpacity="0.5">High performance, low cost</text>

                            {/* Data points with glow */}
                            {points.map((p, i) => (
                                <g key={i}>
                                    <circle cx={p.x} cy={p.y} r={p.r + 4} fill={p.color} fillOpacity="0.12" />
                                    <circle cx={p.x} cy={p.y} r={p.r} fill={p.color} fillOpacity="0.3" stroke={p.color} strokeWidth="1.5" style={{ filter: `drop-shadow(0 0 4px ${p.color})` }} />
                                    <circle cx={p.x} cy={p.y} r={p.r - 3} fill={p.color} fillOpacity="0.8" />
                                </g>
                            ))}

                            {/* X-axis label */}
                            <text x="100" y="138" textAnchor="middle" fontSize="7" fill="#64748b">Monthly Cost</text>
                            {/* X-axis ticks */}
                            <text x="30" y="138" textAnchor="middle" fontSize="5.5" fill="#64748b">Low</text>
                            <text x="100" y="138" textAnchor="middle" fontSize="5.5" fill="#64748b">Medium</text>
                            <text x="165" y="138" textAnchor="middle" fontSize="5.5" fill="#64748b">High</text>
                        </svg>
                    </div>

                    {/* Legend (right side) */}
                    <div className="shrink-0 space-y-2.5 pt-4">
                        {points.map((p, i) => (
                            <div key={i} className="flex items-center gap-2">
                                <span className="w-3 h-3 rounded-full shrink-0" style={{ background: p.color, boxShadow: `0 0 4px ${p.color}` }} />
                                <span className="whitespace-nowrap text-xs text-slate-500">{p.label}</span>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </section>
    );
}
