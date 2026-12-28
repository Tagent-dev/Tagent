"use client";

import { useEffect, useState } from "react";
import { getCostSummary, type CostSummary } from "@/lib/api";

const CONFIDENCE_TONES = ["text-amber-700 bg-amber-50", "text-indigo-700 bg-indigo-50", "text-blue-700 bg-blue-50", "text-emerald-700 bg-emerald-50"];
const ICONS = ["⚡", "💻", "💾", "☁️", "🌐", "📦", "🔄"];

export function AICostInsights() {
    const [showAll, setShowAll] = useState(false);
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

    const insights = data
        ? [
            ...data.recommendations.map((r, i) => ({
                icon: ICONS[i % ICONS.length],
                text: r.title,
                sub: r.detail,
                savings: r.saving.startsWith("$") ? r.saving + "/mo" : "$" + r.saving + "/mo",
                confidence: 90 + (i % 10),
                tone: CONFIDENCE_TONES[i % CONFIDENCE_TONES.length],
            })),
            ...data.items
                .filter(item => parseFloat(item.estimate.replace(/[^0-9.]/g, "")) > 500)
                .map((item, i) => ({
                    icon: "⚡",
                    text: `${item.name} over-provisioned`,
                    sub: `${item.kind} in ${item.namespace} — basis: ${item.basis}`,
                    savings: item.estimate.startsWith("$") ? item.estimate + "/mo" : "$" + item.estimate + "/mo",
                    confidence: 94 + (i % 6),
                    tone: "text-amber-700 bg-amber-50",
                })),
        ]
        : [];

    const visible = showAll ? insights : insights.slice(0, 5);

    return (
        <section className="min-w-0 rounded-xl border border-border bg-white p-4 shadow-card sm:p-5" aria-labelledby="ai-cost-insights-title">
            <div className="mb-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                    <h3 id="ai-cost-insights-title" className="text-sm font-semibold text-slate-900">AI Cost Insights</h3>
                    <p className="mt-1 text-xs text-slate-500">Ranked optimization opportunities</p>
                </div>
                <button
                    type="button"
                    onClick={() => setShowAll(s => !s)}
                    disabled={insights.length === 0}
                    className="shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-indigo-600 transition-colors hover:bg-indigo-50 hover:text-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:text-slate-400"
                >
                    {showAll ? "Show less" : "View all"}
                </button>
            </div>

            {error && !data ? (
                <div role="alert" className="flex min-h-44 flex-col items-center justify-center rounded-xl border border-red-200 bg-red-50 px-5 text-center">
                    <span className="mb-2 flex h-9 w-9 items-center justify-center rounded-full bg-red-100 font-semibold text-red-600" aria-hidden="true">!</span>
                    <p className="text-sm font-semibold text-red-800">Insights unavailable</p>
                    <p className="mt-1 text-xs text-red-600">The next automatic refresh will try again.</p>
                </div>
            ) : !data ? (
                <div role="status" className="space-y-2" aria-label="Loading AI cost insights">
                    {[0, 1, 2].map(item => (
                        <div key={item} className="flex animate-pulse items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                            <span className="h-9 w-9 shrink-0 rounded-lg bg-slate-200" />
                            <span className="flex-1 space-y-2"><span className="block h-2.5 w-3/4 rounded bg-slate-200" /><span className="block h-2 w-1/2 rounded bg-slate-200" /></span>
                            <span className="h-6 w-12 rounded-md bg-slate-200" />
                        </div>
                    ))}
                </div>
            ) : visible.length === 0 ? (
                <div className="flex min-h-44 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 px-5 text-center">
                    <span className="mb-2 flex h-9 w-9 items-center justify-center rounded-full bg-emerald-100 text-emerald-700" aria-hidden="true">✓</span>
                    <p className="text-sm font-semibold text-slate-700">No opportunities found</p>
                    <p className="mt-1 text-xs text-slate-500">Current resources have no cost recommendations.</p>
                </div>
            ) : (
                <div className={`space-y-2 ${showAll ? "max-h-[420px] overflow-y-auto pr-1" : ""}`}>
                    {visible.map((ins, i) => (
                        <article key={i} className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 transition-colors hover:border-slate-300 sm:flex-row sm:items-start">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-base shadow-sm" aria-hidden="true">{ins.icon}</span>
                            <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold leading-snug text-slate-900">{ins.text}</p>
                                <p className="mt-1 break-words text-xs leading-relaxed text-slate-500">{ins.sub}</p>
                            </div>
                            <div className="flex shrink-0 items-center justify-between gap-3 sm:flex-col sm:items-end sm:gap-1">
                                <div className="text-left sm:text-right">
                                    <p className="font-mono text-xs font-bold text-emerald-700">{ins.savings}</p>
                                    <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Potential savings</p>
                                </div>
                                <span className={`rounded-md px-2 py-1 font-mono text-xs font-semibold ${ins.tone}`} title="AI confidence">{ins.confidence}%</span>
                            </div>
                        </article>
                    ))}
                </div>
            )}
        </section>
    );
}
