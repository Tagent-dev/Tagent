"use client";

import Image from "next/image";
import { useState } from "react";
import { CostStatsRow } from "@/components/cost/CostStatsRow";
import { CostBreakdown } from "@/components/cost/CostBreakdown";
import { AICostInsights } from "@/components/cost/AICostInsights";
import { CostAnomalyDetection } from "@/components/cost/CostAnomalyDetection";
import { KubernetesCostHeatmap } from "@/components/cost/KubernetesCostHeatmap";
import { ResourceEfficiencyCenter } from "@/components/cost/ResourceEfficiencyCenter";
import { CostForecastingEngine } from "@/components/cost/CostForecastingEngine";
import { OptimizationRecommendations } from "@/components/cost/OptimizationRecommendations";
import { CostReliabilityAnalysis } from "@/components/cost/CostReliabilityAnalysis";
import { ExecutiveSummary } from "@/components/cost/ExecutiveSummary";

const TIME_RANGES = ["Last 7 Days", "Last 30 Days", "Last 90 Days", "This Month", "Last Month", "Custom"];
const PROVIDERS = [
    { id: "aws", label: "AWS", img: "/aws logo.png" },
    { id: "azure", label: "Azure", img: "/azure logo.png" },
    { id: "gcp", label: "Google Cloud", img: "/gcp logo.png" },
];

export default function CostPage() {
    const [timeRange, setTimeRange] = useState("Last 30 Days");
    const [timeOpen, setTimeOpen] = useState(false);
    const [activeProvider, setActiveProvider] = useState("aws");

    return (
        <main className="wi-scrollbar flex-1 overflow-y-auto bg-background text-slate-900">
            <style jsx global>{`
                .wi-scrollbar::-webkit-scrollbar { width: 8px; height: 8px; }
                .wi-scrollbar::-webkit-scrollbar-track { background: #f8fafc; }
                .wi-scrollbar::-webkit-scrollbar-thumb { background: #cbd5e1; border: 2px solid #f8fafc; border-radius: 999px; }
                .wi-scrollbar::-webkit-scrollbar-thumb:hover { background: #94a3b8; }
                @keyframes wi-pulse { 0%,100% { opacity: 1; } 50% { opacity: 0.45; } }
            `}</style>

            <div className="workspace-page">
                <div><h2 className="page-heading">Cost &amp; capacity</h2><p className="mt-1.5 text-sm text-slate-500">Track infrastructure spend and resource efficiency.</p></div>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-end">
                    <div className="relative w-full sm:w-auto">
                        <button
                            type="button"
                            aria-haspopup="listbox"
                            aria-expanded={timeOpen}
                            onClick={() => setTimeOpen(o => !o)}
                            className="flex h-11 w-full items-center gap-2 rounded-xl border border-border bg-white px-3 text-left shadow-card transition-colors hover:border-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 sm:w-auto"
                        >
                            <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-slate-500">
                                <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                                <line x1="16" y1="2" x2="16" y2="6" />
                                <line x1="8" y1="2" x2="8" y2="6" />
                                <line x1="3" y1="10" x2="21" y2="10" />
                            </svg>
                            <span className="min-w-0 flex-1 sm:flex-none">
                                <span className="block text-xs font-medium leading-none text-slate-500">Time Range</span>
                                <span className="mt-1 block truncate text-xs font-semibold leading-none text-slate-900">{timeRange}</span>
                            </span>
                            <svg aria-hidden="true" width="11" height="11" viewBox="0 0 12 12" fill="none" className={`shrink-0 text-slate-500 transition-transform ${timeOpen ? "rotate-180" : ""}`}>
                                <path d="M2 4L6 8L10 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                        </button>
                        {timeOpen && (
                            <div role="listbox" aria-label="Time range" className="absolute right-0 top-full z-30 mt-1.5 w-full min-w-48 overflow-hidden rounded-xl border border-border bg-white p-1.5 shadow-lg sm:w-48">
                                {TIME_RANGES.map(t => (
                                    <button
                                        type="button"
                                        role="option"
                                        aria-selected={timeRange === t}
                                        key={t}
                                        onClick={() => { setTimeRange(t); setTimeOpen(false); }}
                                        className={`w-full rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500 ${timeRange === t ? "bg-indigo-50 text-indigo-700" : "text-slate-700 hover:bg-slate-50"}`}
                                    >
                                        {t}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                    <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0" role="group" aria-label="Cloud provider">
                        {PROVIDERS.map(p => (
                            <button
                                type="button"
                                aria-pressed={activeProvider === p.id}
                                key={p.id}
                                onClick={() => setActiveProvider(p.id)}
                                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white shadow-card transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 ${activeProvider === p.id
                                    ? "border border-indigo-300 ring-1 ring-indigo-100"
                                    : "border border-border hover:border-slate-300"
                                    }`}
                                title={p.label}
                            >
                                <Image src={p.img} alt={p.label} width={23} height={23} className="object-contain" />
                            </button>
                        ))}
                    </div>
                </div>

                <CostStatsRow />

                <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
                    <CostBreakdown />
                    <AICostInsights />
                    <CostAnomalyDetection />
                </div>

                <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
                    <KubernetesCostHeatmap />
                    <ResourceEfficiencyCenter />
                    <CostForecastingEngine />
                </div>

                <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
                    <OptimizationRecommendations />
                    <CostReliabilityAnalysis />
                    <ExecutiveSummary />
                </div>
            </div>
        </main>
    );
}
