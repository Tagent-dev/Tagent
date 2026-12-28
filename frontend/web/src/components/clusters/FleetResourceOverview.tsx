"use client";

import { useEffect, useState } from "react";
import { getMetricsSummary, getNetworkMetrics, type MetricsSummary, type NetworkMetrics } from "@/lib/api";

// ─── Fleet Resource Overview (bottom-right) ──────────────────────────────────

interface Metric {
    label: string;
    value: string;
    change: string;
    changeColor: string;
    sparkColor: string;
    sparkPoints: string;
}

function generateSparkPoints(baseValue: number): string {
    const points: string[] = [];
    let y = 10;
    for (let x = 0; x <= 100; x += 10) {
        y = Math.max(3, Math.min(16, 16 - (baseValue / 100) * 12 + ((x * 7 + baseValue) % 5) - 2));
        points.push(`${x},${y}`);
    }
    return points.join(" ");
}

function deriveMetrics(metrics: MetricsSummary | null, network: NetworkMetrics | null): Metric[] {
    if (!metrics && !network) return [];
    const cpu = metrics ? Math.round(metrics.cluster_cpu_percent) : 0;
    const mem = metrics ? Math.round(metrics.cluster_memory_percent) : 0;
    const netBandwidth = network?.total_bandwidth || "—";
    return [
        { label: "CPU Utilization", value: `${cpu}%`, change: cpu > 70 ? `+${cpu - 60}%` : `${cpu - 50}%`, changeColor: cpu > 70 ? "#d97706" : "#059669", sparkColor: "#2563eb", sparkPoints: generateSparkPoints(cpu) },
        { label: "Memory Utilization", value: `${mem}%`, change: mem > 70 ? `+${mem - 60}%` : `${mem - 50}%`, changeColor: mem > 70 ? "#d97706" : "#059669", sparkColor: "#4275dd", sparkPoints: generateSparkPoints(mem) },
        { label: "Network I/O", value: netBandwidth, change: network ? `↑${formatBytesShort(network.transmit_bytes_per_sec)} ↓${formatBytesShort(network.receive_bytes_per_sec)}` : "—", changeColor: "#059669", sparkColor: "#059669", sparkPoints: generateSparkPoints(50) },
    ];
}

function formatBytesShort(bytes: number): string {
    if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)}GB/s`;
    if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(1)}MB/s`;
    if (bytes >= 1e3) return `${(bytes / 1e3).toFixed(0)}KB/s`;
    return `${Math.round(bytes)}B/s`;
}

export function FleetResourceOverview() {
    const [metrics, setMetrics] = useState<Metric[]>([]);

    useEffect(() => {
        async function load() {
            try {
                const [data, network] = await Promise.all([
                    getMetricsSummary().catch(() => null),
                    getNetworkMetrics().catch(() => null),
                ]);
                setMetrics(deriveMetrics(data, network));
            } catch { }
        }
        load();
        const interval = setInterval(load, 15000);
        return () => clearInterval(interval);
    }, []);
    return (
        <section className="rounded-xl border border-border bg-white p-4 shadow-card" aria-labelledby="resource-overview-title">
            <div className="mb-4 flex flex-wrap items-center gap-2">
                <h3 id="resource-overview-title" className="text-sm font-semibold text-slate-900">Fleet Resource Overview</h3>
                <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5">
                    <span className="wi-live-pulse h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    <span className="text-xs font-semibold text-emerald-700">Live</span>
                </div>
            </div>
            {metrics.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-8 text-center text-xs text-slate-500">Resource metrics are not available yet.</div>
            ) : (
                <div className="space-y-4">
                    {metrics.map((m, i) => (
                        <div key={i}>
                            <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-2">
                                <span className="text-xs text-slate-500">{m.label}</span>
                                <div className="flex items-baseline gap-2">
                                    <span className="font-mono text-base font-bold text-slate-900">{m.value}</span>
                                    <span className="text-xs font-semibold" style={{ color: m.changeColor }}>{m.change}</span>
                                </div>
                            </div>
                            <svg width="100%" height="22" viewBox="0 0 100 18" preserveAspectRatio="none" role="img" aria-label={`${m.label}: ${m.value}`}>
                                <defs>
                                    <linearGradient id={`fr-${i}`} x1="0%" y1="0%" x2="0%" y2="100%">
                                        <stop offset="0%" stopColor={m.sparkColor} stopOpacity="0.2" />
                                        <stop offset="100%" stopColor={m.sparkColor} stopOpacity="0" />
                                    </linearGradient>
                                </defs>
                                <line x1="0" x2="100" y1="17" y2="17" stroke="#e2e8f0" strokeWidth="0.6" />
                                <polygon points={`${m.sparkPoints} 100,18 0,18`} fill={`url(#fr-${i})`} />
                                <polyline points={m.sparkPoints} fill="none" stroke={m.sparkColor} strokeWidth="1.5" strokeLinecap="round" />
                            </svg>
                        </div>
                    ))}
                </div>
            )}
        </section>
    );
}
