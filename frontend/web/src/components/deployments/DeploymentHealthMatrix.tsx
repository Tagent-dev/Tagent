"use client";

import { useEffect, useState } from "react";
import { getDeployments, DeploymentInfo } from "@/lib/api";

interface Deployment {
    name: string;
    env: string;
    namespace: string;
    healthScore: number;
    replicas: string;
    version: string;
    age: string;
    cpu: number;
    memory: number;
    restartTrend: "stable" | "rising" | "falling";
}

function mapDeploymentInfo(d: DeploymentInfo): Deployment {
    const healthScore = d.replicas > 0 ? Math.round((d.ready / d.replicas) * 100) : 0;
    return {
        name: d.name,
        env: "prod",
        namespace: d.namespace,
        healthScore,
        replicas: `${d.ready}/${d.replicas}`,
        version: "—",
        age: d.age,
        cpu: 0,
        memory: 0,
        restartTrend: "stable",
    };
}

const focusRing = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2";
const controlClass = `inline-flex h-8 items-center justify-center rounded-lg border border-border bg-white text-slate-500 shadow-sm transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 ${focusRing}`;
const menuClass = "absolute right-0 top-full z-30 mt-1 w-40 overflow-hidden rounded-lg border border-border bg-white py-1 shadow-lg";
const menuItemClass = `w-full px-3 py-2 text-left text-xs text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 ${focusRing}`;

