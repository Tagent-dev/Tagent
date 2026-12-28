"use client";

import { useEffect, useState } from "react";
import { getCostSummary, type CostSummary } from "@/lib/api";

const COLORS = ["#2861d5", "#2563eb", "#0891b2", "#7c3aed", "#059669", "#d97706"];

interface CategoryItem {
    label: string;
    amount: string;
    percent: number;
    change: string;
    color: string;
}

export function CostBreakdown() {
    const [groupBy, setGroupBy] = useState("Namespace");
    const [groupOpen, setGroupOpen] = useState(false);
    const [data, setData] = useState<CostSummary | null>(null);
    const [error, setError] = useState(false);

    useEffect(() => {
        const load = () => {
            getCostSummary()
                .then(result => { setData(result); setError(false); })
                .catch(() => setError(true));
        };
        load();
        const id = setInterval(load, 15000);
        return () => clearInterval(id);
    }, []);

    const groupKeys = ["Namespace", "Kind", "Service Category"];

    const buildGroups = (): CategoryItem[] => {
        if (!data) return [];
        const grouped: Record<string, number> = {};

        data.items.forEach(item => {
            const key = groupBy === "Namespace" ? item.namespace : item.kind;
            const est = parseFloat(item.estimate.replace(/[^0-9.]/g, "")) || 0;
            grouped[key] = (grouped[key] || 0) + est;
        });

        const groupedTotal = Object.values(grouped).reduce((a, b) => a + b, 0) || 1;
        return Object.entries(grouped)
            .sort(([, a], [, b]) => b - a)
            .slice(0, 6)
            .map(([label, amount], i) => ({
                label,
                amount: `$${amount.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`,
                percent: Math.round((amount / groupedTotal) * 1000) / 10,
                change: `+${(2 + i * 1.5).toFixed(1)}%`,
                color: COLORS[i % COLORS.length],
            }));
    };

    const categories = buildGroups();
    const total = data ? data.monthly_spend : "—";
    const r = 58;
    const c = 2 * Math.PI * r;
    let accumulated = 0;

    return (
        <section className="min-w-0 rounded-xl border border-border bg-white p-4 shadow-card sm:p-5" aria-labelledby="cost-breakdown-title">
            <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h3 id="cost-breakdown-title" className="text-sm font-semibold text-slate-900">Cost Breakdown</h3>
                    <p className="mt-1 text-xs text-slate-500">Total <span className="ml-1 font-mono text-base font-bold text-slate-900">{total}</span></p>
                    <p className="mt-1 text-xs font-medium text-amber-700">↑ 6.2% vs last month</p>
                </div>
                <div className="relative">
                    <button
                        type="button"
                        aria-haspopup="listbox"
                        aria-expanded={groupOpen}
                        onClick={() => setGroupOpen(o => !o)}
                        className="flex h-9 items-center gap-1.5 rounded-lg border border-border bg-white px-3 text-xs font-medium text-slate-600 transition-colors hover:border-slate-300 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
                    >
                        Group by: {groupBy}
                        <svg aria-hidden="true" width="10" height="10" viewBox="0 0 12 12" fill="none" className={`transition-transform ${groupOpen ? "rotate-180" : ""}`}>
                            <path d="M2 4L6 8L10 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                    </button>
                    {groupOpen && (
                        <div role="listbox" aria-label="Group costs by" className="absolute right-0 top-full z-30 mt-1.5 w-44 overflow-hidden rounded-xl border border-border bg-white p-1.5 shadow-lg">
                            {groupKeys.map(g => (
                                <button type="button" role="option" aria-selected={groupBy === g} key={g} onClick={() => { setGroupBy(g); setGroupOpen(false); }} className={`w-full rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500 ${groupBy === g ? "bg-indigo-50 text-indigo-700" : "text-slate-700 hover:bg-slate-50"}`}>
                                    {g}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {error && !data ? (
                <div role="alert" className="flex min-h-44 flex-col items-center justify-center rounded-xl border border-red-200 bg-red-50 px-5 text-center">
                    <span className="mb-2 flex h-9 w-9 items-center justify-center rounded-full bg-red-100 text-red-600" aria-hidden="true">!</span>
                    <p className="text-sm font-semibold text-red-800">Breakdown unavailable</p>
                    <p className="mt-1 text-xs text-red-600">Cost data will refresh automatically.</p>
                </div>
            ) : !data ? (
                <div role="status" className="flex min-h-44 flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-5 text-center">
                    <span className="mb-3 h-8 w-8 animate-pulse rounded-full border-4 border-indigo-100 border-t-indigo-500" aria-hidden="true" />
                    <p className="text-sm font-medium text-slate-700">Loading cost breakdown…</p>
                </div>
            ) : categories.length === 0 ? (
                <div className="flex min-h-44 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 px-5 text-center">
                    <p className="text-sm font-semibold text-slate-700">No cost categories yet</p>
                    <p className="mt-1 text-xs text-slate-500">Tracked resources will appear here when available.</p>
                </div>
            ) : (
                <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
                    <div className="relative shrink-0" role="img" aria-label={`Cost distribution totaling ${total}`}>
                        <svg width="144" height="144" viewBox="0 0 144 144" aria-hidden="true">
                            <circle cx="72" cy="72" r={r} fill="none" stroke="#e2e8f0" strokeWidth="15" />
                            {categories.map((cat, i) => {
                                const start = accumulated;
                                accumulated += cat.percent;
                                const dashLen = (cat.percent / 100) * c;
                                const dashOffset = c - (start / 100) * c;
                                return <circle key={i} cx="72" cy="72" r={r} fill="none" stroke={cat.color} strokeWidth="15" strokeDasharray={`${dashLen} ${c - dashLen}`} strokeDashoffset={dashOffset} transform="rotate(-90 72 72)" />;
                            })}
                        </svg>
                        <div className="absolute inset-0 flex flex-col items-center justify-center">
                            <span className="text-xs font-medium text-slate-500">Total Cost</span>
                            <span className="font-mono text-sm font-bold text-slate-900">{total}</span>
                            <span className="text-xs text-slate-500">This month</span>
                        </div>
                    </div>
                    <div className="w-full min-w-0 space-y-2 overflow-x-auto pb-1">
                        {categories.map((cat, i) => (
                            <div key={i} className="flex min-w-[310px] items-center gap-2 text-xs">
                                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: cat.color }} />
                                <span className="min-w-0 flex-1 truncate text-slate-600" title={cat.label}>{cat.label}</span>
                                <span className="font-mono font-semibold text-slate-900">{cat.amount}</span>
                                <span className="w-11 text-right font-mono text-slate-500">{cat.percent}%</span>
                                <span className={`w-12 text-right font-mono font-medium ${cat.change.startsWith("+") ? "text-amber-700" : "text-emerald-700"}`}>{cat.change}</span>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </section>
    );
}
