"use client";

import { useEffect, useState } from "react";
import { getFleetClusters, type ClusterRegistration } from "@/lib/api";

// ─── Cluster Fleet Map (glass cards + orbital connections) ───────────────────

interface ClusterCard {
    id: string;
    name: string;
    env: string;
    healthScore: number;
    status: "healthy" | "warning" | "critical";
    workloads: number;
    cpu: number;
    memory: number;
    // Position (% based for responsive)
    top: string;
    left: string;
}

// Positions for clusters (cycle through predefined positions)
const POSITIONS = [
    { top: "5%", left: "32%" },
    { top: "28%", left: "2%" },
    { top: "28%", left: "65%" },
    { top: "62%", left: "28%" },
    { top: "55%", left: "60%" },
    { top: "10%", left: "5%" },
    { top: "68%", left: "5%" },
    { top: "10%", left: "70%" },
];

function mapApiToCard(c: ClusterRegistration, idx: number): ClusterCard {
    const pos = POSITIONS[idx % POSITIONS.length];
    let status: "healthy" | "warning" | "critical" = "healthy";
    if (c.health_score < 50) status = "critical";
    else if (c.health_score < 80) status = "warning";

    return {
        id: c.id,
        name: c.name,
        env: c.region || c.environment,
        healthScore: c.health_score,
        status,
        workloads: c.workloads,
        cpu: c.cpu_percent,
        memory: c.memory_percent,
        top: pos.top,
        left: pos.left,
    };
}

const FALLBACK_CLUSTERS: ClusterCard[] = [];

const STATUS_ICON: Record<string, { bg: string; border: string; icon: string }> = {
    healthy: { bg: "#ecfdf5", border: "#059669", icon: "check" },
    warning: { bg: "#fffbeb", border: "#d97706", icon: "warning" },
    critical: { bg: "#fef2f2", border: "#dc2626", icon: "x" },
};

