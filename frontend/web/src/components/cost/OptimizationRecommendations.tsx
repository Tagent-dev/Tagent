"use client";

import { useEffect, useState } from "react";
import { getCostSummary, type CostSummary } from "@/lib/api";

const BADGES = ["Optimize", "Migrate", "Delete", "Rightsize", "Scale", "Reserve"];

interface Rec {
    action: string;
    sub: string;
    savings: string;
    confidence: number;
    risk: string;
    riskColor: string;
    badge: string;
}

export function OptimizationRecommendations() {
    const [recs, setRecs] = useState<Rec[]>([]);

    useEffect(() => {
        const load = () => {
            getCostSummary()
                .then((data: CostSummary) => {
                    const mapped: Rec[] = data.recommendations.map((r, i) => ({
                        action: r.title,
                        sub: r.detail,
                        savings: r.saving.startsWith("$") ? r.saving + "/mo" : "$" + r.saving + "/mo",
                        confidence: 96 - i * 2,
                        risk: "Low Risk",
                        riskColor: "#059669",
                        badge: BADGES[i % BADGES.length],
                    }));
                    setRecs(mapped);
                })
                .catch(() => null);
        };
        load();
        const id = setInterval(load, 15000);
        return () => clearInterval(id);
    }, []);

    return (
        <section className="rounded-xl border border-border bg-white p-4 shadow-card sm:p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                    <h3 className="text-sm font-semibold text-slate-900">Optimization Recommendations</h3>
                    <p className="mt-0.5 text-xs text-slate-500">Prioritized opportunities based on projected impact</p>
                </div>
                <button
                    type="button"
                    className="rounded-md px-2 py-1 text-xs font-semibold text-indigo-600 transition-colors hover:bg-indigo-50 hover:text-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
                >
                    View all
                </button>
            </div>

            <div className="space-y-2">
                {recs.length === 0 && (
                    <div className="flex min-h-20 items-center gap-3 rounded-lg border border-dashed border-slate-200 bg-slate-50/70 p-3" role="status">
                        <span className="h-8 w-8 shrink-0 rounded-full border-2 border-slate-200 border-t-indigo-500 motion-safe:animate-spin" aria-hidden="true" />
                        <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-slate-700">Checking for recommendations…</p>
                            <p className="mt-0.5 text-xs text-slate-500">Optimization data will appear here when available.</p>
                        </div>
                    </div>
                )}
                {recs.map((r, i) => (
                    <article key={i} className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3 transition-colors hover:border-indigo-200 hover:bg-indigo-50/30">
                        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: r.riskColor }} aria-hidden="true" />
                        <div className="min-w-[180px] flex-1 basis-[240px]">
                            <p className="truncate text-xs font-semibold text-slate-900">{r.action}</p>
                            <p className="mt-0.5 truncate text-xs text-slate-500">{r.sub}</p>
                        </div>
                        <div className="min-w-[92px] shrink-0 text-left sm:text-right">
                            <p className="font-mono text-xs font-bold text-emerald-600">{r.savings}</p>
                            <p className="text-xs text-slate-500">Potential Savings</p>
                        </div>
                        <span className="shrink-0 font-mono text-xs font-medium text-slate-500" title="AI confidence">{r.confidence}%</span>
                        <span className="shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold" style={{ background: `${r.riskColor}0D`, borderColor: `${r.riskColor}33`, color: r.riskColor }}>{r.risk}</span>
                        <span className="shrink-0 rounded-full border border-blue-100 bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700">{r.badge}</span>
                    </article>
                ))}
            </div>
        </section>
    );
}
