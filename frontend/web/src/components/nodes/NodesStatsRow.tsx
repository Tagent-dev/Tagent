"use client";

import { useEffect, useState } from "react";
import { getNodes, getClusterSummary, type NodeInfo, type ClusterSummary } from "@/lib/api";

export function NodesStatsRow() {
    const [nodes, setNodes] = useState<NodeInfo[]>([]);
    const [summary, setSummary] = useState<ClusterSummary | null>(null);

    useEffect(() => {
        async function load() {
            try {
                const [n, s] = await Promise.all([
                    getNodes().catch(() => []),
                    getClusterSummary().catch(() => null),
                ]);
                setNodes(n || []);
                setSummary(s);
            } catch { }
        }
        load();
        const interval = setInterval(load, 15000);
        return () => clearInterval(interval);
    }, []);

    const totalNodes = nodes.length;
    const readyNodes = nodes.filter(n => n.status === "Ready").length;
    const healthScore = totalNodes > 0 ? Math.round((readyNodes / totalNodes) * 100) : 0;
    const totalPods = summary?.total_pods || 0;
    const totalDeployments = summary?.total_deployments || 0;

    const cardClass = "relative overflow-hidden rounded-xl border border-border bg-white p-4 shadow-card transition-colors hover:border-indigo-200";

    return (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
            {/* Total Nodes */}
            <div className={cardClass} style={{ background: "radial-gradient(circle at 88% 20%, rgba(16,185,129,0.10), transparent 48%), #ffffff" }}>
                <p className="mb-2 text-xs font-medium text-slate-500">Total Nodes</p>
                <p className="text-3xl font-bold leading-none tracking-tight text-slate-900">{totalNodes}</p>
                <p className="mt-2 text-xs font-semibold text-emerald-600">{readyNodes} Ready</p>
            </div>

            {/* Cluster Health Score */}
            <div className={cardClass} style={{ background: "radial-gradient(circle at 88% 20%, rgba(59,130,246,0.09), transparent 48%), #ffffff" }}>
                <p className="mb-2 text-xs font-medium text-slate-500">Cluster Health Score</p>
                <div className="flex items-end gap-2">
                    <p className="text-3xl font-bold leading-none tracking-tight text-slate-900">{healthScore}</p>
                    <span className="mb-0.5 text-sm font-medium text-slate-500">/100</span>
                </div>
                <p className={`mt-2 text-xs font-semibold ${healthScore >= 80 ? "text-emerald-600" : healthScore >= 50 ? "text-amber-600" : "text-red-600"}`}>
                    ✓ {healthScore >= 80 ? "Excellent" : healthScore >= 50 ? "Degraded" : "Critical"}
                </p>
            </div>

            {/* Active Workloads */}
            <div className={cardClass} style={{ background: "radial-gradient(circle at 88% 20%, rgba(59,130,246,0.09), transparent 48%), #ffffff" }}>
                <p className="mb-2 text-xs font-medium text-slate-500">Active Workloads</p>
                <p className="text-3xl font-bold leading-none tracking-tight text-slate-900">{totalDeployments}</p>
                <p className="mt-2 text-xs font-semibold text-blue-600">{totalPods} pods total</p>
            </div>

            {/* Total Pods */}
            <div className={cardClass} style={{ background: "radial-gradient(circle at 88% 20%, rgba(99,102,241,0.09), transparent 48%), #ffffff" }}>
                <p className="mb-2 text-xs font-medium text-slate-500">Total Pods</p>
                <p className="text-3xl font-bold leading-none tracking-tight text-slate-900">{totalPods}</p>
                <p className="mt-2 text-xs font-semibold text-indigo-600">{summary?.running_pods || 0} running · {summary?.failed_pods || 0} failed</p>
            </div>

            {/* Infrastructure Status */}
            <div className={`${cardClass} sm:col-span-2 lg:col-span-4 xl:col-span-1`} style={{ background: "radial-gradient(circle at 88% 20%, rgba(245,158,11,0.08), transparent 48%), #ffffff" }}>
                <p className="mb-2 text-xs font-medium text-slate-500">Infrastructure Insight</p>
                <p className="text-xs leading-relaxed text-slate-900">
                    {summary?.failed_pods && summary.failed_pods > 0
                        ? `${summary.failed_pods} pods failing. AI recommends investigation.`
                        : "All systems operational. No anomalies detected."}
                </p>
                <p className="mt-2 text-xs text-slate-500">Based on live pod status from the discovery service.</p>
            </div>
        </div>
    );
}
