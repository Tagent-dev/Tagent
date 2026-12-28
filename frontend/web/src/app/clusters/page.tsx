"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { AlertTriangle, ArrowRight, Boxes, Check, CheckCircle2, Filter, Maximize, Plus, RefreshCw, Search, Server, X } from "lucide-react";
import { getFleetClusters, getFleetSummary, getIncidents, getNightGuardianStatus, getRemediationHistory, registerCluster, type ClusterRegistration, type FleetSummaryResponse, type Incident, type NightGuardianStatus, type RemediationResult } from "@/lib/api";
import { useSessionAccount } from "@/components/AuthGate";
import { PieChart, Pie, Cell, ResponsiveContainer } from "recharts";

function HealthBadge({ score }: { score: number }) {
    const tone = score >= 90 ? "border-emerald-200 bg-emerald-50 text-emerald-700" : score >= 70 ? "border-amber-200 bg-amber-50 text-amber-700" : "border-red-200 bg-red-50 text-red-700";
    return <span className={"inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium " + tone}><span className="h-1.5 w-1.5 rounded-full bg-current" />{score >= 90 ? "Healthy" : score >= 70 ? "Warning" : "Critical"}</span>;
}

function ProviderMark({ provider }: { provider: string }) {
    const value = provider.toLowerCase();
    const details = value.includes("aws") ? { label: "AWS", src: "/aws%20logo.png" }
        : value.includes("gcp") || value.includes("google") ? { label: "Google Cloud", src: "/gcp%20logo.png" }
        : value.includes("azure") ? { label: "Azure", src: "/azure%20logo.png" }
            : null;
    const isOracle = value.includes("oracle");
    return <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white" title={details?.label || provider}>
        {details ? <Image src={details.src} alt={details.label} width={26} height={26} className="h-6 w-6 object-contain" /> : isOracle ? <span className="text-xs font-bold tracking-tight text-red-700">OCI</span> : value.includes("on-prem") ? <Server className="h-4 w-4 text-slate-600" aria-hidden /> : <Boxes className="h-4 w-4 text-indigo-600" aria-hidden />}
    </span>;
}

function platformLabel(value: string, registry = false) {
    if (registry) {
        if (/Amazon ECR/i.test(value)) return "ECR";
        if (/Azure Container Registry/i.test(value)) return "ACR";
        if (/Artifact Registry/i.test(value)) return "Artifact Registry";
        if (/OCI Container Registry/i.test(value)) return "OCI Registry";
        return value;
    }
    if (/Amazon EKS/i.test(value)) return "EKS";
    if (/Azure AKS/i.test(value)) return "AKS";
    if (/Google GKE/i.test(value)) return "GKE";
    if (/OpenShift/i.test(value)) return "OpenShift";
    if (/\bOKE\b/i.test(value)) return "OKE";
    return value;
}

function ClusterMapCard({ cluster, selected, onSelect, compact = false }: { cluster: ClusterRegistration; selected: boolean; onSelect: () => void; compact?: boolean }) {
    const healthColor = cluster.health_score >= 90 ? "bg-emerald-500" : cluster.health_score >= 70 ? "bg-amber-500" : "bg-red-500";
    return <button type="button" onClick={onSelect} aria-pressed={selected}
        className={(compact ? "w-full " : "w-[228px] ") + "group rounded-xl border bg-white p-3.5 text-left shadow-[0_2px_8px_rgba(15,23,42,.06)] transition duration-150 hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-[0_8px_24px_rgba(15,23,42,.12)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 " + (selected ? "border-indigo-400 ring-2 ring-indigo-100" : "border-slate-200")}>
        <div className="flex min-w-0 items-center gap-2.5">
            <ProviderMark provider={cluster.provider} />
            <div className="min-w-0 flex-1"><p className="line-clamp-2 break-words text-xs font-semibold leading-tight tracking-tight text-slate-900" title={cluster.name}>{cluster.name}</p><p className="mt-0.5 truncate text-xs text-slate-500">{cluster.provider.toUpperCase()} · {cluster.region || "Region not reported"}</p>{cluster.kubernetes_service && <p className="mt-1 truncate text-xs font-medium text-indigo-700" title={[cluster.kubernetes_service, cluster.container_registry].filter(Boolean).join(" · ")}>{platformLabel(cluster.kubernetes_service)}{cluster.container_registry ? " · " + platformLabel(cluster.container_registry, true) : ""}</p>}<div className="mt-1.5"><HealthBadge score={cluster.health_score} /></div></div>
        </div>
        <div className="mt-3 grid grid-cols-3 border-t border-slate-100 pt-2.5 text-center">
            <span><strong className="block text-sm font-semibold text-slate-900">{cluster.nodes}</strong><span className="text-xs text-slate-500">nodes</span></span>
            <span className="border-x border-slate-100"><strong className="block text-sm font-semibold text-slate-900">{cluster.workloads}</strong><span className="text-xs text-slate-500">workloads</span></span>
            <span><strong className="block text-sm font-semibold text-slate-900">{cluster.health_score}%</strong><span className="text-xs text-slate-500">health</span></span>
        </div>
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-slate-100"><div className={"h-full rounded-full " + healthColor} style={{ width: Math.max(0, Math.min(100, cluster.health_score)) + "%" }} /></div>
    </button>;
}

