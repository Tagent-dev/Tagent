"use client";

import { useEffect, useState } from "react";
import { getServices, getDeployments, type ServiceInfo, type DeploymentInfo } from "@/lib/api";

interface DepNode {
    id: string;
    label: string;
    version: string;
    status: "healthy" | "warning" | "critical" | "unknown";
    top: string;
    left: string;
}

const STATUS_STYLES = {
    healthy: { border: "border-emerald-300", bg: "bg-emerald-50/90", icon: "text-emerald-600", text: "text-emerald-700", stroke: "#059669" },
    warning: { border: "border-amber-300", bg: "bg-amber-50/90", icon: "text-amber-600", text: "text-amber-700", stroke: "#d97706" },
    critical: { border: "border-red-300", bg: "bg-red-50/90", icon: "text-red-600", text: "text-red-700", stroke: "#dc2626" },
    unknown: { border: "border-slate-300", bg: "bg-slate-50/90", icon: "text-slate-500", text: "text-slate-600", stroke: "#64748b" },
} as const;

function buildDepNodes(deployments: DeploymentInfo[], services: ServiceInfo[]): DepNode[] {
    const items = deployments.length > 0 ? deployments : services.map(s => ({ name: s.name, namespace: s.namespace, replicas: 1, ready: 1, available: 1, age: "" }));
    if (items.length === 0) return [];

    const positions = [
        { top: "10%", left: "20%" }, { top: "32%", left: "12%" }, { top: "58%", left: "8%" },
        { top: "58%", left: "48%" }, { top: "82%", left: "22%" }, { top: "10%", left: "55%" },
        { top: "32%", left: "60%" }, { top: "82%", left: "55%" },
    ];

    return items.slice(0, 8).map((d, i) => ({
        id: d.name,
        label: d.name,
        version: d.age || "—",
        status: d.ready === d.replicas ? "healthy" : d.ready === 0 ? "critical" : "warning",
        top: positions[i % positions.length].top,
        left: positions[i % positions.length].left,
    }));
}


