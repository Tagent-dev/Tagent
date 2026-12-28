"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getNodes, getMetricsSummary, type NodeInfo, type MetricsSummary } from "@/lib/api";
import { Dropdown } from "@/components/workload/Dropdown";

// ─── Node Data ───────────────────────────────────────────────────────────────

interface NodeRow {
    name: string;
    role: "Worker" | "System";
    roleColor: string;
    statusDot: string;
    statusBadge: string;
    statusBadgeColor: string;
    instanceType: string;
    region: string;
    uptime: string;
    kubelet: string;
    cpu: { percent: number; spark: string; sparkColor: string };
    memory: { percent: number; usage: string; spark: string; sparkColor: string };
    disk: { read: string; readIops: string; write: string; writeIops: string };
    pods: { count: number; capacity: number };
    health: { score: number; label: string; description: string; color: string };
}

// No per-node history is available yet, so draw a flat line at the real
// current value instead of a made-up trend.
function generateSparkFromPercent(percent: number): string {
    const y = Math.round(Math.max(2, Math.min(18, 18 - (percent / 100) * 16)));
    const points: string[] = [];
    for (let x = 0; x <= 96; x += 12) points.push(`${x},${y}`);
    return points.join(" ");
}

function parseMemoryToGB(mem: string): number {
    if (!mem) return 0;
    if (mem.endsWith("Gi")) return parseFloat(mem);
    if (mem.endsWith("Mi")) return parseFloat(mem) / 1024;
    if (mem.endsWith("Ki")) return parseFloat(mem) / (1024 * 1024);
    return parseFloat(mem) / (1024 * 1024 * 1024);
}

function mapNodeInfoToRow(node: NodeInfo, nodeMetric: { cpu_percent: number; memory_percent: number; disk_percent: number } | undefined): NodeRow {
    const isReady = node.status === "Ready";
    const isSystem = node.role.toLowerCase().includes("master") || node.role.toLowerCase().includes("control");
    const cpuPercent = nodeMetric?.cpu_percent ?? 0;
    const memPercent = nodeMetric?.memory_percent ?? 0;
    const memCapGB = parseMemoryToGB(node.memory_capacity);
    const memUsedGB = memCapGB * (memPercent / 100);
    const podCapacity = parseInt(node.pod_capacity) || 0;
    const podPercent = podCapacity > 0 ? Math.round((node.pod_count / podCapacity) * 100) : 0;

    const cpuColor = cpuPercent >= 80 ? "#dc2626" : cpuPercent >= 60 ? "#d97706" : "#059669";
    const memColor = memPercent >= 80 ? "#dc2626" : memPercent >= 60 ? "#d97706" : "#059669";

    // Health score derived from CPU + memory + status
    const healthScore = isReady ? Math.max(0, Math.round(100 - (cpuPercent * 0.3 + memPercent * 0.3))) : 40;
    const healthLabel = healthScore >= 90 ? "Excellent" : healthScore >= 70 ? "Good" : healthScore >= 50 ? "Warning" : "Critical";
    const healthColor = healthScore >= 90 ? "#059669" : healthScore >= 70 ? "#2563eb" : healthScore >= 50 ? "#d97706" : "#dc2626";
    const healthDesc = healthScore >= 90 ? "Node is healthy and performing optimally."
        : healthScore >= 70 ? "Node is performing well."
            : healthScore >= 50 ? "High resource usage identified."
                : "Node needs immediate attention.";

    return {
        name: node.name,
        role: isSystem ? "System" : "Worker",
        roleColor: isSystem ? "#2861d5" : "#2563eb",
        statusDot: isReady ? "#059669" : "#dc2626",
        statusBadge: isReady ? "✓" : "!",
        statusBadgeColor: isReady ? "#059669" : "#dc2626",
        instanceType: "—",
        region: node.internal_ip || "—",
        uptime: node.age || "—",
        kubelet: "—",
        cpu: { percent: cpuPercent, spark: generateSparkFromPercent(cpuPercent), sparkColor: cpuColor },
        memory: { percent: memPercent, usage: `${memUsedGB.toFixed(1)} / ${memCapGB.toFixed(0)} GB`, spark: generateSparkFromPercent(memPercent), sparkColor: memColor },
        disk: { read: "—", readIops: "—", write: "—", writeIops: "—" },
        pods: { count: node.pod_count, capacity: podPercent },
        health: { score: healthScore, label: healthLabel, description: healthDesc, color: healthColor },
    };
}

