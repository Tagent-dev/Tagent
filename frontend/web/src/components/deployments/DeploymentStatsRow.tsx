"use client";

import { useEffect, useState } from "react";
import { getDeployments, getRiskSummary, type DeploymentInfo, type RiskSummaryResponse } from "@/lib/api";

type Tone = "success" | "warning" | "danger" | "info" | "indigo";
type LoadStatus = "loading" | "ready" | "error";

const toneStyles: Record<Tone, { text: string; ring: string; tint: string }> = {
    success: { text: "text-emerald-700", ring: "text-emerald-500", tint: "bg-emerald-50" },
    warning: { text: "text-amber-700", ring: "text-amber-500", tint: "bg-amber-50" },
    danger: { text: "text-red-700", ring: "text-red-500", tint: "bg-red-50" },
    info: { text: "text-blue-700", ring: "text-blue-500", tint: "bg-blue-50" },
    indigo: { text: "text-indigo-700", ring: "text-indigo-500", tint: "bg-indigo-50" },
};

export function DeploymentStatsRow() {
    const [deployments, setDeployments] = useState<DeploymentInfo[]>([]);
    const [riskSummary, setRiskSummary] = useState<RiskSummaryResponse | null>(null);
    const [status, setStatus] = useState<LoadStatus>("loading");

    useEffect(() => {
        async function load() {
            const [deploymentsResult, riskResult] = await Promise.allSettled([
                getDeployments(),
                getRiskSummary(),
            ]);

            if (deploymentsResult.status === "fulfilled") {
                setDeployments(deploymentsResult.value || []);
            }
            if (riskResult.status === "fulfilled") {
                setRiskSummary(riskResult.value);
            }
            setStatus(
                deploymentsResult.status === "rejected" && riskResult.status === "rejected"
                    ? "error"
                    : "ready",
            );
        }
        load();
        const interval = setInterval(load, 15000);
        return () => clearInterval(interval);
    }, []);

    if (status === "loading") {
        return (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6" aria-label="Loading deployment statistics">
                {Array.from({ length: 6 }).map((_, index) => (
                    <div key={index} className="h-[104px] animate-pulse rounded-xl border border-border bg-white p-4 shadow-card motion-reduce:animate-none">
                        <div className="h-3 w-2/3 rounded bg-slate-200" />
                        <div className="mt-4 h-7 w-1/3 rounded bg-slate-200" />
                    </div>
                ))}
            </div>
        );
    }

    if (status === "error") {
        return (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-4 text-center shadow-card" role="status">
                <p className="text-sm font-semibold text-slate-700">Deployment statistics not connected yet</p>
                <p className="mt-1 text-xs text-slate-500">Tagent will retry automatically.</p>
            </div>
        );
    }

    const total = deployments.length;
    const healthy = deployments.filter(d => d.ready === d.replicas && d.replicas > 0).length;
    const degraded = deployments.filter(d => d.ready < d.replicas && d.ready > 0).length;
    const rolloutsInProgress = deployments.filter(d => d.available < d.replicas).length;
    const riskScore = riskSummary?.overall_score || 0;
    const riskLevel = riskSummary?.overall_level || "low";
    const incidentExposure = riskSummary?.total_services_at_risk || 0;

    if (total === 0 && !riskSummary) {
        return (
            <div className="rounded-xl border border-border bg-white px-5 py-7 text-center shadow-card">
                <p className="text-sm font-semibold text-slate-900">No deployment statistics yet</p>
                <p className="mt-1 text-xs text-slate-500">Statistics will appear when deployments are discovered.</p>
            </div>
        );
    }

    return (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6">
            <StatCard label="Active Deployments" value={total > 0 ? String(total) : "—"} trend={total > 0 ? `across ${new Set(deployments.map(d => d.namespace)).size} namespaces` : ""} tone="success" />
            <StatCard label="Healthy Deployments" value={total > 0 ? String(healthy) : "—"} badge={total > 0 ? `${Math.round((healthy / total) * 100)}% of total` : ""} tone="success" />
            <StatCard label="Degraded Deployments" value={total > 0 ? String(degraded) : "—"} badge={total > 0 ? `${Math.round((degraded / total) * 100)}% of total` : ""} tone="warning" />
            <StatCard label="Rollouts In Progress" value={String(rolloutsInProgress)} trend={rolloutsInProgress > 0 ? "active now" : "all stable"} tone="info" />
            <StatCard label="AI Risk Score" value={riskSummary ? String(riskScore) : "—"} badge={`${riskLevel.charAt(0).toUpperCase()}${riskLevel.slice(1)} Risk`} tone={riskScore > 60 ? "danger" : riskScore > 30 ? "warning" : "success"} ring={riskScore} ringMax={100} />
            <StatCard label="Incident Exposure Score" value={String(incidentExposure)} badge={incidentExposure <= 3 ? "Low Exposure" : incidentExposure <= 7 ? "Medium" : "High Exposure"} tone="indigo" ring={Math.min(incidentExposure * 10, 100)} ringMax={100} />
        </div>
    );
}

function StatCard({ label, value, trend, badge, tone, ring, ringMax }: {
    label: string; value: string; trend?: string;
    badge?: string; tone: Tone; ring?: number; ringMax?: number;
}) {
    const r = 20;
    const circumference = 2 * Math.PI * r;
    const offset = ring !== undefined && ringMax ? circumference - (ring / ringMax) * circumference : 0;
    const styles = toneStyles[tone];

    return (
        <div className="relative overflow-hidden rounded-xl border border-border bg-white p-4 shadow-card transition-colors hover:border-slate-300">
            <div className={`absolute right-0 top-0 h-16 w-16 -translate-y-5 translate-x-5 rounded-full ${styles.tint}`} aria-hidden="true" />
            <p className="relative mb-2 text-xs font-medium text-slate-500">{label}</p>
            <div className="relative flex items-end justify-between gap-2">
                <div className="min-w-0">
                    <span className="font-mono text-2xl font-bold leading-none text-slate-900">{value}</span>
                    {trend && <p className={`mt-2 text-xs font-medium ${styles.text}`}>{trend}</p>}
                    {badge && <p className={`mt-2 text-xs font-semibold ${styles.text}`}>{badge}</p>}
                </div>
                {ring !== undefined && (
                    <svg width="44" height="44" viewBox="0 0 44 44" className="shrink-0" aria-hidden="true">
                        <circle cx="22" cy="22" r={r} fill="none" stroke="currentColor" strokeWidth="4" className="text-slate-200" />
                        <circle cx="22" cy="22" r={r} fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={offset} transform="rotate(-90 22 22)" className={styles.ring} />
                    </svg>
                )}
            </div>
        </div>
    );
}
