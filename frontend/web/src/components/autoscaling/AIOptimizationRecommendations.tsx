"use client";

import { useEffect, useState } from "react";
import { getCostSummary, getAutoscaling } from "@/lib/api";

// ─── AI Optimization Recommendations (3 cards in a row) ─────────────────────

// Demo data removed: real values come from the API.
const RECS: Array<{ icon: string; iconColor: string; title: string; sub: string; value: string; valueLabel: string; valueSub: string; confidence: number; risk: string; riskColor: string; action: string; actionColor: string }> = [];

type RecCard = typeof RECS[number];

const ICON_COLORS: string[] = ["#059669", "#2861d5", "#7c3aed", "#d97706", "#22d3ee"];
const ICONS: string[] = ["reduce", "increase", "enable"];
const ACTIONS: string[] = ["Optimize", "Apply", "Enable"];

function mapCostRecsToCards(
    costRecs: Array<{ title: string; saving: string; detail: string }>,
): RecCard[] {
    return costRecs.slice(0, 3).map((rec, i) => {
        const color = ICON_COLORS[i % ICON_COLORS.length];
        const savingMatch = rec.saving.match(/\$?([\d,.]+)/);
        const savingValue = savingMatch ? `$${savingMatch[1]}` : rec.saving;
        const isPercent = rec.saving.includes("%");
        return {
            icon: ICONS[i % ICONS.length],
            iconColor: color,
            title: rec.title.length > 20 ? rec.title.slice(0, 18) + "…" : rec.title,
            sub: rec.detail.length > 25 ? rec.detail.slice(0, 23) + "…" : rec.detail,
            value: isPercent ? rec.saving : savingValue,
            valueLabel: isPercent ? "" : "/month",
            valueSub: "Potential Savings",
            confidence: 0, // cost API returns no confidence score
            risk: "Low",
            riskColor: "#059669",
            action: ACTIONS[i % ACTIONS.length],
            actionColor: color,
        };
    });
}

export function AIOptimizationRecommendations() {
    const [recs, setRecs] = useState<RecCard[]>([]);

    useEffect(() => {
        function load() {
            Promise.all([
                getCostSummary().catch(() => null),
                getAutoscaling().catch(() => null),
            ]).then(([cost]) => {
                const costRecs = cost?.recommendations || [];
                if (costRecs.length > 0) {
                    const mapped = mapCostRecsToCards(costRecs);
                    if (mapped.length > 0) setRecs(mapped);
                }
            });
        }
        load();
        const interval = setInterval(load, 15000);
        return () => clearInterval(interval);
    }, []);

    return (
        <section className="rounded-xl border border-border bg-white p-4 shadow-card sm:p-5">
            {/* Header */}
            <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-slate-900">AI Optimization Recommendations</h3>
                <button className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2">View all</button>
            </div>

            {/* 3 recommendation cards in a row */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {recs.length === 0 && (
                    <div className="col-span-full rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center text-xs text-slate-500">Recommendations will appear when cost analysis data is available.</div>
                )}
                {recs.map((r, i) => (
                    <div key={i} className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 transition-[border-color,box-shadow] hover:border-slate-300 hover:shadow-sm">
                        {/* Icon + title */}
                        <div className="flex items-center gap-2 mb-2.5">
                            <div className="w-8 h-8 rounded-full flex items-center justify-center shrink-0" style={{ background: `${r.iconColor}15`, border: `1.5px solid ${r.iconColor}` }}>
                                <RecIcon icon={r.icon} color={r.iconColor} />
                            </div>
                            <div>
                                <p className="text-xs font-semibold leading-tight text-slate-900">{r.title}</p>
                                <p className="text-xs text-slate-500">{r.sub}</p>
                            </div>
                        </div>

                        {/* Value */}
                        <div className="mb-2.5">
                            <p className="font-mono text-xl font-bold leading-none text-slate-900">
                                {r.value}<span className="text-xs font-normal text-slate-500">{r.valueLabel}</span>
                            </p>
                            <p className="mt-1 text-xs text-slate-500">{r.valueSub}</p>
                        </div>

                        {/* Confidence bar: only when the API supplies a score */}
                        {r.confidence > 0 && (
                            <div className="mb-2">
                                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                                    <div className="h-full rounded-full" style={{ width: `${r.confidence}%`, background: r.iconColor }} />
                                </div>
                                <div className="mt-1 flex items-center justify-between text-xs">
                                    <span className="text-slate-500">Confidence <span className="ml-0.5 font-semibold text-slate-900">{r.confidence}%</span></span>
                                </div>
                            </div>
                        )}

                        {/* Risk + Action */}
                        <div className="flex items-center justify-between border-t border-slate-200 pt-2">
                            <span className="text-xs text-slate-500">Risk <span className="ml-0.5 font-semibold" style={{ color: r.riskColor }}>{r.risk}</span></span>
                            <button className="rounded-md px-2.5 py-1 text-xs font-semibold text-white shadow-sm transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2" style={{ background: r.actionColor }}>
                                {r.action}
                            </button>
                        </div>
                    </div>
                ))}
            </div>
        </section>
    );
}

function RecIcon({ icon, color }: { icon: string; color: string }) {
    const props = { width: 14, height: 14, viewBox: "0 0 24 24", fill: "none", stroke: color, strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
    if (icon === "reduce") return (<svg {...props}><polyline points="17 1 21 5 17 9" /><path d="M3 11V9a4 4 0 0 1 4-4h14" /><polyline points="7 23 3 19 7 15" /><path d="M21 13v2a4 4 0 0 1-4 4H3" /></svg>);
    if (icon === "increase") return (<svg {...props}><line x1="12" y1="5" x2="12" y2="19" /><polyline points="19 12 12 19 5 12" /></svg>);
    // enable (sparkle)
    return (<svg {...props} fill={color} stroke="none"><path d="M12 0L14 9L24 12L14 15L12 24L10 15L0 12L10 9Z" /></svg>);
}
