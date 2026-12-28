"use client";

import { useEffect, useState } from "react";
import { getCostSummary, type CostSummary } from "@/lib/api";

const ACCENTS = {
    blue: { icon: "#2563eb", tint: "#eff6ff", bar: "#3b82f6" },
    emerald: { icon: "#059669", tint: "#ecfdf5", bar: "#10b981" },
    indigo: { icon: "#2861d5", tint: "#eff5ff", bar: "#4275dd" },
    amber: { icon: "#d97706", tint: "#fffbeb", bar: "#f59e0b" },
} as const;

type Accent = keyof typeof ACCENTS;

export function CostStatsRow() {
    const [data, setData] = useState<CostSummary | null>(null);
    const [error, setError] = useState(false);

    useEffect(() => {
        async function load() {
            try {
                const d = await getCostSummary();
                setData(d);
                setError(false);
            } catch {
                setError(true);
            }
        }
        load();
        const interval = setInterval(load, 15000);
        return () => clearInterval(interval);
    }, []);

    const monthlySpend = data?.monthly_spend || "—";
    const potentialSavings = data?.potential_savings || "—";
    const itemCount = data?.items?.length || 0;
    const recCount = data?.recommendations?.length || 0;

    let efficiencyScore = 0;
    if (data) {
        const spend = parseFloat(data.monthly_spend.replace(/[^0-9.]/g, "")) || 1;
        const savings = parseFloat(data.potential_savings.replace(/[^0-9.]/g, "")) || 0;
        efficiencyScore = Math.round(((spend - savings) / spend) * 100);
    }

    const idleResources = data?.items?.filter(i => i.basis === "idle" || i.basis.includes("unused")).length || 0;
    const status = error && !data ? "Cost summary unavailable" : !data ? "Loading latest cost data…" : "";

    return (
        <section aria-label="Cost summary" className="space-y-2.5">
            {status && (
                <div role={error ? "alert" : "status"} className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${error ? "border-red-200 bg-red-50 text-red-700" : "border-blue-200 bg-blue-50 text-blue-700"}`}>
                    <span aria-hidden="true" className={`h-2 w-2 rounded-full ${error ? "bg-red-500" : "animate-pulse bg-blue-500"}`} />
                    {status}
                </div>
            )}
            <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-6">
                <StatCard label="Monthly Spend" value={monthlySpend} trend={data ? `${itemCount} tracked resources` : "Awaiting data"} trendTone="text-blue-700" icon="dollar" accent="blue" />
                <StatCard label="Potential Savings" value={potentialSavings} trend={data ? `${recCount} opportunities` : "Awaiting data"} trendTone="text-emerald-700" icon="trending" accent="emerald" />
                <StatCard label="Efficiency Score" value={data ? `${efficiencyScore}%` : "—"} trend={data ? "AI calculated" : "Awaiting data"} trendTone="text-indigo-700" icon="gauge" accent="indigo" ring={efficiencyScore} />
                <StatCard label="Idle Resources" value={data ? String(idleResources) : "—"} trend={data ? "Detected by AI" : "Awaiting data"} trendTone="text-amber-700" icon="pause" accent="amber" />
                <StatCard label="Tracked Items" value={data ? String(itemCount) : "—"} trend={data ? "Across all namespaces" : "Awaiting data"} trendTone="text-blue-700" icon="chart" accent="blue" />
                <StatCard label="Optimization Opportunities" value={data ? String(recCount) : "—"} trend={data ? "AI recommendations" : "Awaiting data"} trendTone="text-emerald-700" icon="target" accent="emerald" ring={recCount > 0 ? Math.min(recCount * 10, 100) : 0} />
            </div>
        </section>
    );
}

function StatCard({ label, value, trend, trendTone, icon, accent, ring }: {
    label: string; value: string; trend: string; trendTone: string; icon: string; accent: Accent; ring?: number;
}) {
    const palette = ACCENTS[accent];
    return (
        <article className="min-w-0 rounded-xl border border-border bg-white p-4 shadow-card transition-colors hover:border-slate-300">
            <div className="mb-3 flex items-start justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-[0.06em] text-slate-500">{label}</p>
                <IconSmall icon={icon} color={palette.icon} tint={palette.tint} />
            </div>
            <p className="truncate font-mono text-2xl font-bold leading-none tracking-tight text-slate-900" title={value}>{value}</p>
            <p className={`mt-2 truncate text-xs font-medium ${trendTone}`} title={trend}>{trend}</p>
            {ring !== undefined && ring > 0 && (
                <div className="mt-3" aria-label={`${label}: ${ring}%`} role="img">
                    <svg width="100%" height="6" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true">
                        <rect x="0" y="0" width="100" height="6" rx="3" fill="#e2e8f0" />
                        <rect x="0" y="0" width={ring} height="6" rx="3" fill={palette.bar} />
                    </svg>
                </div>
            )}
        </article>
    );
}

function IconSmall({ icon, color, tint }: { icon: string; color: string; tint: string }) {
    return (
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg" style={{ backgroundColor: tint }}>
            <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                {icon === "dollar" && <><line x1="12" y1="1" x2="12" y2="23" /><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" /></>}
                {icon === "trending" && <><polyline points="23 6 13.5 15.5 8.5 10.5 1 18" /><polyline points="17 6 23 6 23 12" /></>}
                {icon === "gauge" && <><circle cx="12" cy="12" r="10" /><path d="M12 8v4l3 3" /></>}
                {icon === "pause" && <><rect x="6" y="4" width="4" height="16" /><rect x="14" y="4" width="4" height="16" /></>}
                {icon === "chart" && <><line x1="18" y1="20" x2="18" y2="10" /><line x1="12" y1="20" x2="12" y2="4" /><line x1="6" y1="20" x2="6" y2="14" /></>}
                {icon === "target" && <><circle cx="12" cy="12" r="10" /><circle cx="12" cy="12" r="6" /><circle cx="12" cy="12" r="2" /></>}
            </svg>
        </div>
    );
}