export function ClusterFleetMap() {
    const [hovered, setHovered] = useState<string | null>(null);
    const [clusters, setClusters] = useState<ClusterCard[]>([]);

    useEffect(() => {
        async function load() {
            try {
                const data = await getFleetClusters();
                if (data.clusters && data.clusters.length > 0) {
                    setClusters(data.clusters.map((c, i) => mapApiToCard(c, i)));
                }
            } catch { }
        }
        load();
        const interval = setInterval(load, 15000);
        return () => clearInterval(interval);
    }, []);

    return (
        <section className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-white shadow-card" aria-labelledby="fleet-map-title">
            <div className="flex flex-col gap-3 border-b border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2.5">
                    <h3 id="fleet-map-title" className="text-sm font-semibold text-slate-900">Cluster Fleet Map</h3>
                    <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5">
                        <span className="wi-live-pulse h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        <span className="text-xs font-semibold text-emerald-700">Live</span>
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-slate-500">View:</span>
                    <span className="text-xs font-medium text-slate-900">Intelligence ▾</span>
                    <div className="ml-auto flex items-center gap-1 sm:ml-2">
                        {["list", "filter", "expand"].map((icon, i) => (
                            <button key={i} aria-label={`${icon} cluster map`} className="flex h-8 w-8 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    {icon === "list" && <><line x1="8" y1="6" x2="21" y2="6" /><line x1="8" y1="12" x2="21" y2="12" /><line x1="8" y1="18" x2="21" y2="18" /><line x1="3" y1="6" x2="3.01" y2="6" /><line x1="3" y1="12" x2="3.01" y2="12" /><line x1="3" y1="18" x2="3.01" y2="18" /></>}
                                    {icon === "filter" && <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />}
                                    {icon === "expand" && <><polyline points="15 3 21 3 21 9" /><polyline points="9 21 3 21 3 15" /><line x1="21" y1="3" x2="14" y2="10" /><line x1="3" y1="21" x2="10" y2="14" /></>}
                                </svg>
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            <div className="border-b border-border px-4 py-2">
                <p className="text-xs text-slate-500">Real-time cluster relationships and operational health</p>
            </div>

            <div
                className="relative min-h-[540px] w-full flex-1 overflow-auto sm:min-h-[480px]"
                style={{
                    background: `
                        radial-gradient(ellipse 80% 60% at 50% 50%, rgba(99, 102, 241, 0.10) 0%, transparent 70%),
                        radial-gradient(ellipse 50% 40% at 20% 30%, rgba(59, 130, 246, 0.08) 0%, transparent 55%),
                        radial-gradient(ellipse 50% 40% at 80% 70%, rgba(100, 116, 139, 0.08) 0%, transparent 55%),
                        linear-gradient(180deg, #ffffff 0%, #f8fafc 52%, #f1f5f9 100%)
                    `,
                }}
            >
                <div className="relative min-h-[540px] min-w-[720px] sm:min-h-[480px] sm:min-w-0">
                    <WorldMapDots />

                    <svg className="pointer-events-none absolute inset-0 z-[1] h-full w-full" preserveAspectRatio="none" aria-hidden="true">
                        <ellipse cx="50%" cy="50%" rx="38%" ry="32%" fill="none" stroke="#4275dd" strokeWidth="1" strokeOpacity="0.3" strokeDasharray="4 6" />
                        <ellipse cx="50%" cy="50%" rx="28%" ry="22%" fill="none" stroke="#64748b" strokeWidth="0.8" strokeOpacity="0.24" strokeDasharray="3 5" />
                        <circle r="3" fill="#4275dd" opacity="0.85">
                            <animateMotion dur="8s" repeatCount="indefinite" path="M 50,50 m -38,0 a 38,32 0 1,0 76,0 a 38,32 0 1,0 -76,0" />
                        </circle>
                        <circle r="2.5" fill="#059669" opacity="0.8">
                            <animateMotion dur="6s" repeatCount="indefinite" path="M 50,50 m -28,0 a 28,22 0 1,1 56,0 a 28,22 0 1,1 -56,0" />
                        </circle>
                        <circle r="2" fill="#d97706" opacity="0.75">
                            <animateMotion dur="10s" repeatCount="indefinite" path="M 50,50 m -38,0 a 38,32 0 1,0 76,0 a 38,32 0 1,0 -76,0" begin="4s" />
                        </circle>
                        {Array.from({ length: 20 }, (_, i) => {
                            const seed1 = (i * 7919 + 104729) % 100;
                            const seed2 = (i * 3571 + 88379) % 100;
                            return <circle key={i} cx={`${10 + seed1 * 0.8}%`} cy={`${10 + seed2 * 0.8}%`} r="1.5" fill="#4275dd" opacity="0.3" className="wi-live-pulse" style={{ animationDelay: `${i * 0.3}s` }} />;
                        })}
                    </svg>

                    {clusters.map(cluster => (
                        <div
                            key={cluster.id}
                            className="absolute z-10"
                            style={{ top: cluster.top, left: cluster.left }}
                            onMouseEnter={() => setHovered(cluster.id)}
                            onMouseLeave={() => setHovered(null)}
                        >
                            <ClusterCardComponent cluster={cluster} highlighted={hovered === cluster.id} />
                        </div>
                    ))}

                    {clusters.length === 0 && (
                        <div className="absolute inset-0 z-10 flex items-center justify-center px-6">
                            <div className="rounded-xl border border-dashed border-slate-300 bg-white/90 px-6 py-8 text-center shadow-sm backdrop-blur-sm">
                                <p className="text-sm font-semibold text-slate-900">No clusters connected</p>
                                <p className="mt-1 text-xs text-slate-500">Fleet topology will appear here when cluster data is available.</p>
                            </div>
                        </div>
                    )}

                    <div className="absolute bottom-4 left-4 z-20 rounded-lg border border-slate-200 bg-white/90 p-3 shadow-sm backdrop-blur-sm">
                        <p className="mb-2 text-xs font-semibold text-slate-900">Health Status</p>
                        <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                            {[{ c: "#059669", l: "Healthy" }, { c: "#d97706", l: "Warning" }, { c: "#dc2626", l: "Critical" }, { c: "#64748b", l: "Unknown" }].map(i => (
                                <div key={i.l} className="flex items-center gap-1.5">
                                    <span className="h-2 w-2 rounded-full" style={{ background: i.c }} />
                                    <span className="text-xs text-slate-500">{i.l}</span>
                                </div>
                            ))}
                        </div>
                        <div className="mt-3 flex items-center gap-2 border-t border-slate-100 pt-2">
                            <span className="text-xs text-slate-500">Traffic</span>
                            <div className="h-1.5 w-14 rounded-full bg-gradient-to-r from-blue-500 via-indigo-500 to-red-500" />
                            <span className="text-xs text-slate-500">Low–High</span>
                        </div>
                    </div>

                    <div className="absolute bottom-4 right-4 z-20 flex items-center gap-1 rounded-lg border border-slate-200 bg-white/90 p-1 shadow-sm backdrop-blur-sm">
                        <CtrlBtn label="Zoom in">+</CtrlBtn>
                        <CtrlBtn label="Zoom out">−</CtrlBtn>
                        <CtrlBtn label="Map settings">
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4" />
                            </svg>
                        </CtrlBtn>
                    </div>
                </div>
            </div>
        </section>
    );
}

// ─── Cluster Card Component ──────────────────────────────────────────────────

function ClusterCardComponent({ cluster, highlighted }: { cluster: ClusterCard; highlighted: boolean }) {
    const borderColor = cluster.status === "healthy" ? "#059669" : cluster.status === "warning" ? "#d97706" : "#dc2626";

    return (
        <div
            className={`w-[200px] rounded-xl border bg-white/95 p-3 backdrop-blur-md transition-all duration-200 ${highlighted ? "scale-[1.03] shadow-lg" : "shadow-sm"}`}
            style={{ borderColor: highlighted ? borderColor : "#e2e8f0" }}
        >
            <div className="mb-2 flex items-center justify-between">
                <StatusBadge status={cluster.status} />
                <StatusBadge status={cluster.status} small />
            </div>

            <p className="text-center text-xs font-bold text-slate-900">{cluster.name}</p>
            <p className="mb-2 text-center text-xs font-semibold" style={{ color: borderColor }}>{cluster.env}</p>

            <div className="mb-2 text-center">
                <span className="font-mono text-[28px] font-bold leading-none text-slate-900">{cluster.healthScore}</span>
                <span className="ml-1 text-xs text-slate-500">Health Score</span>
            </div>

            <div className="grid grid-cols-3 gap-1 border-t border-slate-100 pt-2 text-center">
                <div>
                    <p className="font-mono text-xs font-bold text-slate-900">{cluster.workloads}</p>
                    <p className="text-xs text-slate-500">Workloads</p>
                </div>
                <div>
                    <p className="font-mono text-xs font-bold text-slate-900">{cluster.cpu}%</p>
                    <p className="text-xs text-slate-500">CPU</p>
                </div>
                <div>
                    <p className="font-mono text-xs font-bold text-slate-900">{cluster.memory}%</p>
                    <p className="text-xs text-slate-500">Memory</p>
                </div>
            </div>

            <div className="mt-2 h-5">
                <svg width="100%" height="20" viewBox="0 0 180 20" preserveAspectRatio="none" aria-hidden="true">
                    <line x1="0" x2="180" y1="19" y2="19" stroke="#e2e8f0" />
                    <polyline
                        points="0,14 12,12 24,15 36,10 48,13 60,8 72,11 84,6 96,9 108,4 120,7 132,3 144,6 156,2 168,5 180,3"
                        fill="none"
                        stroke={borderColor}
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        opacity="0.8"
                    />
                </svg>
            </div>
        </div>
    );
}

function StatusBadge({ status, small }: { status: string; small?: boolean }) {
    const s = STATUS_ICON[status];
    const size = small ? 18 : 22;
    return (
        <div
            className="rounded-full flex items-center justify-center"
            style={{ width: size, height: size, background: s.bg, border: `1.5px solid ${s.border}` }}
        >
            {s.icon === "check" && (
                <svg width={size - 8} height={size - 8} viewBox="0 0 24 24" fill="none" stroke={s.border} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                </svg>
            )}
            {s.icon === "warning" && (
                <svg width={size - 8} height={size - 8} viewBox="0 0 24 24" fill="none" stroke={s.border} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                    <line x1="12" y1="9" x2="12" y2="13" />
                    <line x1="12" y1="17" x2="12.01" y2="17" />
                </svg>
            )}
            {s.icon === "x" && (
                <svg width={size - 8} height={size - 8} viewBox="0 0 24 24" fill="none" stroke={s.border} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                </svg>
            )}
        </div>
    );
}

function CtrlBtn({ children, label }: { children: React.ReactNode; label: string }) {
    return <button aria-label={label} className="flex h-8 w-8 items-center justify-center rounded-md text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-1">{children}</button>;
}

// ─── World Map Dots (subtle background) ──────────────────────────────────────

function WorldMapDots() {
    // Deterministic scattered dots simulating a world map outline
    const dots = Array.from({ length: 150 }, (_, i) => {
        const s1 = (i * 9301 + 49297) % 233280 / 233280;
        const s2 = (i * 1103 + 12345) % 65536 / 65536;
        const s3 = (i * 8121 + 28411) % 134456 / 134456;
        return { x: s1 * 100, y: s2 * 100, size: s3 * 1.5 + 0.5, opacity: s3 * 0.3 + 0.1 };
    });

    return (
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
            {dots.map((d, i) => (
                <div
                    key={i}
                    className="absolute rounded-full"
                    style={{
                        left: `${d.x}%`,
                        top: `${d.y}%`,
                        width: `${d.size}px`,
                        height: `${d.size}px`,
                        backgroundColor: i % 8 === 0 ? "#4275dd" : i % 5 === 0 ? "#94a3b8" : "#cbd5e1",
                        opacity: d.opacity,
                    }}
                />
            ))}
        </div>
    );
}
