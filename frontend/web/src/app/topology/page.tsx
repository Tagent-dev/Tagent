"use client";

import { useEffect, useState } from "react";
import { getClusterState, type ClusterState } from "@/lib/api";
import { Loader2, WifiOff } from "lucide-react";

// Colors for different service types
const SERVICE_COLORS: Record<string, string> = {
    "ClusterIP": "#059669",
    "NodePort": "#2563eb",
    "LoadBalancer": "#7c3aed",
    "ExternalName": "#2861d5",
};

const STATUS_COLORS: Record<string, string> = {
    "Running": "#059669",
    "CrashLoopBackOff": "#dc2626",
    "Error": "#dc2626",
    "Pending": "#d97706",
    "OOMKilled": "#dc2626",
    "Ready": "#059669",
    "NotReady": "#dc2626",
};

export default function TopologyPage() {
    const [data, setData] = useState<ClusterState | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        async function load() {
            try {
                const state = await getClusterState();
                setData(state);
                setError(null);
            } catch (e: any) {
                setError(e.message);
            } finally {
                setLoading(false);
            }
        }
        load();
        const interval = setInterval(load, 15000);
        return () => clearInterval(interval);
    }, []);

    if (loading) {
        return (
            <div className="flex min-h-[420px] flex-1 items-center justify-center bg-background">
                <div className="flex items-center gap-2 rounded-xl border border-border bg-white px-4 py-3 text-sm text-slate-600 shadow-card" role="status">
                    <Loader2 className="h-5 w-5 animate-spin text-indigo-600" aria-hidden="true" />
                    <span>Loading topology...</span>
                </div>
            </div>
        );
    }

    if (!data) {
        return (
            <div className="flex min-h-[420px] flex-1 items-center justify-center bg-background p-6">
                <div className="flex max-w-md items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 shadow-card" role="alert">
                    <WifiOff className="h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
                    <span>{error || "No cluster data"}</span>
                </div>
            </div>
        );
    }

    // Build topology data from real cluster state
    const nodes = data.nodes || [];
    const pods = data.pods || [];
    const services = data.services || [];
    const deployments = data.deployments || [];
    const namespaces = data.namespaces || [];

    // Group pods by deployment/service name (strip random suffix)
    const serviceGroups: Record<string, { name: string; namespace: string; podCount: number; status: string; type: string }> = {};

    for (const dep of deployments) {
        serviceGroups[`${dep.namespace}/${dep.name}`] = {
            name: dep.name,
            namespace: dep.namespace,
            podCount: dep.replicas,
            status: dep.ready === dep.replicas ? "healthy" : dep.ready > 0 ? "degraded" : "critical",
            type: "deployment",
        };
    }

    for (const svc of services) {
        const key = `${svc.namespace}/${svc.name}`;
        if (!serviceGroups[key]) {
            serviceGroups[key] = {
                name: svc.name,
                namespace: svc.namespace,
                podCount: 0,
                status: "healthy",
                type: svc.type,
            };
        }
    }

    const groupList = Object.values(serviceGroups);

    return (
        <main className="flex min-h-0 flex-1 flex-col overflow-hidden bg-background text-slate-900">
            {/* Header */}
            <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border bg-white px-4 py-3 sm:px-5">
                <div className="flex items-center gap-3">
                    <h2 className="page-heading">Service Graph</h2>
                    <span className="flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 motion-safe:animate-pulse" />
                        <span className="text-xs font-semibold text-emerald-700">Live</span>
                    </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                    <span><strong className="font-semibold text-slate-700">{nodes.length}</strong> Nodes</span>
                    <span><strong className="font-semibold text-slate-700">{pods.length}</strong> Pods</span>
                    <span><strong className="font-semibold text-slate-700">{services.length}</strong> Services</span>
                    <span><strong className="font-semibold text-slate-700">{deployments.length}</strong> Deployments</span>
                </div>
            </header>

            {/* Topology Visualization */}
            <div className="flex-1 overflow-auto p-3 sm:p-5">
                {/* Visual graph area */}
                <div className="relative min-h-[600px] min-w-[720px] overflow-hidden rounded-xl border border-border bg-white shadow-card" style={{
                    background: "radial-gradient(ellipse 75% 55% at 50% 44%, rgba(99,102,241,0.10) 0%, rgba(238,242,255,0.55) 42%, transparent 72%), linear-gradient(180deg, #ffffff 0%, #f8fafc 100%)"
                }}>
                    {/* Node layer (top) */}
                    <div className="absolute top-6 left-0 right-0 flex justify-center gap-4 px-8">
                        {nodes.map((node, i) => {
                            const nodePods = pods.filter(p => p.node === node.name);
                            const failing = nodePods.filter(p => p.status !== "Running" && p.status !== "Succeeded" && p.status !== "Completed").length;
                            return (
                                <div key={node.name} className="flex flex-col items-center group">
                                    <div className={`flex h-14 w-14 items-center justify-center rounded-xl border-2 bg-white shadow-sm transition-transform motion-safe:group-hover:scale-105 ${node.status === "Ready" ? "border-emerald-400" : "border-red-400"}`}>
                                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={node.status === "Ready" ? "#059669" : "#dc2626"} strokeWidth="1.5" aria-hidden="true">
                                            <rect x="2" y="3" width="20" height="14" rx="2" />
                                            <line x1="8" y1="21" x2="16" y2="21" />
                                            <line x1="12" y1="17" x2="12" y2="21" />
                                        </svg>
                                    </div>
                                    <span className="mt-1.5 max-w-[100px] truncate font-mono text-xs font-medium text-slate-800">{node.name.replace("ip-", "")}</span>
                                    <span className={`text-xs ${failing > 0 ? "text-red-600" : "text-slate-500"}`}>{nodePods.length} pods{failing > 0 ? ` · ${failing} failing` : ""}</span>
                                </div>
                            );
                        })}
                    </div>

                    {/* Service/Deployment layer (middle) */}
                    <div className="absolute top-[140px] left-0 right-0 px-8">
                        <div className="flex flex-wrap justify-center gap-3">
                            {groupList.slice(0, 24).map((svc, i) => {
                                const color = svc.status === "healthy" ? "#059669" : svc.status === "degraded" ? "#d97706" : "#dc2626";
                                return (
                                    <div key={`${svc.namespace}/${svc.name}`} className="group flex flex-col items-center">
                                        <div className="flex h-12 w-12 items-center justify-center rounded-lg border bg-white shadow-sm transition-transform motion-safe:group-hover:scale-105"
                                            style={{ borderColor: color, backgroundColor: `${color}0D` }}>
                                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.5" aria-hidden="true">
                                                <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5" />
                                            </svg>
                                        </div>
                                        <span className="mt-1 max-w-[80px] truncate font-mono text-xs font-medium text-slate-800">{svc.name}</span>
                                        <span className="text-xs text-slate-500">{svc.podCount} pods</span>
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    {/* Namespace layer (bottom) */}
                    <div className="absolute bottom-6 left-0 right-0 flex justify-center gap-3 px-8">
                        {namespaces.slice(0, 8).map(ns => {
                            const nsPods = pods.filter(p => p.namespace === ns);
                            return (
                                <div key={ns} className="rounded-lg border border-indigo-100 bg-white/90 px-3 py-2 text-center shadow-sm">
                                    <span className="font-mono text-xs font-medium text-indigo-700">{ns}</span>
                                    <span className="block text-xs text-slate-500">{nsPods.length} pods</span>
                                </div>
                            );
                        })}
                    </div>

                    {/* Connection lines (SVG) */}
                    <svg className="absolute inset-0 w-full h-full pointer-events-none" style={{ zIndex: 0 }}>
                        <defs>
                            <linearGradient id="line-green" x1="0%" y1="0%" x2="0%" y2="100%">
                                <stop offset="0%" stopColor="#059669" stopOpacity="0.6" />
                                <stop offset="100%" stopColor="#059669" stopOpacity="0.1" />
                            </linearGradient>
                            <linearGradient id="line-blue" x1="0%" y1="0%" x2="0%" y2="100%">
                                <stop offset="0%" stopColor="#2861d5" stopOpacity="0.5" />
                                <stop offset="100%" stopColor="#2861d5" stopOpacity="0.1" />
                            </linearGradient>
                        </defs>
                        {/* Animated orbital paths */}
                        <ellipse cx="50%" cy="45%" rx="35%" ry="25%" fill="none" stroke="#638fe8" strokeWidth="0.75" strokeOpacity="0.35" strokeDasharray="4 6" />
                        <ellipse cx="50%" cy="45%" rx="25%" ry="18%" fill="none" stroke="#94a3b8" strokeWidth="0.75" strokeOpacity="0.3" strokeDasharray="3 5" />
                        {/* Animated dot on path */}
                        <circle r="2.5" fill="#4275dd" opacity="0.8">
                            <animateMotion dur="8s" repeatCount="indefinite" path="M 400,270 m -200,0 a 200,150 0 1,0 400,0 a 200,150 0 1,0 -400,0" />
                        </circle>
                        <circle r="2" fill="#059669" opacity="0.7">
                            <animateMotion dur="6s" repeatCount="indefinite" path="M 400,270 m -150,0 a 150,108 0 1,1 300,0 a 150,108 0 1,1 -300,0" />
                        </circle>
                    </svg>

                    {/* Legend */}
                    <div className="absolute bottom-6 left-6 space-y-1.5 rounded-lg border border-slate-200 bg-white/90 p-2 shadow-sm backdrop-blur-sm">
                        <div className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /><span className="text-xs text-slate-600">Healthy</span></div>
                        <div className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-amber-500" /><span className="text-xs text-slate-600">Degraded</span></div>
                        <div className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-red-500" /><span className="text-xs text-slate-600">Critical</span></div>
                    </div>

                    {/* Stats overlay */}
                    <div className="absolute bottom-6 right-6 flex flex-wrap items-center gap-4 rounded-lg border border-slate-200 bg-white/90 px-3 py-2 font-mono text-xs shadow-sm backdrop-blur-sm">
                        <span className="text-slate-600">Pods <span className="font-semibold text-emerald-600">{pods.filter(p => p.status === "Running").length}</span>/{pods.length}</span>
                        <span className="text-slate-600">Services <span className="font-semibold text-indigo-600">{services.length}</span></span>
                        <span className="text-slate-600">Failing <span className="font-semibold text-red-600">{pods.filter(p => p.status !== "Running" && p.status !== "Succeeded" && p.status !== "Completed").length}</span></span>
                    </div>
                </div>
            </div>
        </main>
    );
}