// ─── Component ───────────────────────────────────────────────────────────────

export function KubernetesNodesTable() {
    const [search, setSearch] = useState("");
    const [region, setRegion] = useState("all");
    const [status, setStatus] = useState("all");
    const [role, setRole] = useState("all");
    const [view, setView] = useState<"list" | "grid">("list");
    const [nodeRows, setNodeRows] = useState<NodeRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);

    useEffect(() => {
        async function load() {
            try {
                const [nodes, metrics] = await Promise.all([
                    getNodes().catch(() => []),
                    getMetricsSummary().catch(() => null),
                ]);
                const nodeMetrics = metrics?.node_metrics || [];
                const rows = (nodes || []).map((n: NodeInfo) => {
                    const metric = nodeMetrics.find(m => m.node === n.name);
                    return mapNodeInfoToRow(n, metric);
                });
                setNodeRows(rows);
                setError(false);
            } catch {
                setError(true);
            } finally {
                setLoading(false);
            }
        }
        load();
        const interval = setInterval(load, 15000);
        return () => clearInterval(interval);
    }, []);

    const regions = ["all", ...Array.from(new Set(nodeRows.map(n => n.region).filter(r => r !== "—")))];

    const filtered = nodeRows.filter(n => {
        if (search && !n.name.toLowerCase().includes(search.toLowerCase())) return false;
        if (region !== "all" && n.region !== region) return false;
        if (status !== "all" && n.statusBadgeColor !== (status === "healthy" ? "#059669" : status === "warning" ? "#d97706" : "#dc2626")) return false;
        if (role !== "all" && n.role.toLowerCase() !== role) return false;
        return true;
    });

    return (
        <div className="rounded-xl border border-border bg-white p-3 shadow-card sm:p-4">
            {/* Header + Filters */}
            <div className="mb-3 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <h3 className="text-sm font-semibold text-slate-900">Kubernetes Nodes</h3>
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <div className="relative w-full sm:w-auto">
                        <svg className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <circle cx="11" cy="11" r="8" />
                            <line x1="21" y1="21" x2="16.65" y2="16.65" />
                        </svg>
                        <input
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Search nodes..."
                            className="h-8 w-full rounded-md border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-900 shadow-sm placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 sm:w-44"
                        />
                    </div>
                    <Dropdown
                        label="All Regions"
                        value={region}
                        options={[
                            { value: "all", label: "All Regions" },
                            ...regions.filter(r => r !== "all").map(r => ({ value: r, label: r })),
                        ]}
                        onChange={setRegion}
                        width={160}
                    />
                    <Dropdown
                        label="All Status"
                        value={status}
                        options={[
                            { value: "all", label: "All Status" },
                            { value: "healthy", label: "Healthy" },
                            { value: "warning", label: "Warning" },
                            { value: "critical", label: "Critical" },
                        ]}
                        onChange={setStatus}
                        width={150}
                    />
                    <Dropdown
                        label="All Roles"
                        value={role}
                        options={[
                            { value: "all", label: "All Roles" },
                            { value: "worker", label: "Worker" },
                            { value: "system", label: "System" },
                        ]}
                        onChange={setRole}
                        width={140}
                    />
                    <button className="flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-500 shadow-sm transition-colors hover:border-indigo-300 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2">
                        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <line x1="3" y1="6" x2="21" y2="6" />
                            <line x1="3" y1="12" x2="21" y2="12" />
                            <line x1="3" y1="18" x2="21" y2="18" />
                        </svg>
                        Columns
                        <svg width="9" height="9" viewBox="0 0 12 12" fill="none"><path d="M2 4L6 8L10 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
                    </button>
                    <div className="flex items-center gap-0.5 rounded-md border border-slate-200 bg-slate-50 p-0.5">
                        <button
                            onClick={() => setView("list")}
                            title="List view"
                            className={`flex h-7 w-7 items-center justify-center rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${view === "list" ? "bg-white text-indigo-600 shadow-sm" : "text-slate-400 hover:text-slate-900"}`}
                        >
                            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <line x1="8" y1="6" x2="21" y2="6" />
                                <line x1="8" y1="12" x2="21" y2="12" />
                                <line x1="8" y1="18" x2="21" y2="18" />
                                <line x1="3" y1="6" x2="3.01" y2="6" />
                                <line x1="3" y1="12" x2="3.01" y2="12" />
                                <line x1="3" y1="18" x2="3.01" y2="18" />
                            </svg>
                        </button>
                        <button
                            onClick={() => setView("grid")}
                            title="Grid view"
                            className={`flex h-7 w-7 items-center justify-center rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${view === "grid" ? "bg-white text-indigo-600 shadow-sm" : "text-slate-400 hover:text-slate-900"}`}
                        >
                            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <rect x="3" y="3" width="7" height="7" />
                                <rect x="14" y="3" width="7" height="7" />
                                <rect x="3" y="14" width="7" height="7" />
                                <rect x="14" y="14" width="7" height="7" />
                            </svg>
                        </button>
                    </div>
                </div>
            </div>

            {/* Table */}
            <div className="overflow-hidden rounded-lg border border-slate-200">
                <div className="overflow-x-auto">
                    <table className="min-w-[980px] w-full border-collapse text-left">
                        <thead className="bg-slate-50">
                            <tr className="border-b border-slate-200">
                                <Th>Node</Th>
                                <Th>Role &amp; Info</Th>
                                <Th>CPU</Th>
                                <Th>Memory</Th>
                                <Th>Disk I/O</Th>
                                <Th>Pods</Th>
                                <Th>Health &amp; AI Analysis</Th>
                            </tr>
                        </thead>
                        <tbody className="bg-white">
                            {loading ? (
                                <tr><td colSpan={7} className="px-4 py-10 text-center text-sm text-slate-500">Loading nodes…</td></tr>
                            ) : error ? (
                                <tr><td colSpan={7} className="bg-red-50 px-4 py-10 text-center text-sm text-red-700" role="alert">Node data is temporarily unavailable.</td></tr>
                            ) : filtered.length === 0 ? (
                                <tr><td colSpan={7} className="px-4 py-10 text-center"><p className="text-sm font-medium text-slate-900">No nodes found</p><p className="mt-1 text-xs text-slate-500">Adjust the filters or wait for cluster discovery.</p></td></tr>
                            ) : filtered.map((n, i) => (
                                <NodeTableRow key={n.name} node={n} isLast={i === filtered.length - 1} />
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}

function Th({ children }: { children: React.ReactNode }) {
    return <th scope="col" className="whitespace-nowrap px-3 py-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">{children}</th>;
}

// ─── Node Row ────────────────────────────────────────────────────────────────

function NodeTableRow({ node, isLast }: { node: NodeRow; isLast: boolean }) {
    return (
        <tr className={`transition-colors hover:bg-indigo-50/40 ${!isLast ? "border-b border-slate-200" : ""}`}>
            {/* Node */}
            <td className="px-3 py-3">
                <div className="flex items-center gap-2.5">
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ background: node.statusDot, boxShadow: `0 0 4px ${node.statusDot}` }} />
                    <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                            <Link href={`/nodes/${encodeURIComponent(node.name)}`} className="truncate font-mono text-xs font-semibold text-indigo-600 hover:text-indigo-800 hover:underline focus-visible:rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">{node.name}</Link>
                            <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full text-xs font-bold text-white" style={{ background: node.statusBadgeColor }}>
                                {node.statusBadge}
                            </span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500">{node.role} Node</p>
                    </div>
                </div>
            </td>
            {/* Role & Info */}
            <td className="px-3 py-3">
                <div className="flex flex-col gap-0.5">
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-semibold w-fit" style={{ background: `${node.roleColor}20`, color: node.roleColor, border: `1px solid ${node.roleColor}40` }}>
                        {node.role}
                    </span>
                    <p className="mt-1 text-xs text-slate-500">
                        Uptime <span className="ml-1 font-mono text-slate-900">{node.uptime}</span>
                    </p>
                    <p className="text-xs text-slate-500">
                        K8s <span className="ml-1 font-mono text-slate-900">{node.kubelet}</span>
                    </p>
                </div>
            </td>
            {/* CPU */}
            <td className="px-3 py-3">
                <div className="flex items-center gap-2.5">
                    <PercentDonut value={node.cpu.percent} color={node.cpu.sparkColor} />
                    <Sparkline points={node.cpu.spark} color={node.cpu.sparkColor} width={70} />
                </div>
            </td>
            {/* Memory */}
            <td className="px-3 py-3">
                <div className="flex items-center gap-2.5">
                    <PercentDonut value={node.memory.percent} color={node.memory.sparkColor} />
                    <div className="flex flex-col">
                        <Sparkline points={node.memory.spark} color={node.memory.sparkColor} width={70} />
                        <p className="mt-0.5 font-mono text-xs text-slate-500">{node.memory.usage}</p>
                    </div>
                </div>
            </td>
            {/* Disk I/O */}
            <td className="px-3 py-3">
                <div className="text-xs font-mono">
                    <p><span className="font-semibold text-emerald-600">↓ {node.disk.read}</span> <span className="text-slate-500">{node.disk.readIops}</span></p>
                    <p className="mt-0.5"><span className="font-semibold text-blue-600">↑ {node.disk.write}</span> <span className="text-slate-500">Write IOPS</span></p>
                </div>
            </td>
            {/* Pods */}
            <td className="px-3 py-3">
                <p className="text-base font-bold leading-none text-slate-900">{node.pods.count}</p>
                <p className="mt-0.5 text-xs text-slate-500">Pods</p>
                <p className="mt-1 text-xs font-semibold text-emerald-600">{node.pods.capacity}%</p>
                <p className="text-xs text-slate-500">Capacity</p>
            </td>
            {/* Health & AI Analysis */}
            <td className="px-3 py-3">
                <div className="flex items-center gap-2.5">
                    <HealthCircle score={node.health.score} color={node.health.color} />
                    <div className="min-w-0">
                        <p className="text-xs font-semibold" style={{ color: node.health.color }}>{node.health.label}</p>
                        <p className="text-xs leading-snug text-slate-500">{node.health.description}</p>
                    </div>
                </div>
            </td>
        </tr>
    );
}

// ─── Percent Donut ───────────────────────────────────────────────────────────

function PercentDonut({ value, color }: { value: number; color: string }) {
    const r = 18;
    const c = 2 * Math.PI * r;
    const offset = c - (value / 100) * c;
    return (
        <div className="relative shrink-0">
            <svg width="44" height="44" viewBox="0 0 44 44">
                <circle cx="22" cy="22" r={r} fill="none" stroke="#e2e8f0" strokeWidth="3" />
                <circle
                    cx="22" cy="22" r={r}
                    fill="none"
                    stroke={color}
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeDasharray={c}
                    strokeDashoffset={offset}
                    transform="rotate(-90 22 22)"
                    style={{ filter: `drop-shadow(0 1px 2px ${color}45)` }}
                />
            </svg>
            <div className="absolute inset-0 flex items-center justify-center">
                <span className="text-xs font-bold font-mono" style={{ color }}>{value}%</span>
            </div>
        </div>
    );
}

function HealthCircle({ score, color }: { score: number; color: string }) {
    return (
        <div
            className="w-10 h-10 rounded-full flex items-center justify-center text-xs font-bold font-mono shrink-0"
            style={{
                border: `2px solid ${color}`,
                color,
                background: `${color}10`,
                boxShadow: `0 1px 3px ${color}25`,
            }}
        >
            {score}
        </div>
    );
}

function Sparkline({ points, color, width = 96 }: { points: string; color: string; width?: number }) {
    const id = color.replace("#", "") + "-tl";
    return (
        <svg width={width} height="22" viewBox="0 0 96 20" preserveAspectRatio="none" className="shrink-0">
            <defs>
                <linearGradient id={`gn-${id}`} x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor={color} stopOpacity="0.35" />
                    <stop offset="100%" stopColor={color} stopOpacity="0" />
                </linearGradient>
            </defs>
            <polygon points={`${points} 96,20 0,20`} fill={`url(#gn-${id})`} />
            <polyline points={points} fill="none" stroke={color} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
    );
}
