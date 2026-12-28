"use client";

import { useEffect, useState } from "react";
import { getFleetSummary, type FleetSummaryResponse } from "@/lib/api";

export function ClusterStatsRow() {
    const [summary, setSummary] = useState<FleetSummaryResponse | null>(null);
    const [loadFailed, setLoadFailed] = useState(false);

    useEffect(() => {
        async function load() {
            try {
                const data = await getFleetSummary();
                setSummary(data);
                setLoadFailed(false);
            } catch {
                setLoadFailed(true);
            }
        }
        load();
        const interval = setInterval(load, 15000);
        return () => clearInterval(interval);
    }, []);

    const s = summary;

    return (
        <div className="space-y-3">
            {loadFailed && !s && (
                <div role="status" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                    Fleet summary is temporarily unavailable. Retrying automatically.
                </div>
            )}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                <StatCard label="Connected Clusters" value={s ? String(s.total_clusters) : "—"} trend={s ? `${s.healthy_clusters} healthy` : "Loading fleet data"} trendColor="#059669" color="#059669" />
                <StatCard label="Fleet Health Score" value={s ? s.fleet_health_score.toFixed(1) : "—"} suffix="/100" badge={s ? (s.fleet_health_score >= 80 ? "Excellent" : s.fleet_health_score >= 50 ? "Warning" : "Critical") : "Loading"} color={s && s.fleet_health_score >= 80 ? "#059669" : s && s.fleet_health_score >= 50 ? "#d97706" : "#dc2626"} ring={s ? s.fleet_health_score : 0} />
                <StatCard label="Active Workloads" value={s ? String(s.total_workloads) : "—"} trend={s ? `${s.total_nodes} nodes` : "Loading fleet data"} trendColor="#059669" color="#2563eb" />
                <StatCard label="Open Incidents" value={s ? String(s.total_incidents) : "—"} trend={s ? (s.critical_clusters > 0 ? `${s.critical_clusters} critical clusters` : "All clear") : "Loading incidents"} trendColor={s && s.total_incidents > 0 ? "#d97706" : "#059669"} color="#dc2626" />
                <StatCard label="AI Confidence" value={s ? String(s.ai_confidence) : "—"} suffix="%" badge={s ? "High Confidence" : "Loading"} color="#4275dd" ring={s ? s.ai_confidence : 0} />
                <StatCard label="Total Pods" value={s ? String(s.total_pods) : "—"} trend={s ? `across ${s.total_clusters} clusters` : "Loading fleet data"} trendColor="#059669" color="#059669" sparkline />
            </div>
        </div>
    );
}

function StatCard({ label, value, suffix, trend, trendColor, badge, color, ring, sparkline }: {
    label: string; value: string; suffix?: string; trend?: string; trendColor?: string;
    badge?: string; color: string; ring?: number; sparkline?: boolean;
}) {
    const r = 22;
    const c = 2 * Math.PI * r;
    const offset = ring ? c - (ring / 100) * c : c;

    return (
        <div
            className="rounded-xl border border-border bg-white p-3 shadow-card transition-colors hover:border-slate-300 sm:p-4"
            style={{ background: `radial-gradient(circle at 88% 18%, ${color}12 0%, transparent 45%), #ffffff` }}
        >
            <p className="mb-2 text-xs font-medium text-slate-500">{label}</p>
            <div className="flex items-end justify-between gap-2">
                <div className="min-w-0">
                    <div className="flex items-baseline gap-0.5">
                        <span className="font-mono text-2xl font-bold leading-none text-slate-900">{value}</span>
                        {suffix && <span className="text-xs font-medium text-slate-500">{suffix}</span>}
                    </div>
                    {trend && <p className="mt-2 text-xs font-semibold" style={{ color: trendColor }}>{trend}</p>}
                    {badge && <p className="mt-2 text-xs font-semibold" style={{ color }}>✓ {badge}</p>}
                </div>
                {ring != null && ring > 0 && (
                    <svg width="48" height="48" viewBox="0 0 48 48" className="shrink-0" aria-hidden="true">
                        <circle cx="24" cy="24" r={r} fill="none" stroke="#e2e8f0" strokeWidth="4" />
                        <circle cx="24" cy="24" r={r} fill="none" stroke={color} strokeWidth="4" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={offset} transform="rotate(-90 24 24)" />
                    </svg>
                )}
                {sparkline && (
                    <svg width="60" height="28" viewBox="0 0 60 20" className="shrink-0" aria-hidden="true">
                        <polyline points="0,16 8,14 16,12 24,14 32,8 40,10 48,5 56,7 60,3" fill="none" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
                    </svg>
                )}
            </div>
        </div>
    );
}