function FleetMap({ clusters }: { clusters: ClusterRegistration[] }) {
    const [query, setQuery] = useState("");
    const [provider, setProvider] = useState("all");
    const [filters, setFilters] = useState(false);
    const [onlyIssues, setOnlyIssues] = useState(false);
    const [selected, setSelected] = useState<string | null>(null);
    const [full, setFull] = useState(false);
    useEffect(() => { const key = (event: KeyboardEvent) => { if (event.key === "Escape") setFull(false); }; document.addEventListener("keydown", key); return () => document.removeEventListener("keydown", key); }, []);
    const visible = clusters.filter(cluster => (!query || cluster.name.toLowerCase().includes(query.toLowerCase())) && (provider === "all" || cluster.provider === provider) && (!onlyIssues || cluster.health_score < 90));
    const mapped = visible.slice(0, 6);
    const selectedCluster = mapped.find(cluster => cluster.id === selected) || mapped[0];
    const mapHeight = mapped.length >= 5 ? 520 : 430;
    const positions = mapped.length === 1 ? [{ x: 50, y: 22 }]
        : mapped.length === 2 ? [{ x: 25, y: 35 }, { x: 75, y: 65 }]
            : mapped.length === 3 ? [{ x: 50, y: 25 }, { x: 25, y: 64 }, { x: 75, y: 64 }]
                : mapped.length === 4 ? [{ x: 24, y: 25 }, { x: 76, y: 25 }, { x: 76, y: 75 }, { x: 24, y: 75 }]
                    : mapped.length === 5 ? [{ x: 50, y: 22 }, { x: 85, y: 50 }, { x: 70, y: 78 }, { x: 30, y: 78 }, { x: 15, y: 50 }]
                        : [{ x: 50, y: 22 }, { x: 82, y: 27 }, { x: 82, y: 73 }, { x: 50, y: 78 }, { x: 18, y: 73 }, { x: 18, y: 27 }];
    return <section className={"reference-panel flex min-w-0 flex-col " + (full ? "fixed inset-4 z-50 shadow-elevated" : "")}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3.5"><div><div className="flex items-center gap-2"><h3 className="panel-heading">Fleet topology</h3><span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />Inventory</span><span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600">{visible.length} clusters</span></div><p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500"><span>Connected clusters and their current health</span><span className="inline-flex items-center gap-1"><i className="h-1.5 w-1.5 rounded-full bg-emerald-500" />Healthy</span><span className="inline-flex items-center gap-1"><i className="h-1.5 w-1.5 rounded-full bg-amber-500" />Warning</span><span className="inline-flex items-center gap-1"><i className="h-1.5 w-1.5 rounded-full bg-red-500" />Critical</span></p></div><div className="flex flex-wrap items-center gap-2">
            <select value={provider} onChange={event => setProvider(event.target.value)} aria-label="Map cloud provider" className="inventory-select max-w-[160px]"><option value="all">All providers</option>{[...new Set(clusters.map(cluster => cluster.provider))].map(value => <option key={value} value={value}>{value.toUpperCase()}</option>)}</select>
            <label className="relative"><Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" /><input value={query} onChange={event => setQuery(event.target.value)} aria-label="Search cluster map" placeholder="Find a cluster" className="inventory-select w-[150px] pl-8" /></label>
            <button onClick={() => setFilters(!filters)} aria-expanded={filters} className="inventory-button"><Filter className="h-3.5 w-3.5" />Filters{onlyIssues && <span className="h-1.5 w-1.5 rounded-full bg-indigo-600" />}</button>
            <button onClick={() => setFull(!full)} className="inventory-button" aria-label={full ? "Exit fullscreen map" : "Fullscreen map"}><Maximize className="h-3.5 w-3.5" /><span>{full ? "Exit fullscreen" : "Fullscreen"}</span></button>
        </div></div>
        {filters && <label className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-700"><input type="checkbox" checked={onlyIssues} onChange={event => setOnlyIssues(event.target.checked)} className="h-4 w-4 accent-indigo-600" />Show clusters that need attention</label>}
        <div className="relative flex-1 overflow-hidden bg-[radial-gradient(ellipse_at_50%_45%,#eef4ff_0%,#f8fafc_65%,#f8fafc_100%)]" style={{ minHeight: full ? "calc(100vh - 160px)" : mapHeight }}>
            <div className="pointer-events-none absolute inset-0 opacity-60 [background-image:radial-gradient(#b8c5d8_0.8px,transparent_0.8px)] [background-size:22px_22px]" />
            <div className="relative z-10 mx-auto hidden h-full w-full max-w-[1120px] md:block" style={{ minHeight: full ? "calc(100vh - 160px)" : mapHeight }}>
                {mapped.length > 0 && <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 1000 ${mapHeight}`} preserveAspectRatio="none"><defs><linearGradient id="fleet-link" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#818cf8" stopOpacity=".68" /><stop offset="1" stopColor="#94a3b8" stopOpacity=".38" /></linearGradient></defs>{positions.map((position, index) => <g key={mapped[index].id}><path d={`M 500 ${mapHeight / 2} L ${position.x * 10} ${position.y * mapHeight / 100}`} fill="none" stroke="url(#fleet-link)" strokeWidth="1.5" /><circle cx={(500 + position.x * 10) / 2} cy={(mapHeight / 2 + position.y * mapHeight / 100) / 2} r="3" fill="#a5b4fc" /></g>)}</svg>}
                {mapped.map((cluster, index) => <div key={cluster.id} className="absolute z-10 -translate-x-1/2 -translate-y-1/2" style={{ left: positions[index].x + "%", top: positions[index].y + "%" }}><ClusterMapCard cluster={cluster} selected={cluster.id === selectedCluster?.id} onSelect={() => setSelected(cluster.id)} /></div>)}
                {selectedCluster && mapped.length > 1 && <div className="absolute left-1/2 top-1/2 z-20 flex w-[152px] -translate-x-1/2 -translate-y-1/2 items-center gap-2 rounded-xl border border-indigo-200 bg-white/95 px-2.5 py-2.5 shadow-[0_8px_26px_rgba(49,46,129,.13)] backdrop-blur"><Image src="/logo.png" alt="Tagent" width={34} height={34} className="h-8 w-8 shrink-0 rounded-md bg-white object-contain" /><div className="min-w-0"><p className="truncate text-xs font-semibold text-slate-900">Tagent fleet</p><p className="mt-0.5 text-xs text-slate-500">{mapped.length} mapped clusters</p></div></div>}
                {!mapped.length && <div className="absolute inset-0 flex items-center justify-center p-6"><div className="rounded-xl border border-slate-200 bg-white px-6 py-5 text-center shadow-sm"><p className="text-sm font-semibold text-slate-900">No clusters match these filters</p><p className="mt-1 text-xs text-slate-500">Clear the search or provider filter to restore the fleet view.</p></div></div>}
            </div>
            <div className="relative z-10 flex flex-col gap-3 p-4 md:hidden">
                <div className="flex items-center gap-3 rounded-xl border border-indigo-200 bg-white p-3 shadow-sm"><Image src="/logo.png" alt="Tagent" width={36} height={36} className="h-9 w-9 shrink-0 rounded-md bg-white object-contain" /><div><p className="text-sm font-semibold text-slate-900">Tagent fleet hub</p><p className="text-xs text-slate-500">{mapped.length} mapped clusters</p></div></div>
                {mapped.map(cluster => <ClusterMapCard key={cluster.id} cluster={cluster} selected={cluster.id === selectedCluster?.id} onSelect={() => setSelected(cluster.id)} compact />)}
                {!mapped.length && <p className="rounded-xl border border-slate-200 bg-white p-5 text-center text-sm text-slate-600">No clusters match these filters.</p>}
            </div>
        </div>
    </section>;
}

const DEPLOYMENT_TARGETS = [
    { provider: "aws", name: "AWS", kubernetes: "Amazon EKS", registry: "Amazon ECR" },
    { provider: "azure", name: "Microsoft Azure", kubernetes: "Azure AKS", registry: "Azure Container Registry" },
    { provider: "gcp", name: "Google Cloud", kubernetes: "Google GKE", registry: "Artifact Registry" },
    { provider: "on-premises", name: "On-premises", kubernetes: "OpenShift, RKE2, kubeadm", registry: "Harbor" },
    { provider: "oracle", name: "Oracle Cloud", kubernetes: "OKE", registry: "OCI Container Registry" },
];

export default function ClustersPage() {
    const account = useSessionAccount();
    const [clusters, setClusters] = useState<ClusterRegistration[]>([]);
    const [summary, setSummary] = useState<FleetSummaryResponse | null>(null);
    const [incidents, setIncidents] = useState<Incident[]>([]);
    const [history, setHistory] = useState<RemediationResult[]>([]);
    const [guardian, setGuardian] = useState<NightGuardianStatus | null>(null);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [connect, setConnect] = useState(false);
    const [saving, setSaving] = useState(false);
    const [form, setForm] = useState({ name: "", environment: "production", provider: "aws", region: "", discovery_url: "", monitoring_url: "" });
    const load = useCallback(async () => {
        setRefreshing(true);
        try {
            const [fleet, totals, active, remediations, status] = await Promise.all([getFleetClusters(), getFleetSummary().catch(() => null), getIncidents().catch(() => ({ incidents: [] })), getRemediationHistory().catch(() => ({ history: [] })), getNightGuardianStatus().catch(() => null)]);
            setClusters(fleet.clusters); setSummary(totals); setIncidents(active.incidents); setHistory(remediations.history); setGuardian(status); setError("");
        } catch (error) { setError(error instanceof Error ? error.message : "Fleet services unavailable"); }
        finally { setRefreshing(false); }
    }, []);
    useEffect(() => { load(); const timer = setInterval(load, 15000); return () => clearInterval(timer); }, [load]);
    const healthGroups = useMemo(() => [
        { name: "Healthy", value: clusters.filter(cluster => cluster.health_score >= 90).length, color: "#19b48b" },
        { name: "Warning", value: clusters.filter(cluster => cluster.health_score < 90 && cluster.health_score >= 70).length, color: "#eda92c" },
        { name: "Critical", value: clusters.filter(cluster => cluster.health_score < 70).length, color: "#e75663" },
    ], [clusters]);
    async function submit(event: React.FormEvent) {
        event.preventDefault(); setSaving(true); setError("");
        try {
            new URL(form.discovery_url); new URL(form.monitoring_url);
            await registerCluster(form);
            setNotice("Cluster '" + form.name + "' registered successfully. Discovery will report inventory as it connects."); setConnect(false);
            setForm({ name: "", environment: "production", provider: "aws", region: "", discovery_url: "", monitoring_url: "" }); await load();
        } catch (error) { setError(error instanceof Error ? error.message : "Could not register cluster"); }
        finally { setSaving(false); }
    }
    const active = incidents.filter(incident => incident.status !== "resolved");
    const latest = clusters[0];
    const connected = clusters.filter(cluster => cluster.status === "connected").length;
    return <div className="scrollbar min-h-0 flex-1 overflow-y-auto"><div className="workspace-page">
        <header className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="page-heading">Cluster fleet</h2><p className="mt-1.5 text-xs text-slate-500">Manage multi-cluster health, topology, and autonomous AI operational workflows.</p></div><div className="flex gap-2"><button onClick={load} disabled={refreshing} className="action-secondary"><RefreshCw className={"h-3.5 w-3.5 " + (refreshing ? "animate-spin" : "")} />Refresh</button><button onClick={() => setConnect(true)} disabled={!account?.is_admin} title={!account?.is_admin ? "Administrator access is required" : "Register a cluster"} className="action-primary"><Plus className="h-3.5 w-3.5" />Connect New Cluster</button></div></header>
        {(notice || latest) && <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-200 bg-emerald-50/70 px-3 py-3 text-xs text-slate-700"><span><CheckCircle2 className="mr-2 inline h-4 w-4 text-emerald-600" />{notice || "Connected cluster '" + latest.name + "' · Tagent discovered " + latest.workloads + " workloads, " + latest.nodes + " nodes, and " + latest.pods + " pods."}</span><Link href="/nodes" className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700">View discovery report <ArrowRight className="h-3 w-3" /></Link></div>}
        {error && <p role="alert" className="reference-insight warning">{error}</p>}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">{[
            ["Connected Clusters", clusters.length ? String(connected) : "—", clusters.length ? connected + " Active / " + (clusters.length - connected) + " Offline" : "Waiting for fleet"],
            ["Fleet Health Score", summary ? summary.fleet_health_score.toFixed(1) : "—", "/ 100 · Fleet readiness"],
            ["Active Workloads", summary ? String(summary.total_workloads) : "—", summary ? summary.total_nodes + " Nodes" : "Discovery inventory"],
            ["Active Incidents", String(active.length), active.filter(item => item.severity === "critical").length + " critical · " + active.filter(item => item.severity !== "critical").length + " warning"],
            ["AI Autonomy", guardian ? guardian.config.auto_fix ? "Auto" : "Approval" : "—", guardian?.config.enabled ? "Night Guardian active" : "Guardian is disabled"],
            ["Total Pods", summary ? summary.total_pods.toLocaleString() : "—", "Across registered clusters"],
        ].map(([label, value, foot]) => <div key={label} className="reference-stat"><p className="reference-stat-label">{label}</p><p className="reference-stat-value">{value}</p><p className={"reference-stat-foot " + (label === "Active Incidents" && active.length ? "text-amber-700" : "")}>{foot}</p></div>)}</div>
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,2.2fr)_minmax(270px,1fr)]"><FleetMap clusters={clusters} /><div className="flex min-w-0 flex-col gap-4">
            <section className="reference-panel p-3.5"><div className="mb-3 flex items-center justify-between"><h3 className="text-xs font-semibold">AI Fleet Intelligence <span className="ml-1 rounded-full bg-emerald-50 px-1.5 py-0.5 text-xs font-normal text-emerald-700">● Updated</span></h3><Link href="/risks" className="text-xs text-indigo-700">View all →</Link></div><div className="space-y-2">{clusters.slice(0, 2).map(cluster => <div key={cluster.id} className={"flex items-start gap-2 rounded-md border p-2.5 " + (cluster.health_score >= 90 ? "border-emerald-200 bg-emerald-50/60" : "border-amber-200 bg-amber-50/60")}><Check className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600" /><div><p className="text-xs font-medium">Cluster &apos;{cluster.name}&apos; discovered</p><p className="mt-1 text-xs text-slate-600">{cluster.nodes} nodes, {cluster.workloads} workloads mapped · {cluster.health_score}% health.</p></div></div>)}{!clusters.length && <p className="py-5 text-xs text-slate-500">Waiting for cluster inventory.</p>}</div></section>
            <section className="reference-panel min-h-[174px] flex-1 p-3.5"><div className="mb-3 flex items-center justify-between"><h3 className="text-xs font-semibold">Active Incident Timeline</h3><Link href="/timeline" className="text-xs text-indigo-700">View all →</Link></div><div className="space-y-2">{active.slice(0, 3).map(incident => <Link href={"/incidents/" + encodeURIComponent(incident.id)} key={incident.id} className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50/70 p-2.5 hover:border-amber-400"><AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber-600" /><div><p className="text-xs font-medium text-slate-800">{new Date(incident.startedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} · {incident.title}</p><p className="mt-1 text-xs text-slate-500">{incident.service} · {incident.status}</p></div></Link>)}{!active.length && <p className="py-5 text-xs text-slate-500">No active incidents reported.</p>}</div></section>
        </div></div>
        <section className="reference-panel overflow-hidden">
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3.5"><div><h3 className="panel-heading">Multi-cloud deployment targets</h3><p className="mt-1 text-xs text-slate-500">Run the same application across managed Kubernetes and on-premises clusters.</p></div><span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600">5 environments</span></header>
            <div className="overflow-x-auto"><table className="reference-table min-w-[680px]"><thead><tr><th scope="col">Cloud provider</th><th scope="col">Managed Kubernetes</th><th scope="col">Container registry</th></tr></thead><tbody>{DEPLOYMENT_TARGETS.map(target => <tr key={target.provider}><td><div className="flex items-center gap-2.5"><ProviderMark provider={target.provider} /><span className="font-medium text-slate-900">{target.name}</span></div></td><td className="font-medium text-slate-700">{target.kubernetes}</td><td className="font-medium text-slate-700">{target.registry}</td></tr>)}</tbody></table></div>
        </section>
        <div className="grid gap-4 lg:grid-cols-3">
            <section className="reference-panel p-3.5"><div className="mb-3 flex items-center justify-between"><h3 className="text-xs font-semibold">Autonomous SRE Operations</h3><Link href="/remediation" className="text-xs text-indigo-700">View all →</Link></div><div className="space-y-2">{history.slice(0, 4).map((action, index) => <div key={index} className="flex gap-2 rounded-md border border-border px-2.5 py-2 text-xs"><Check className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600" /><p>{new Date(action.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} · {action.action.replace(/-/g, " ")} on &apos;{action.target}&apos;{action.dry_run ? " (dry run)" : ""}<span className="mt-0.5 block text-xs text-slate-500">{action.status}</span></p></div>)}{!history.length && <p className="py-7 text-xs text-slate-500">No remediation actions reported.</p>}</div></section>
            <section className="reference-panel p-3.5"><h3 className="text-xs font-semibold">Cluster Health Distribution</h3><div className="mt-2 flex items-center gap-3"><div className="relative h-[146px] w-[46%]"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie isAnimationActive={false} data={healthGroups} dataKey="value" innerRadius={43} outerRadius={57} paddingAngle={2} startAngle={90} endAngle={-270}>{healthGroups.map(group => <Cell key={group.name} fill={group.color} />)}</Pie></PieChart></ResponsiveContainer><div className="absolute inset-0 flex flex-col items-center justify-center"><span className="text-xl font-semibold">{clusters.length}</span><span className="text-xs text-slate-500">Total</span></div></div><div className="flex-1 space-y-3">{healthGroups.map(group => <div key={group.name} className="flex items-center gap-2 text-xs text-slate-600"><span className="h-1.5 w-1.5 rounded-full" style={{ background: group.color }} /><span className="flex-1">{group.name}</span><strong>{group.value}</strong><span className="w-8 text-right">{clusters.length ? Math.round(group.value / clusters.length * 100) : 0}%</span></div>)}</div></div></section>
            <section className="reference-panel p-3.5"><h3 className="text-xs font-semibold">Fleet Resource Utilization</h3><div className="mt-5 space-y-3">{clusters.slice(0, 4).map(cluster => <div key={cluster.id} className="flex items-center gap-2"><span className="w-[95px] truncate text-xs text-slate-600" title={cluster.name}>{cluster.name}</span><div className="flex-1 space-y-1"><div className="h-3.5 overflow-hidden rounded-sm bg-slate-100"><div className="h-full bg-indigo-500 text-center text-xs text-white" style={{ width: Math.max(0, Math.min(100, cluster.cpu_percent)) + "%" }}>{cluster.cpu_percent.toFixed(0)}%</div></div><div className="h-3.5 overflow-hidden rounded-sm bg-slate-100"><div className="h-full bg-blue-500 text-center text-xs text-white" style={{ width: Math.max(0, Math.min(100, cluster.memory_percent)) + "%" }}>{cluster.memory_percent.toFixed(0)}%</div></div></div></div>)}</div><p className="mt-4 text-center text-xs text-slate-500"><span className="text-indigo-600">●</span> CPU utilization <span className="ml-2 text-blue-500">●</span> Memory utilization</p></section>
        </div>
    </div>{connect && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/30 p-4"><form onSubmit={submit} role="dialog" aria-modal="true" aria-label="Connect new cluster" className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-border bg-white p-5 shadow-elevated"><header className="flex items-center justify-between"><h3 className="text-base font-semibold">Connect New Cluster</h3><button type="button" onClick={() => setConnect(false)} aria-label="Close cluster connection" className="p-1.5"><X className="h-4 w-4" /></button></header><p className="mt-1 text-xs text-slate-500">Register the discovery and monitoring endpoints of your Tagent installation.</p><div className="mt-5 grid gap-3 sm:grid-cols-2">{Object.entries(form).map(([key, value]) => <label key={key} className={"text-xs font-medium text-slate-600 " + (key.endsWith("_url") ? "sm:col-span-2" : "")}>{key.replace(/_/g, " ")}<input required type={key.endsWith("_url") ? "url" : "text"} value={value} onChange={event => setForm(previous => ({ ...previous, [key]: event.target.value }))} className="mt-1.5 h-9 w-full rounded-md border border-input px-2.5 text-sm text-slate-900" /></label>)}</div>{error && <p className="mt-3 text-xs text-red-600">{error}</p>}<div className="mt-5 flex justify-end gap-2"><button type="button" onClick={() => setConnect(false)} className="action-secondary">Cancel</button><button disabled={saving} className="action-primary">{saving ? "Connecting..." : "Connect cluster"}</button></div></form></div>}</div>;
}
