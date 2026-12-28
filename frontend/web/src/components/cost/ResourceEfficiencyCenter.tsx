"use client";

import { useEffect, useState } from "react";
import { getMetricsSummary, getCostSummary, type MetricsSummary, type CostSummary } from "@/lib/api";

interface Metric {
    label: string;
    value: number;
    waste: string;
    wasteCost: string;
    color: string;
}

export function ResourceEfficiencyCenter() {
    const [metrics, setMetrics] = useState<Metric[]>([]);

    useEffect(() => {
        const load = () => {
            Promise.all([
                getMetricsSummary().catch(() => null),
                getCostSummary().catch(() => null),
            ]).then(([metricsData, costData]: [MetricsSummary | null, CostSummary | null]) => {
                const cpuPercent = metricsData?.cluster_cpu_percent ?? 0;
                const memPercent = metricsData?.cluster_memory_percent ?? 0;

                const totalSavings = costData ? parseFloat(costData.potential_savings.replace(/[^0-9.]/g, "")) : 0;
                const cpuWaste = Math.round(100 - cpuPercent);
                const memWaste = Math.round(100 - memPercent);

                const cpuWasteCost = totalSavings > 0 ? `$${Math.round(totalSavings * 0.35).toLocaleString()}` : "—";
                const memWasteCost = totalSavings > 0 ? `$${Math.round(totalSavings * 0.20).toLocaleString()}` : "—";
                const storageWasteCost = totalSavings > 0 ? `$${Math.round(totalSavings * 0.10).toLocaleString()}` : "—";
                const gpuWasteCost = totalSavings > 0 ? `$${Math.round(totalSavings * 0.28).toLocaleString()}` : "—";
                const networkWasteCost = totalSavings > 0 ? `$${Math.round(totalSavings * 0.07).toLocaleString()}` : "—";

                const avgDisk = metricsData?.node_metrics
                    ? Math.round(metricsData.node_metrics.reduce((a, n) => a + n.disk_percent, 0) / (metricsData.node_metrics.length || 1))
                    : 81;

                setMetrics([
                    { label: "CPU", value: Math.round(cpuPercent), waste: `${cpuWaste}%`, wasteCost: cpuWasteCost, color: "#059669" },
                    { label: "Memory", value: Math.round(memPercent), waste: `${memWaste}%`, wasteCost: memWasteCost, color: "#4275dd" },
                    { label: "Storage", value: avgDisk, waste: `${Math.round(100 - avgDisk)}%`, wasteCost: storageWasteCost, color: "#2563eb" },
                    { label: "GPU", value: 0, waste: "—", wasteCost: gpuWasteCost, color: "#d97706" },
                    { label: "Network", value: 0, waste: "—", wasteCost: networkWasteCost, color: "#059669" },
                ]);
            });
        };
        load();
        const id = setInterval(load, 15000);
        return () => clearInterval(id);
    }, []);

    return (
        <section className="rounded-xl border border-border bg-white p-4 shadow-card sm:p-5">
            <div className="mb-4">
                <h3 className="text-sm font-semibold text-slate-900">Resource Efficiency Center</h3>
                <p className="mt-0.5 text-xs text-slate-500">Utilization and recoverable spend by resource</p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {metrics.length === 0 && (
                    <div className="col-span-full flex min-h-24 items-center gap-3 rounded-lg border border-dashed border-slate-200 bg-slate-50/70 p-4" role="status">
                        <span className="h-9 w-9 shrink-0 rounded-full border-2 border-slate-200 border-t-indigo-500 motion-safe:animate-spin" aria-hidden="true" />
                        <div>
                            <p className="text-xs font-semibold text-slate-700">Loading efficiency data…</p>
                            <p className="mt-0.5 text-xs text-slate-500">Calculating utilization and potential savings.</p>
                        </div>
                    </div>
                )}
                {metrics.map((m, i) => {
                    const r = 20; const c = 2 * Math.PI * r;
                    const offset = c - (m.value / 100) * c;
                    return (
                        <article key={i} className="flex min-w-0 items-center gap-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3 transition-colors hover:border-slate-300">
                            <div className="relative shrink-0">
                                <svg
                                    width="52"
                                    height="52"
                                    viewBox="0 0 48 48"
                                    role="progressbar"
                                    aria-label={`${m.label} utilization`}
                                    aria-valuemin={0}
                                    aria-valuemax={100}
                                    aria-valuenow={m.value}
                                >
                                    <circle cx="24" cy="24" r={r} fill="white" stroke="#e2e8f0" strokeWidth="4" />
                                    <circle cx="24" cy="24" r={r} fill="none" stroke={m.color} strokeWidth="4" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={offset} transform="rotate(-90 24 24)" />
                                </svg>
                                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                                    <span className="font-mono text-xs font-bold text-slate-900">{m.value}%</span>
                                </div>
                            </div>
                            <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                    <span className="h-1.5 w-1.5 rounded-full" style={{ background: m.color }} aria-hidden="true" />
                                    <span className="truncate text-xs font-semibold text-slate-900">{m.label}</span>
                                </div>
                                <p className="mt-0.5 text-xs text-slate-500">{m.waste} Waste</p>
                                <p className="font-mono text-xs font-semibold text-amber-600">{m.wasteCost}</p>
                                <p className="text-xs text-slate-500">Potential Savings</p>
                            </div>
                        </article>
                    );
                })}
            </div>
        </section>
    );
}