export function DeploymentHealthMatrix() {
    const [deployments, setDeployments] = useState<Deployment[] | null>(null);
    const [namespace, setNamespace] = useState("all");
    const [nsOpen, setNsOpen] = useState(false);
    const [view, setView] = useState<"grid" | "list">("grid");
    const [filterOpen, setFilterOpen] = useState(false);
    const [healthFilter, setHealthFilter] = useState<"all" | "healthy" | "degraded" | "critical">("all");
    const [menuOpen, setMenuOpen] = useState(false);


    useEffect(() => {
        function fetchData() {
            getDeployments()
                .then((data) => setDeployments(data.map(mapDeploymentInfo)))
                .catch(() => setDeployments([]));
        }
        fetchData();
        const interval = setInterval(fetchData, 15000);
        return () => clearInterval(interval);
    }, []);

    const data = deployments ?? [];
    const namespaces = ["all", ...Array.from(new Set(data.map(d => d.namespace)))];
    const filtered = data.filter(d => {
        if (namespace !== "all" && d.namespace !== namespace) return false;
        if (healthFilter === "healthy" && d.healthScore < 90) return false;
        if (healthFilter === "degraded" && (d.healthScore >= 90 || d.healthScore < 60)) return false;
        if (healthFilter === "critical" && d.healthScore >= 60) return false;
        return true;
    });

    return (
        <div className="rounded-xl border border-border bg-white p-4 shadow-card sm:p-5">
            <div className="mb-3 flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                        <h3 className="text-sm font-semibold text-slate-900">Deployment Health Matrix</h3>
                        <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5">
                            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                            <span className="text-xs font-semibold text-emerald-700">Live</span>
                        </div>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">Real-time health, performance, and status of all deployments</p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <div className="relative min-w-0 flex-1 sm:flex-none">
                        <button onClick={() => { setNsOpen(o => !o); setFilterOpen(false); setMenuOpen(false); }} aria-expanded={nsOpen} className={`${controlClass} w-full justify-between gap-1 px-2.5 text-xs sm:w-auto`}>
                            <span className="max-w-32 truncate">{namespace === "all" ? "All Namespaces" : namespace}</span>
                            <svg width="9" height="9" viewBox="0 0 12 12" fill="none" className={`transition-transform ${nsOpen ? "rotate-180" : ""}`} aria-hidden="true"><path d="M2 4L6 8L10 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
                        </button>
                        {nsOpen && (
                            <div className={menuClass}>
                                {namespaces.map(ns => (
                                    <button key={ns} onClick={() => { setNamespace(ns); setNsOpen(false); }} className={`${menuItemClass} ${namespace === ns ? "bg-indigo-50 text-indigo-700" : ""}`}>{ns === "all" ? "All Namespaces" : ns}</button>
                                ))}
                            </div>
                        )}
                    </div>
                    <button onClick={() => setView(v => v === "grid" ? "list" : "grid")} title={view === "grid" ? "Switch to list" : "Switch to grid"} aria-label={view === "grid" ? "Switch to list view" : "Switch to grid view"} className={`${controlClass} w-8 ${view === "grid" ? "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100" : ""}`}>
                        {view === "grid" ? (
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="3" y="3" width="4" height="4" rx="1" /><rect x="10" y="3" width="4" height="4" rx="1" /><rect x="17" y="3" width="4" height="4" rx="1" /><rect x="3" y="10" width="4" height="4" rx="1" /><rect x="10" y="10" width="4" height="4" rx="1" /><rect x="17" y="10" width="4" height="4" rx="1" /><rect x="3" y="17" width="4" height="4" rx="1" /><rect x="10" y="17" width="4" height="4" rx="1" /><rect x="17" y="17" width="4" height="4" rx="1" /></svg>
                        ) : (
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><line x1="8" y1="6" x2="21" y2="6" /><line x1="8" y1="12" x2="21" y2="12" /><line x1="8" y1="18" x2="21" y2="18" /><line x1="3" y1="6" x2="3.01" y2="6" /><line x1="3" y1="12" x2="3.01" y2="12" /><line x1="3" y1="18" x2="3.01" y2="18" /></svg>
                        )}
                    </button>
                    <div className="relative">
                        <button onClick={() => { setFilterOpen(o => !o); setNsOpen(false); setMenuOpen(false); }} title="Filter by health" aria-label="Filter by health" aria-expanded={filterOpen} className={`${controlClass} w-8 ${healthFilter !== "all" ? "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100" : ""}`}>
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" /></svg>
                        </button>
                        {filterOpen && (
                            <div className={`${menuClass} w-36`}>
                                {(["all", "healthy", "degraded", "critical"] as const).map(f => (
                                    <button key={f} onClick={() => { setHealthFilter(f); setFilterOpen(false); }} className={`${menuItemClass} capitalize ${healthFilter === f ? "bg-indigo-50 text-indigo-700" : ""}`}>{f === "all" ? "All Health" : f}</button>
                                ))}
                            </div>
                        )}
                    </div>
                    <div className="relative">
                        <button onClick={() => { setMenuOpen(o => !o); setNsOpen(false); setFilterOpen(false); }} aria-label="More deployment actions" aria-expanded={menuOpen} className={`${controlClass} w-8`}>
                            <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><circle cx="3" cy="8" r="1.5" /><circle cx="8" cy="8" r="1.5" /><circle cx="13" cy="8" r="1.5" /></svg>
                        </button>
                        {menuOpen && (
                            <div className={menuClass}>
                                <button onClick={() => setMenuOpen(false)} className={menuItemClass}>Refresh data</button>
                                <button onClick={() => setMenuOpen(false)} className={menuItemClass}>Export as JSON</button>
                                <button onClick={() => { setNamespace("all"); setHealthFilter("all"); setMenuOpen(false); }} className={menuItemClass}>Reset filters</button>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {deployments === null && (
                <div className="flex min-h-36 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/70" role="status">
                    <div className="text-center">
                        <span className="mx-auto block h-5 w-5 animate-spin rounded-full border-2 border-slate-200 border-t-indigo-500" />
                        <p className="mt-2 text-xs text-slate-500">Loading deployment health…</p>
                    </div>
                </div>
            )}

            {deployments !== null && filtered.length === 0 && (
                <div className="flex min-h-36 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-4 text-center">
                    <div>
                        <p className="text-sm font-medium text-slate-900">No deployments match these filters</p>
                        <p className="mt-1 text-xs text-slate-500">Try another namespace or health status.</p>
                        <button onClick={() => { setNamespace("all"); setHealthFilter("all"); }} className={`mt-3 rounded-md px-2 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-50 hover:text-indigo-700 ${focusRing}`}>Clear filters</button>
                    </div>
                </div>
            )}

            {deployments !== null && filtered.length > 0 && view === "grid" && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    {filtered.map((d, i) => <DeploymentCard key={i} deployment={d} />)}
                </div>
            )}

            {deployments !== null && filtered.length > 0 && view === "list" && (
                <div className="overflow-x-auto rounded-lg border border-border">
                    <div className="min-w-[720px] divide-y divide-slate-200">
                        {filtered.map((d, i) => <DeploymentListRow key={i} deployment={d} />)}
                    </div>
                </div>
            )}
        </div>
    );
}

function scoreStyles(score: number) {
    if (score >= 90) return { stroke: "#059669", dot: "bg-emerald-500", text: "text-emerald-700" };
    if (score >= 70) return { stroke: "#d97706", dot: "bg-amber-500", text: "text-amber-700" };
    return { stroke: "#dc2626", dot: "bg-red-500", text: "text-red-700" };
}

function DeploymentCard({ deployment: d }: { deployment: Deployment }) {
    const score = scoreStyles(d.healthScore);
    const r = 22;
    const c = 2 * Math.PI * r;
    const offset = c - (d.healthScore / 100) * c;

    return (
        <div className="rounded-xl border border-border bg-white p-3 shadow-sm transition-colors hover:border-slate-300">
            <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${score.dot}`} />
                    <span className="truncate text-xs font-semibold text-slate-900">{d.name}</span>
                </div>
                <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-600">{d.env}</span>
            </div>
            <div className="mb-3 flex items-center gap-3">
                <div className="relative shrink-0">
                    <svg width="50" height="50" viewBox="0 0 50 50" aria-label={`Health score ${d.healthScore}`}>
                        <circle cx="25" cy="25" r={r} fill="none" stroke="#e2e8f0" strokeWidth="3.5" />
                        <circle cx="25" cy="25" r={r} fill="none" stroke={score.stroke} strokeWidth="3.5" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={offset} transform="rotate(-90 25 25)" />
                    </svg>
                    <div className="absolute inset-0 flex items-center justify-center"><span className={`font-mono text-xs font-bold ${score.text}`}>{d.healthScore}</span></div>
                </div>
                <div className="grid min-w-0 flex-1 grid-cols-3 gap-x-2 gap-y-1 text-xs">
                    <span className="text-slate-500">Replicas</span><span className="text-slate-500">Version</span><span className="text-slate-500">Age</span>
                    <span className="truncate font-mono font-semibold text-slate-900">{d.replicas}</span><span className="truncate font-mono font-semibold text-slate-900">{d.version}</span><span className="truncate font-mono font-semibold text-slate-900">{d.age}</span>
                </div>
            </div>
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-50 p-2 text-center">
                <div><p className="text-xs text-slate-500">CPU</p><p className="font-mono text-xs font-bold text-slate-900">{d.cpu}%</p></div>
                <div><p className="text-xs text-slate-500">Memory</p><p className="font-mono text-xs font-bold text-slate-900">{d.memory}%</p></div>
                <div><p className="text-xs text-slate-500">Restart</p><p className={`font-mono text-xs font-bold ${d.restartTrend === "stable" ? "text-emerald-600" : "text-amber-600"}`}>{d.restartTrend === "stable" ? "→" : "↗"}</p></div>
            </div>
        </div>
    );
}

function DeploymentListRow({ deployment: d }: { deployment: Deployment }) {
    const score = scoreStyles(d.healthScore);
    return (
        <div className="grid grid-cols-[minmax(160px,1.5fr)_minmax(100px,1fr)_50px_55px_55px_65px_70px_70px] items-center gap-3 bg-white px-3 py-2.5 transition-colors hover:bg-slate-50">
            <div className="flex min-w-0 items-center gap-2"><span className={`h-2 w-2 shrink-0 rounded-full ${score.dot}`} /><span className="truncate text-xs font-semibold text-slate-900">{d.name}</span></div>
            <span className="truncate font-mono text-xs text-slate-500">{d.namespace}</span>
            <span className={`font-mono text-xs font-bold ${score.text}`}>{d.healthScore}</span>
            <span className="font-mono text-xs text-slate-600">{d.replicas}</span>
            <span className="font-mono text-xs text-slate-600">{d.version}</span>
            <span className="font-mono text-xs text-slate-600">CPU {d.cpu}%</span>
            <span className="font-mono text-xs text-slate-600">MEM {d.memory}%</span>
            <span className={`font-mono text-xs ${d.restartTrend === "stable" ? "text-emerald-700" : "text-amber-700"}`}>{d.restartTrend}</span>
        </div>
    );
}