export function DependencyImpactMap() {
    const [nodes, setNodes] = useState<DepNode[]>([]);

    useEffect(() => {
        async function load() {
            try {
                const [deployments, services] = await Promise.all([
                    getDeployments().catch(() => []),
                    getServices().catch(() => []),
                ]);
                const built = buildDepNodes(deployments || [], services || []);
                setNodes(built);
            } catch { }
        }
        load();
        const interval = setInterval(load, 15000);
        return () => clearInterval(interval);
    }, []);

    return (
        <div className="flex flex-col overflow-hidden rounded-xl border border-border bg-white shadow-card">
            <div className="flex flex-wrap items-center gap-2.5 border-b border-border px-4 py-3 sm:px-5">
                <h3 className="text-sm font-semibold text-slate-900">Dependency Impact Map</h3>
                <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                    <span className="text-xs font-semibold text-emerald-700">Live</span>
                </div>
            </div>

            {nodes.length === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center">
                    <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-indigo-100 bg-indigo-50">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#4275dd" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <circle cx="6" cy="6" r="2.5" /><circle cx="18" cy="6" r="2.5" /><circle cx="12" cy="18" r="2.5" />
                            <line x1="7.8" y1="7.8" x2="10.8" y2="15.8" /><line x1="16.2" y1="7.8" x2="13.2" y2="15.8" />
                        </svg>
                    </div>
                    <p className="text-sm font-medium text-slate-900">No dependency data yet</p>
                    <p className="mt-1 max-w-sm text-xs text-slate-500">Services and deployments will appear here once Tagent discovers them in your cluster.</p>
                </div>
            ) : (
                <div className="relative min-h-[380px] flex-1 overflow-hidden bg-[radial-gradient(ellipse_at_center,_rgba(99,102,241,0.08),_transparent_65%),linear-gradient(180deg,_#ffffff_0%,_#f8fafc_100%)]">
                    <div className="relative h-full min-h-[380px]">
                        <svg className="pointer-events-none absolute inset-0 z-[1] h-full w-full" preserveAspectRatio="none" aria-hidden="true">
                            <ellipse cx="50%" cy="50%" rx="35%" ry="40%" fill="none" stroke="#bfd5fb" strokeWidth="1" strokeDasharray="4 6" />
                            {[
                                { x1: "32%", y1: "18%", x2: "24%", y2: "40%" },
                                { x1: "32%", y1: "18%", x2: "60%", y2: "66%" },
                                { x1: "24%", y1: "40%", x2: "20%", y2: "66%" },
                                { x1: "24%", y1: "40%", x2: "60%", y2: "66%" },
                                { x1: "20%", y1: "66%", x2: "34%", y2: "90%" },
                                { x1: "60%", y1: "66%", x2: "34%", y2: "90%" },
                            ].slice(0, Math.max(0, nodes.length - 1)).map((line, i) => (
                                <line key={i} {...line} stroke="#638fe8" strokeWidth="1.5" strokeOpacity="0.55" className="wi-flow-medium" />
                            ))}
                        </svg>

                        {nodes.map(node => (
                            <div key={node.id} className="absolute z-10" style={{ top: node.top, left: node.left }}>
                                <NodePill node={node} />
                            </div>
                        ))}

                        <div className="absolute right-4 top-4 z-20 rounded-lg border border-border bg-white/95 p-2.5 shadow-sm backdrop-blur-sm">
                            {([
                                ["bg-emerald-500", "Healthy"], ["bg-amber-500", "Warning"],
                                ["bg-red-500", "Critical"], ["bg-slate-400", "Unknown"],
                            ] as const).map(([color, label]) => (
                                <div key={label} className="flex items-center gap-2 py-0.5">
                                    <span className={`h-2 w-2 rounded-full ${color}`} />
                                    <span className="text-xs text-slate-500">{label}</span>
                                </div>
                            ))}
                        </div>

                        <div className="absolute bottom-4 right-4 z-20 rounded-lg border border-border bg-white/95 p-2.5 shadow-sm backdrop-blur-sm">
                            <p className="mb-1.5 text-xs font-semibold text-slate-900">Traffic Flow</p>
                            <div className="flex items-center gap-2">
                                <span className="text-xs text-slate-500">Low</span>
                                <div className="h-1.5 w-20 rounded-full bg-gradient-to-r from-blue-500 via-indigo-500 to-red-500" />
                                <span className="text-xs text-slate-500">High</span>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

function NodePill({ node }: { node: DepNode }) {
    const style = STATUS_STYLES[node.status];

    return (
        <div className={`flex items-center gap-2.5 rounded-full border px-3 py-2 shadow-sm backdrop-blur-md transition-transform hover:scale-[1.02] ${style.border} ${style.bg}`}>
            <div className={`flex h-8 w-8 shrink-0 items-center justify-center ${style.icon}`}>
                <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true">
                    <polygon points="16,2 28,9 28,23 16,30 4,23 4,9" fill="white" stroke="currentColor" strokeWidth="1.5" />
                    <g transform="translate(16, 16)">
                        <path d="M0,-6 L6,-3 L0,0 L-6,-3 Z" fill="currentColor" fillOpacity="0.45" stroke="currentColor" strokeWidth="0.6" strokeLinejoin="round" />
                        <path d="M-6,-3 L0,0 L0,6 L-6,3 Z" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="0.6" strokeLinejoin="round" />
                        <path d="M6,-3 L0,0 L0,6 L6,3 Z" fill="currentColor" fillOpacity="0.3" stroke="currentColor" strokeWidth="0.6" strokeLinejoin="round" />
                    </g>
                </svg>
            </div>
            <div className="min-w-0">
                <p className="max-w-32 truncate text-xs font-semibold leading-tight text-slate-900">{node.label}</p>
                <p className={`text-xs font-mono ${style.text}`}>{node.version}</p>
            </div>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={style.stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="ml-1 shrink-0 opacity-70" aria-hidden="true">
                <line x1="5" y1="12" x2="19" y2="12" />
                <polyline points="12 5 19 12 12 19" />
            </svg>
        </div>
    );
}