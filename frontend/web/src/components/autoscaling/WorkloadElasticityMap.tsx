"use client";

import { useEffect, useState } from "react";
import { getAutoscaling } from "@/lib/api";

// ─── Workload Elasticity Map (space background + double-ring circles) ────────

// Demo data removed: real values come from the API.
const FALLBACK_NODES: Array<{ label: string; ratio: string; pressure: string; x: number; y: number; color: string; ringColor: string; r: number }> = [];

const FALLBACK_EDGES: number[][] = [];

function derivePressure(current: number, max: number): "Low" | "Medium" | "High" {
    const ratio = current / max;
    if (ratio >= 0.8) return "High";
    if (ratio >= 0.5) return "Medium";
    return "Low";
}

function pressureColor(pressure: string) {
    if (pressure === "High") return "#dc2626";
    if (pressure === "Medium") return "#d97706";
    return "#2861d5";
}

const NODE_POSITIONS = [
    { x: 320, y: 80, r: 42 },
    { x: 120, y: 200, r: 38 },
    { x: 320, y: 240, r: 52 },
    { x: 540, y: 160, r: 40 },
    { x: 140, y: 380, r: 36 },
    { x: 340, y: 420, r: 36 },
    { x: 540, y: 340, r: 40 },
];

export function WorkloadElasticityMap() {
    const [nodes, setNodes] = useState<typeof FALLBACK_NODES>([]);
    const [edges] = useState<number[][]>([]);

    useEffect(() => {
        let active = true;
        const fetchData = () => {
            getAutoscaling()
                .then((data) => {
                    if (!active) return;
                    const mapped = data.hpas.slice(0, 7).map((hpa, i) => {
                        const pos = NODE_POSITIONS[i] || NODE_POSITIONS[0];
                        const pressure = derivePressure(hpa.current, hpa.max);
                        const color = pressureColor(pressure);
                        return {
                            label: hpa.name,
                            ratio: `${hpa.current} / ${hpa.max}`,
                            pressure,
                            x: pos.x,
                            y: pos.y,
                            color,
                            ringColor: color,
                            r: pos.r,
                        };
                    });
                    if (mapped.length > 0) setNodes(mapped);
                })
                .catch(() => { });
        };
        fetchData();
        const interval = setInterval(fetchData, 15_000);
        return () => { active = false; clearInterval(interval); };
    }, []);
    return (
        <section className="relative overflow-hidden rounded-xl border border-border bg-white p-4 shadow-card sm:p-5">
            {/* Header */}
            <div className="relative z-10 mb-2 flex items-center gap-2">
                <h3 className="text-sm font-semibold text-slate-900">Workload Elasticity Map</h3>
                <span className="flex h-4 w-4 items-center justify-center rounded-full border border-slate-200 text-xs text-slate-500" title="Current replicas compared with maximum capacity">?</span>
            </div>

            {/* Legend */}
            <div className="relative z-10 mb-3 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-blue-500" /> Low Pressure</span>
                <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Medium</span>
                <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-red-500" /> High Pressure</span>
            </div>

            {/* Canvas with space background */}
            <div
                className="relative h-[320px] overflow-hidden rounded-lg border border-slate-200 sm:h-[380px]"
                style={{
                    background: `
                        radial-gradient(ellipse 80% 70% at 50% 50%, rgba(99, 102, 241, 0.10) 0%, transparent 70%),
                        radial-gradient(ellipse 50% 40% at 20% 30%, rgba(59, 130, 246, 0.10) 0%, transparent 55%),
                        radial-gradient(ellipse 40% 35% at 80% 70%, rgba(16, 185, 129, 0.07) 0%, transparent 55%),
                        linear-gradient(180deg, #ffffff 0%, #f8fafc 100%)
                    `,
                }}
            >
                {/* Particle starfield */}
                <ParticleField />

                {/* Right-side controls */}
                <div className="absolute top-3 right-3 z-20 flex flex-col gap-1.5">
                    <CtrlBtn>
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <circle cx="12" cy="12" r="3" />
                            <line x1="12" y1="1" x2="12" y2="4" /><line x1="12" y1="20" x2="12" y2="23" />
                            <line x1="1" y1="12" x2="4" y2="12" /><line x1="20" y1="12" x2="23" y2="12" />
                        </svg>
                    </CtrlBtn>
                    <CtrlBtn>−</CtrlBtn>
                    <CtrlBtn>
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <circle cx="12" cy="12" r="10" /><circle cx="12" cy="12" r="4" />
                        </svg>
                    </CtrlBtn>
                    <CtrlBtn>
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="15 3 21 3 21 9" /><polyline points="9 21 3 21 3 15" /><line x1="21" y1="3" x2="14" y2="10" /><line x1="3" y1="21" x2="10" y2="14" />
                        </svg>
                    </CtrlBtn>
                </div>

                {/* SVG */}
                <svg viewBox="0 0 660 480" className="absolute inset-0 w-full h-full z-10" preserveAspectRatio="xMidYMid meet">
                    <defs>
                        {[
                            { name: "wem-red", color: "#dc2626" },
                            { name: "wem-green", color: "#059669" },
                            { name: "wem-blue", color: "#2861d5" },
                            { name: "wem-orange", color: "#d97706" },
                            { name: "wem-cyan", color: "#22d3ee" },
                        ].map(({ name, color }) => (
                            <filter key={name} id={name} x="-50%" y="-50%" width="200%" height="200%">
                                <feGaussianBlur stdDeviation="4" result="b" />
                                <feFlood floodColor={color} floodOpacity="0.5" />
                                <feComposite in2="b" operator="in" />
                                <feMerge><feMergeNode /><feMergeNode in="SourceGraphic" /></feMerge>
                            </filter>
                        ))}
                    </defs>

                    {/* Connection lines (red/orange) */}
                    {edges.map(([a, b], i) => {
                        const from = nodes[a];
                        const to = nodes[b];
                        const isHigh = from.pressure === "High" || to.pressure === "High";
                        const color = isHigh ? "#dc2626" : "#d97706";
                        return (
                            <line
                                key={i}
                                x1={from.x} y1={from.y}
                                x2={to.x} y2={to.y}
                                stroke={color}
                                strokeWidth="1.5"
                                strokeOpacity="0.5"
                                style={{ filter: `drop-shadow(0 0 3px ${color})` }}
                            />
                        );
                    })}
                    {/* Animated dots on connections */}
                    {edges.slice(0, 5).map(([a, b], i) => {
                        const from = nodes[a];
                        const to = nodes[b];
                        const color = from.pressure === "High" ? "#dc2626" : "#d97706";
                        return (
                            <circle key={`dot-${i}`} r="2" fill={color} opacity="0.9">
                                <animateMotion dur={`${2 + i * 0.4}s`} repeatCount="indefinite" path={`M${from.x},${from.y} L${to.x},${to.y}`} />
                            </circle>
                        );
                    })}

                    {/* Nodes */}
                    {nodes.map((n, i) => {
                        const filterName = n.color === "#dc2626" ? "wem-red"
                            : n.color === "#059669" ? "wem-green"
                                : n.color === "#2861d5" ? "wem-blue"
                                    : n.color === "#d97706" ? "wem-orange" : "wem-cyan";
                        const pressureColor = n.pressure === "High" ? "#dc2626" : n.pressure === "Medium" ? "#d97706" : "#2861d5";
                        return (
                            <g key={i}>
                                {/* Outer glow ring */}
                                <circle cx={n.x} cy={n.y} r={n.r + 8} fill="none" stroke={n.ringColor} strokeWidth="1" strokeOpacity="0.3" filter={`url(#${filterName})`} />
                                {/* Main ring */}
                                <circle cx={n.x} cy={n.y} r={n.r} fill="none" stroke={n.ringColor} strokeWidth="2.5" style={{ filter: `drop-shadow(0 0 8px ${n.ringColor})` }} />
                                {/* Inner light fill */}
                                <circle cx={n.x} cy={n.y} r={n.r - 4} fill="#ffffff" fillOpacity="0.96" stroke={n.ringColor} strokeWidth="0.5" strokeOpacity="0.3" />

                                {/* Hexagonal icon */}
                                <g transform={`translate(${n.x}, ${n.y - 20})`}>
                                    <polygon points="0,-10 9,-5 9,5 0,10 -9,5 -9,-5" fill={`${n.ringColor}20`} stroke={n.ringColor} strokeWidth="1" strokeOpacity="0.7" />
                                    <g style={{ filter: `drop-shadow(0 0 3px ${n.ringColor})` }}>
                                        <path d="M0,-5 L5,-2.5 L0,0 L-5,-2.5 Z" fill={n.ringColor} fillOpacity="0.5" stroke={n.ringColor} strokeWidth="0.5" strokeLinejoin="round" />
                                        <path d="M-5,-2.5 L0,0 L0,5 L-5,2.5 Z" fill={n.ringColor} fillOpacity="0.2" stroke={n.ringColor} strokeWidth="0.5" strokeLinejoin="round" />
                                        <path d="M5,-2.5 L0,0 L0,5 L5,2.5 Z" fill={n.ringColor} fillOpacity="0.35" stroke={n.ringColor} strokeWidth="0.5" strokeLinejoin="round" />
                                    </g>
                                </g>

                                {/* Label */}
                                <text x={n.x} y={n.y + 6} textAnchor="middle" fontSize="12" fontWeight="600" fill="#0f172a">{n.label}</text>
                                {/* Ratio */}
                                <text x={n.x} y={n.y + 20} textAnchor="middle" fontSize="11" fill="#334155" fontFamily="var(--font-mono)" fontWeight="500">{n.ratio}</text>
                                {/* Pressure label */}
                                <text x={n.x} y={n.y + 33} textAnchor="middle" fontSize="10" fill={pressureColor} fontWeight="600" fontStyle="italic">{n.pressure}</text>
                            </g>
                        );
                    })}
                </svg>
            </div>
        </section>
    );
}

