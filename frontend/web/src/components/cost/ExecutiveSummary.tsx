"use client";

import { useEffect, useState } from "react";
import { getCostSummary, getRiskSummary, type CostSummary, type RiskSummaryResponse } from "@/lib/api";

export function ExecutiveSummary() {
    const [costData, setCostData] = useState<CostSummary | null>(null);
    const [riskData, setRiskData] = useState<RiskSummaryResponse | null>(null);

    useEffect(() => {
        const load = () => {
            getCostSummary().then(setCostData).catch(() => null);
            getRiskSummary().then(setRiskData).catch(() => null);
        };
        load();
        const id = setInterval(load, 15000);
        return () => clearInterval(id);
    }, []);

    const savings = costData?.potential_savings ?? "—";
    const recCount = costData?.recommendations.length ?? 0;
    const overallLevel = riskData?.overall_level ?? "—";
    const aiConfidence = riskData?.ai_confidence ?? 0;
    const overallScore = riskData?.overall_score ?? 0;
    const efficiency = overallScore > 0 ? `${Math.max(0, 100 - overallScore)}%` : "—";
    const trend = riskData?.trend ?? "stable";
    const trendLabel = trend === "improving" ? "↘ vs last month" : trend === "degrading" ? "↗ vs last month" : "→ stable";
    const criticalIssues = riskData ? riskData.critical_count : 0;
    const healthLabel = criticalIssues === 0 ? "No critical issues" : `${criticalIssues} critical issue${criticalIssues > 1 ? "s" : ""}`;
    const healthColor = criticalIssues === 0 ? "#059669" : "#dc2626";

    return (
        <section className="rounded-xl border border-border bg-white p-4 shadow-card sm:p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                    <h3 className="text-sm font-semibold text-slate-900">Executive Summary</h3>
                    <p className="mt-0.5 text-xs text-slate-500">Live cost and risk intelligence</p>
                </div>
                <span className="rounded-full border border-indigo-100 bg-indigo-50 px-2 py-1 text-xs font-semibold uppercase tracking-wide text-indigo-700">
                    AI Generated
                </span>
            </div>

            <p className="mb-4 text-xs leading-relaxed text-slate-500">
                Infrastructure spending remains healthy and within budget. AI has identified <span className="font-semibold text-slate-700">{savings}</span> in potential monthly savings across <span className="font-semibold text-slate-700">{recCount}</span> optimization opportunities.
            </p>

            <div className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                    <p className="text-xs font-medium text-slate-500">Overall Efficiency</p>
                    <p className="mt-1 font-mono text-lg font-bold tracking-tight text-emerald-600">{efficiency}</p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                    <p className="text-xs font-medium text-slate-500">Cost Efficiency</p>
                    <p className="mt-1 font-mono text-lg font-bold tracking-tight text-emerald-600">{overallLevel || "—"}</p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                    <p className="text-xs font-medium text-slate-500">Budget Health</p>
                    <p className="mt-1 font-mono text-lg font-bold tracking-tight text-emerald-600">Good</p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                    <p className="text-xs font-medium text-slate-500">Cost Trend</p>
                    <p className="mt-1.5 text-xs font-semibold text-blue-600">{trendLabel}</p>
                </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 text-xs">
                <span className="text-slate-500">
                    Risk Level <span className="ml-1 font-mono font-semibold text-slate-900">{riskData ? `${riskData.overall_score}%` : "—"}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 font-semibold" style={{ color: healthColor }}>
                    <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
                    {healthLabel}
                </span>
            </div>
            <p className="mt-2 text-xs text-slate-500">Generated with {aiConfidence > 0 ? `${aiConfidence}%` : "—"} confidence. AI-powered analysis.</p>
        </section>
    );
}
