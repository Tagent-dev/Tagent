"use client";

import { useEffect, useState } from "react";
import { getAutoscaling, getMetricsSummary } from "@/lib/api";

interface Workload {
    name: string;
    sub: string;
    status: string;
    statusColor: string;
    current: number;
    recommended: number;
    minMax: string;
    cpu: number;
    memory: number;
    trend: string;
    trendColor: string;
    hpa: string;
    vpa: string;
    category: string;
}

const FILTERS = [
    { key: "all", label: "AI", count: 0 },
    { key: "scaling-up", label: "Scaling Up", count: 0 },
    { key: "stable", label: "Stable", count: 0 },
    { key: "scaling-down", label: "Scaling Down", count: 0 },
    { key: "idle", label: "Idle", count: 0 },
];

export function LiveScalingOverview() {
    const [filter, setFilter] = useState("all");
    const [view, setView] = useState<"grid" | "list">("grid");
    const [workloadFilter, setWorkloadFilter] = useState("all");
    const [wfOpen, setWfOpen] = useState(false);
    const [workloads, setWorkloads] = useState<Workload[]>([]);

    useEffect(() => {
        async function load() {
            try {
                const [autoscaling, metrics] = await Promise.all([
                    getAutoscaling().catch(() => null),
                    getMetricsSummary().catch(() => null),
                ]);
                if (autoscaling && autoscaling.hpas && autoscaling.hpas.length > 0) {
                    const mapped: Workload[] = autoscaling.hpas.map(hpa => {
                        const isScalingUp = hpa.desired > hpa.current;
                        const isScalingDown = hpa.desired < hpa.current;
                        const isIdle = hpa.current <= hpa.min;
                        const category = isScalingUp ? "scaling-up" : isScalingDown ? "scaling-down" : isIdle ? "idle" : "stable";
                        const status = isScalingUp ? "Scaling Up" : isScalingDown ? "Scaling Down" : isIdle ? "Idle" : "Stable";
                        const statusColor = isScalingUp ? "#059669" : isScalingDown ? "#0284c7" : isIdle ? "#64748b" : "#2563eb";
                        const trend = isScalingUp ? "↗ Increasing" : isScalingDown ? "↘ Decreasing" : isIdle ? "→ Idle" : "→ Stable";
                        const trendColor = isScalingUp ? "#059669" : isScalingDown ? "#0284c7" : isIdle ? "#64748b" : "#2563eb";
                        const cpuPercent = metrics?.cluster_cpu_percent || 0;
                        const memPercent = metrics?.cluster_memory_percent || 0;

                        return {
                            name: hpa.name,
                            sub: hpa.namespace + "/" + hpa.name,
                            status,
                            statusColor,
                            current: hpa.current,
                            recommended: hpa.desired,
                            minMax: `${hpa.min} / ${hpa.max}`,
                            // Per-HPA usage isn't exposed yet; show the real cluster-wide value.
                            cpu: Math.round(cpuPercent),
                            memory: Math.round(memPercent),
                            trend,
                            trendColor,
                            hpa: hpa.status || "Healthy",
                            vpa: "Active",
                            category,
                        };
                    });
                    setWorkloads(mapped);
                }
            } catch { }
        }
        load();
        const interval = setInterval(load, 15000);
        return () => clearInterval(interval);
    }, []);

    const workloadOptions = ["all", ...Array.from(new Set(workloads.map(w => w.sub)))];

    const filtered = workloads.filter(w => {
        if (filter !== "all" && w.category !== filter) return false;
        if (workloadFilter !== "all" && w.sub !== workloadFilter) return false;
        return true;
    });

    const filterCounts = FILTERS.map(f => ({
        ...f,
        count: f.key === "all" ? workloads.length : workloads.filter(w => w.category === f.key).length,
    }));

    return (
        <section className="rounded-xl border border-border bg-white p-4 shadow-card sm:p-5">
            <div className="mb-4 flex flex-col gap-3">
                <div>
                    <h3 className="text-sm font-semibold text-slate-900">Live Scaling Overview</h3>
                    <p className="mt-1 text-xs text-slate-500">Real-time status of all autoscaled workloads</p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                    {/* All Workloads dropdown */}
                    <div className="relative">
                        <button
                            onClick={() => setWfOpen(o => !o)}
                            className="flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-600 transition-colors hover:border-slate-300 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
                        >
                            {workloadFilter === "all" ? "All Workloads" : workloadFilter}
                            <svg width="9" height="9" viewBox="0 0 12 12" fill="none" className={`transition-transform ${wfOpen ? "rotate-180" : ""}`}><path d="M2 4L6 8L10 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
                        </button>
                        {wfOpen && (
                            <div className="absolute left-0 top-full z-30 mt-1 w-52 max-w-[calc(100vw-2rem)] rounded-lg border border-slate-200 bg-white py-1 shadow-lg sm:left-auto sm:right-0">
                                {workloadOptions.map(o => (
                                    <button key={o} onClick={() => { setWorkloadFilter(o); setWfOpen(false); }} className={`w-full px-3 py-2 text-left text-xs transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500 ${workloadFilter === o ? "bg-indigo-50 text-indigo-700" : "text-slate-700"}`}>
                                        {o === "all" ? "All Workloads" : o}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                    {/* List view */}
                    <button
                        onClick={() => setView("list")}
                        aria-label="Show list view"
                        className={`flex h-8 w-8 items-center justify-center rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 ${view === "list" ? "border-indigo-200 bg-indigo-50 text-indigo-600" : "border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:text-slate-900"}`}
                    >
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                            <line x1="8" y1="6" x2="21" y2="6" /><line x1="8" y1="12" x2="21" y2="12" /><line x1="8" y1="18" x2="21" y2="18" />
                            <line x1="3" y1="6" x2="3.01" y2="6" /><line x1="3" y1="12" x2="3.01" y2="12" /><line x1="3" y1="18" x2="3.01" y2="18" />
                        </svg>
                    </button>
                    {/* Grid view */}
                    <button
                        onClick={() => setView("grid")}
                        aria-label="Show grid view"
                        className={`flex h-8 w-8 items-center justify-center rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 ${view === "grid" ? "border-indigo-200 bg-indigo-50 text-indigo-600" : "border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:text-slate-900"}`}
                    >
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
                            <rect x="3" y="3" width="4" height="4" rx="1" /><rect x="10" y="3" width="4" height="4" rx="1" /><rect x="17" y="3" width="4" height="4" rx="1" />
                            <rect x="3" y="10" width="4" height="4" rx="1" /><rect x="10" y="10" width="4" height="4" rx="1" /><rect x="17" y="10" width="4" height="4" rx="1" />
                            <rect x="3" y="17" width="4" height="4" rx="1" /><rect x="10" y="17" width="4" height="4" rx="1" /><rect x="17" y="17" width="4" height="4" rx="1" />
                        </svg>
                    </button>
                    {/* Status filter tabs */}
                    {filterCounts.map(f => (
                        <button
                            key={f.key}
                            onClick={() => setFilter(f.key)}
                            className={`rounded-md px-2 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-1 ${filter === f.key ? "bg-indigo-50 font-semibold text-indigo-700" : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"}`}
                        >
                            {f.label} ({f.count})
                        </button>
                    ))}
                </div>
            </div>

            {/* Empty state */}
            {filtered.length === 0 && (
                <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 py-10 text-center">
                    <p className="text-xs font-medium text-slate-700">No workloads match the current filter.</p>
                    <button onClick={() => { setFilter("all"); setWorkloadFilter("all"); }} className="mt-2 rounded-md px-2 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2">Clear filters</button>
                </div>
            )}

            {/* Grid view */}
            {filtered.length > 0 && view === "grid" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
                    {filtered.map((w, i) => (
                        <div key={i} className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 transition-[border-color,box-shadow] hover:border-slate-300 hover:shadow-sm">
                            {/* Header: icon + name + status badge */}
                            <div className="flex items-center justify-between mb-2.5">
                                <div className="flex items-center gap-2">
                                    <div className="w-8 h-8 flex items-center justify-center">
                                        <svg width="28" height="28" viewBox="0 0 32 32">
                                            <polygon points="16,2 28,9 28,23 16,30 4,23 4,9" fill={`${w.statusColor}15`} stroke={w.statusColor} strokeWidth="1.5" strokeOpacity="0.7" />
                                            <g transform="translate(16, 16)" style={{ filter: `drop-shadow(0 0 3px ${w.statusColor})` }}>
                                                <path d="M0,-6 L6,-3 L0,0 L-6,-3 Z" fill={w.statusColor} fillOpacity="0.5" stroke={w.statusColor} strokeWidth="0.6" strokeLinejoin="round" />
                                                <path d="M-6,-3 L0,0 L0,6 L-6,3 Z" fill={w.statusColor} fillOpacity="0.2" stroke={w.statusColor} strokeWidth="0.6" strokeLinejoin="round" />
                                                <path d="M6,-3 L0,0 L0,6 L6,3 Z" fill={w.statusColor} fillOpacity="0.35" stroke={w.statusColor} strokeWidth="0.6" strokeLinejoin="round" />
                                            </g>
                                        </svg>
                                    </div>
                                    <div>
                                        <p className="text-xs font-semibold text-slate-900">{w.name}</p>
                                        <p className="font-mono text-xs text-slate-500">{w.sub}</p>
                                    </div>
                                </div>
                                <span className="text-xs font-semibold px-1.5 py-0.5 rounded" style={{ background: `${w.statusColor}18`, color: w.statusColor }}>{w.status}</span>
                            </div>

                            {/* Current + Recommended with bar charts */}
                            <div className="flex items-end gap-4 mb-3">
                                <div className="flex items-center gap-2">
                                    {/* Current donut */}
                                    <div className="relative">
                                        <svg width="40" height="40" viewBox="0 0 40 40">
                                            <circle cx="20" cy="20" r="16" fill="none" stroke="#e2e8f0" strokeWidth="3" />
                                            <circle cx="20" cy="20" r="16" fill="none" stroke={w.statusColor} strokeWidth="3" strokeLinecap="round" strokeDasharray={`${2 * Math.PI * 16 * (w.current / w.recommended)} ${2 * Math.PI * 16}`} transform="rotate(-90 20 20)" style={{ filter: `drop-shadow(0 0 3px ${w.statusColor})` }} />
                                        </svg>
                                        <div className="absolute inset-0 flex items-center justify-center">
                                            <span className="font-mono text-xs font-bold text-slate-900">{w.current}</span>
                                        </div>
                                    </div>
                                    <div>
                                        <p className="text-xs text-slate-500">Current</p>
                                    </div>
                                </div>
                                <div>
                                    <p className="font-mono text-lg font-bold leading-none text-emerald-600">{w.recommended}</p>
                                    <p className="text-xs text-slate-500">Recommended</p>
                                </div>
                                {/* Mini bar chart */}
                                <svg width="60" height="28" viewBox="0 0 60 24" className="shrink-0">
                                    {[4, 8, 6, 10, 7, 12, 9, 14, 11, 16].map((h, j) => (
                                        <rect key={j} x={j * 6} y={24 - h} width="4" height={h} rx="0.5" fill={j < 6 ? w.statusColor : "#059669"} opacity={0.5 + (h / 16) * 0.5} />
                                    ))}
                                </svg>
                            </div>

                            {/* Min/Max + CPU + Memory row */}
                            <div className="grid grid-cols-3 gap-2 mb-2 text-center">
                                <div>
                                    <p className="text-xs text-slate-500">Min / Max</p>
                                    <p className="font-mono text-xs font-bold text-slate-900">{w.minMax}</p>
                                </div>
                                <div>
                                    <p className="text-xs text-slate-500">CPU</p>
                                    <p className="font-mono text-xs font-bold" style={{ color: w.cpu > 80 ? "#dc2626" : w.cpu > 60 ? "#d97706" : "#0f172a" }}>{w.cpu}%</p>
                                    {/* Mini CPU donut */}
                                    <svg width="20" height="20" viewBox="0 0 20 20" className="mx-auto mt-0.5">
                                        <circle cx="10" cy="10" r="7" fill="none" stroke="#e2e8f0" strokeWidth="2" />
                                        <circle cx="10" cy="10" r="7" fill="none" stroke={w.cpu > 80 ? "#dc2626" : w.cpu > 60 ? "#d97706" : "#059669"} strokeWidth="2" strokeLinecap="round" strokeDasharray={`${2 * Math.PI * 7 * (w.cpu / 100)} ${2 * Math.PI * 7}`} transform="rotate(-90 10 10)" />
                                    </svg>
                                </div>
                                <div>
                                    <p className="text-xs text-slate-500">Memory</p>
                                    <p className="font-mono text-xs font-bold text-slate-900">{w.memory}%</p>
                                    <svg width="20" height="20" viewBox="0 0 20 20" className="mx-auto mt-0.5">
                                        <circle cx="10" cy="10" r="7" fill="none" stroke="#e2e8f0" strokeWidth="2" />
                                        <circle cx="10" cy="10" r="7" fill="none" stroke="#2861d5" strokeWidth="2" strokeLinecap="round" strokeDasharray={`${2 * Math.PI * 7 * (w.memory / 100)} ${2 * Math.PI * 7}`} transform="rotate(-90 10 10)" />
                                    </svg>
                                </div>
                            </div>

                            {/* Trend sparkline */}
                            <div className="flex items-center gap-2 mb-2">
                                <span className="text-xs text-slate-500">Trend</span>
                                <svg width="60" height="14" viewBox="0 0 60 12" className="flex-1">
                                    <polyline points="0,10 8,8 16,9 24,6 32,7 40,4 48,5 56,2 60,3" fill="none" stroke={w.trendColor} strokeWidth="1.5" strokeLinecap="round" />
                                </svg>
                                <span className="text-xs font-semibold" style={{ color: w.trendColor }}>{w.trend}</span>
                            </div>

                            {/* HPA / VPA status */}
                            <div className="flex items-center gap-3 border-t border-slate-200 pt-2 text-xs">
                                <span className="text-slate-500">HPA <span className="ml-0.5 font-semibold text-emerald-600">● {w.hpa}</span></span>
                                <span className="text-slate-500">VPA <span className="ml-0.5 font-semibold text-blue-600">{w.vpa}</span></span>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {/* List view */}
            {filtered.length > 0 && view === "list" && (
                <div className="overflow-x-auto wi-scrollbar">
                    <div className="min-w-[720px] space-y-2">
                        {filtered.map((w, i) => (
                            <div key={i} className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2 transition-colors hover:border-slate-300 hover:bg-slate-50">
                                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: w.statusColor }} />
                                <span className="w-[120px] truncate text-xs font-semibold text-slate-900">{w.name}</span>
                                <span className="shrink-0 rounded px-1.5 py-0.5 text-xs font-semibold" style={{ background: `${w.statusColor}18`, color: w.statusColor }}>{w.status}</span>
                                <span className="font-mono text-xs text-slate-500">Current: <span className="text-slate-900">{w.current}</span></span>
                                <span className="font-mono text-xs text-slate-500">Rec: <span className="text-emerald-600">{w.recommended}</span></span>
                                <span className="font-mono text-xs" style={{ color: w.cpu > 80 ? "#dc2626" : "#0f172a" }}>CPU {w.cpu}%</span>
                                <span className="font-mono text-xs text-slate-900">MEM {w.memory}%</span>
                                <span className="ml-auto text-xs" style={{ color: w.trendColor }}>{w.trend}</span>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </section>
    );
}
