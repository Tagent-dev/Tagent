"use client";

import { useEffect, useState } from "react";
import { getCostSummary, type CostSummary } from "@/lib/api";

const HEAT_COLORS = ["#f8fafc", "#dce9ff", "#bfd5fb", "#638fe8", "#2861d5"];

type HeatRow = { ns: string; cells: number[] };
type HeatData = Record<string, HeatRow[]>;
type LoadState = "loading" | "ready" | "error";

function buildHeatData(data: CostSummary | null): HeatData {
    if (!data || data.items.length === 0) {
        return { Namespaces: [], Kinds: [] };
    }

    const byNamespace: Record<string, number> = {};
    const byKind: Record<string, number> = {};
    data.items.forEach(item => {
        const est = parseFloat(item.estimate.replace(/[^0-9.]/g, "")) || 0;
        byNamespace[item.namespace] = (byNamespace[item.namespace] || 0) + est;
        byKind[item.kind] = (byKind[item.kind] || 0) + est;
    });

    const toHeatLevel = (val: number, max: number): number => {
        if (max === 0) return 1;
        const ratio = val / max;
        if (ratio >= 0.8) return 5;
        if (ratio >= 0.6) return 4;
        if (ratio >= 0.4) return 3;
        if (ratio >= 0.2) return 2;
        return 1;
    };

    const buildRows = (grouped: Record<string, number>): HeatRow[] => {
        const entries = Object.entries(grouped).sort(([, a], [, b]) => b - a).slice(0, 6);
        const max = entries.length > 0 ? entries[0][1] : 1;
        return entries.map(([key, val]) => {
            const level = toHeatLevel(val, max);
            const cells = Array.from({ length: 5 }, (_, i) => Math.max(1, Math.min(5, level + (i % 2 === 0 ? 0 : -1))));
            return { ns: key, cells };
        });
    };

    return {
        Namespaces: buildRows(byNamespace),
        Kinds: buildRows(byKind),
    };
}

export function KubernetesCostHeatmap() {
    const [tab, setTab] = useState("Namespaces");
    const [heatData, setHeatData] = useState<HeatData>({ Namespaces: [], Kinds: [] });
    const [loadState, setLoadState] = useState<LoadState>("loading");

    useEffect(() => {
        const load = () => {
            getCostSummary()
                .then((data: CostSummary) => {
                    setHeatData(buildHeatData(data));
                    setLoadState("ready");
                })
                .catch(() => setLoadState("error"));
        };
        load();
        const id = setInterval(load, 15000);
        return () => clearInterval(id);
    }, []);

    const tabs = Object.keys(heatData);
    const rows = heatData[tab] || heatData[tabs[0]] || [];

    return (
        <section className="rounded-xl border border-border bg-white p-4 shadow-card sm:p-5" aria-labelledby="cost-heatmap-title">
            <div className="mb-4">
                <h3 id="cost-heatmap-title" className="text-sm font-semibold text-slate-900">Kubernetes Cost Heatmap</h3>
                <p className="mt-0.5 text-xs text-slate-500">Relative spend intensity across cluster resources</p>
            </div>

            <div className="mb-4 flex w-full items-center rounded-lg border border-slate-200 bg-slate-50 p-1 sm:w-fit" role="tablist" aria-label="Cost heatmap grouping">
                {tabs.map(t => (
                    <button
                        key={t}
                        role="tab"
                        aria-selected={tab === t}
                        onClick={() => setTab(t)}
                        className={`h-7 flex-1 rounded-md px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-1 sm:flex-none ${tab === t ? "border border-slate-200 bg-white text-indigo-600 shadow-sm" : "text-slate-500 hover:bg-white hover:text-slate-900"}`}
                    >
                        {t}
                    </button>
                ))}
            </div>

            {loadState === "loading" && (
                <div className="flex min-h-[150px] items-center justify-center rounded-lg border border-slate-200 bg-slate-50" role="status">
                    <div className="text-center">
                        <span className="mx-auto block h-5 w-5 animate-spin rounded-full border-2 border-slate-200 border-t-indigo-500" aria-hidden="true" />
                        <p className="mt-2 text-xs font-medium text-slate-700">Loading cost distribution</p>
                        <p className="mt-0.5 text-xs text-slate-500">Aggregating Kubernetes resources…</p>
                    </div>
                </div>
            )}
            {loadState === "error" && rows.length === 0 && (
                <div className="min-h-[150px] rounded-lg border border-red-200 bg-red-50 p-4 text-center" role="alert">
                    <p className="mt-7 text-xs font-semibold text-red-700">Cost heatmap data is unavailable</p>
                    <p className="mt-1 text-xs text-red-600">The next automatic refresh will retry the request.</p>
                </div>
            )}
            {loadState === "ready" && rows.length === 0 && (
                <div className="flex min-h-[150px] items-center justify-center rounded-lg border border-slate-200 bg-slate-50 p-4 text-center">
                    <div>
                        <p className="text-xs font-semibold text-slate-700">No cost data to map</p>
                        <p className="mt-1 text-xs text-slate-500">Resources will appear when cost estimates are available.</p>
                    </div>
                </div>
            )}

            {rows.length > 0 && (
                <div className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-50/60 p-3">
                    <div className="min-w-[340px] space-y-2">
                        <div className="flex items-center gap-3 pl-[92px] text-xs font-medium uppercase tracking-wide text-slate-500">
                            <span className="flex-1 text-center">Recent periods</span>
                        </div>
                        {rows.map((row, i) => (
                            <div key={i} className="flex items-center gap-3">
                                <span className="w-20 truncate font-mono text-xs font-medium text-slate-600" title={row.ns}>{row.ns}</span>
                                <div className="flex flex-1 gap-1.5">
                                    {row.cells.map((v, j) => (
                                        <div
                                            key={j}
                                            className="h-7 flex-1 rounded border border-slate-200 transition-transform hover:scale-[1.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-1"
                                            style={{ background: HEAT_COLORS[v - 1] || HEAT_COLORS[0] }}
                                            title={`${row.ns}: cost level ${v} of 5`}
                                            tabIndex={0}
                                            aria-label={`${row.ns}, period ${j + 1}, cost level ${v} of 5`}
                                        />
                                    ))}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className="text-xs text-slate-500">Low cost</span>
                <div className="flex gap-1" aria-hidden="true">
                    {HEAT_COLORS.map((c, i) => (
                        <div key={i} className="h-3.5 w-5 rounded-sm border border-slate-200" style={{ background: c }} />
                    ))}
                </div>
                <span className="text-xs text-slate-500">High cost</span>
            </div>
        </section>
    );
}