function CtrlBtn({ children }: { children: React.ReactNode }) {
    return (
        <button aria-label="Elasticity map control" className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white/90 text-xs font-light text-slate-500 shadow-sm backdrop-blur-sm transition-colors hover:border-slate-300 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2">
            {children}
        </button>
    );
}

function ParticleField() {
    const particles = Array.from({ length: 120 }, (_, i) => {
        const s1 = (i * 9301 + 49297) % 233280 / 233280;
        const s2 = (i * 1103 + 12345) % 65536 / 65536;
        const s3 = (i * 8121 + 28411) % 134456 / 134456;
        return { x: s1 * 100, y: s2 * 100, size: s3 * 1.8 + 0.5, opacity: s3 * 0.6 + 0.15 };
    });

    return (
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
            {particles.map((p, i) => (
                <div
                    key={i}
                    className="absolute rounded-full"
                    style={{
                        left: `${p.x}%`,
                        top: `${p.y}%`,
                        width: `${p.size}px`,
                        height: `${p.size}px`,
                        backgroundColor: i % 4 === 0 ? "#638fe8" : i % 7 === 0 ? "#60a5fa" : i % 11 === 0 ? "#34d399" : "#cbd5e1",
                        opacity: p.opacity,
                        boxShadow: i % 6 === 0 ? `0 0 4px currentColor` : undefined,
                        animation: i % 8 === 0 ? `wi-pulse ${2 + (i % 5)}s ease-in-out infinite` : undefined,
                    }}
                />
            ))}
            {/* Nebula glow blobs */}
            <div className="absolute top-[20%] left-[40%] w-[200px] h-[200px] rounded-full bg-blue-500/8 blur-[60px]" />
            <div className="absolute bottom-[25%] right-[20%] w-[150px] h-[150px] rounded-full bg-cyan-500/6 blur-[50px]" />
            <div className="absolute top-[50%] left-[15%] w-[120px] h-[120px] rounded-full bg-purple-500/5 blur-[45px]" />
        </div>
    );
}
