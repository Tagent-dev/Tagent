"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ModelCatalog } from "./ModelCatalog";
import { AlertCircle, Check, KeyRound, LayoutGrid, List, Loader2, Lock, RefreshCw, Search, Settings2, ShieldAlert, Sparkles, Zap } from "lucide-react";
import {
    activateProvider, getAzureConnections, getGcpConnections, getGpus, getProviderModels, getProviders, testProvider,
    type AzureConnection, type CloudPlatformStatus, type DirectProviderStatus, type GcpConnection, type GpuResponse, type ProvidersResponse,
} from "@/lib/api";
import { cn } from "@/lib/utils";
import { ProviderCard, type CardState } from "./ProviderCard";
import { ProviderLogo } from "./ProviderLogo";
import { AzureSheet, BedrockHint, DirectKeySheet, GcpSheet } from "./ProviderSheets";
import { Button, Sheet, StatusPill, inputClass } from "./ui";

type Filter = "all" | "local" | "direct_api" | "cloud_platform";

// Short, factual descriptions. Presentation only; availability comes from the API.
const BLURB: Record<string, string> = {
    ollama: "Open models on your cluster. The default. No network egress.",
    vllm: "High-throughput serving on your own GPU nodes.",
    openai: "GPT models through the OpenAI API with your key.",
    anthropic: "Claude models through the Anthropic API.",
    google: "Gemini models through Google AI Studio.",
    xai: "Grok models from xAI.",
    mistral: "Mistral Large, Small and Codestral.",
    deepseek: "DeepSeek chat and reasoning models.",
    cohere: "Command models built for enterprise RAG.",
    ai21: "Jamba long-context hybrid models.",
    groq: "Very fast inference on open models.",
    together: "Open models hosted by Together AI.",
    bedrock: "Nova, Claude, Llama and more in your AWS account.",
    "azure-foundry": "Azure OpenAI in your subscription. Keyless.",
    vertex: "Gemini in your Google Cloud project. Keyless.",
    "oci-genai": "Oracle Cloud generative AI.",
    watsonx: "IBM watsonx.ai foundation models.",
    "alibaba-model-studio": "Qwen and more on Alibaba Cloud.",
};

const SOURCE: Record<Exclude<Filter, "all">, { label: string; card: string }> = {
    local: { label: "Local", card: "Local cluster" },
    direct_api: { label: "API key", card: "API key" },
    cloud_platform: { label: "Cloud platform", card: "Cloud platform" },
};

const RANK: Record<CardState, number> = { active: 0, connected: 1, available: 2, soon: 3 };

type Selected = { kind: "direct"; p: DirectProviderStatus } | { kind: "platform"; p: CloudPlatformStatus } | { kind: "vllm" } | null;
type CardItem = { id: string; name: string; source: Exclude<Filter, "all">; state: CardState; chips: string[]; meta?: string; action: string; open: () => void };

export default function AiSourcePanel({ onChanged, localModels = [], runtimeUp = null }: { onChanged: () => void; localModels?: string[]; runtimeUp?: boolean | null }) {
    const [data, setData] = useState<ProvidersResponse | null>(null);
    const [azure, setAzure] = useState<AzureConnection[]>([]);
    const [gcp, setGcp] = useState<GcpConnection[]>([]);
    const [gpus, setGpus] = useState<GpuResponse | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [note, setNote] = useState<string | null>(null);
    const [busy, setBusy] = useState<string | null>(null);
    const [filter, setFilter] = useState<Filter>("all");
    const [query, setQuery] = useState("");
    const [sort, setSort] = useState<"status" | "name">("status");
    const [view, setView] = useState<"grid" | "list">("grid");
    const [latency, setLatency] = useState<number | null>(null);
    const [selected, setSelected] = useState<Selected>(null);
    const [sheet, setSheet] = useState<"key" | "azure" | "gcp" | null>(null);

    const load = useCallback(async () => {
        setLoadError(null);
        try { setData(await getProviders()); } catch (e) { setData(null); setLoadError(e instanceof Error ? e.message : "AI Engine is not reachable"); return; }
        const [a, g, gp] = await Promise.allSettled([getAzureConnections(), getGcpConnections(), getGpus()]);
        setAzure(a.status === "fulfilled" ? a.value.connections : []);
        setGcp(g.status === "fulfilled" ? g.value.connections : []);
        setGpus(gp.status === "fulfilled" ? gp.value : null);
    }, []);
    useEffect(() => { load(); }, [load]);

    const run = useCallback(async (label: string, fn: () => Promise<void>) => {
        setBusy(label); setError(null); setNote(null);
        try { await fn(); await load(); onChanged(); } catch (e) { setError(e instanceof Error ? e.message : "The operation failed"); } finally { setBusy(null); }
    }, [load, onChanged]);

    const cards = useMemo<CardItem[]>(() => {
        if (!data) return [];
        const out: CardItem[] = [];
        for (const l of data.local) {
            const ollama = l.id === "ollama";
            out.push({
                id: l.id, name: l.name, source: "local",
                state: l.active ? "active" : ollama || l.available ? "connected" : "available",
                chips: ollama ? localModels : [],
                meta: ollama ? (runtimeUp === null ? undefined : runtimeUp ? `${localModels.length} model${localModels.length === 1 ? "" : "s"} installed` : "Ollama not reachable")
                    : l.available ? "Endpoint configured" : "Not deployed",
                action: ollama ? "Manage" : l.available ? "Manage" : "Deploy to cluster",
                open: () => ollama ? document.getElementById("tab-installed")?.click() : setSelected({ kind: "vllm" }),
            });
        }
        for (const p of data.direct) out.push({
            id: p.id, name: p.name, source: "direct_api", state: p.active ? "active" : p.has_key ? "connected" : "available",
            chips: p.models, meta: p.has_key ? "Key stored in a Kubernetes Secret" : undefined,
            action: p.has_key ? "Configure" : "Add API key", open: () => setSelected({ kind: "direct", p }),
        });
        for (const p of data.platforms) out.push({
            id: p.id, name: p.name, source: "cloud_platform",
            state: !p.available ? "soon" : p.active ? "active" : p.accounts.length ? "connected" : "available",
            chips: p.models, meta: p.accounts.length ? `${p.accounts.length} account${p.accounts.length === 1 ? "" : "s"} connected` : undefined,
            action: p.accounts.length ? "Configure" : "Connect", open: () => setSelected({ kind: "platform", p }),
        });
        return out;
    }, [data, localModels, runtimeUp]);

    if (loadError && !data) return <EmptyState error={loadError} onRetry={load} />;
    if (!data) return <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <div key={i} className="h-44 animate-pulse rounded-xl bg-slate-100" />)}</div>;

    const a = data.active;
    const activeCard = cards.find(c => c.state === "active");
    const activeName = activeCard?.name ?? a.chat_provider;
    const q = query.trim().toLowerCase();
    const shown = cards
        .filter(c => filter === "all" || c.source === filter)
        .filter(c => !q || `${c.name} ${c.id} ${BLURB[c.id] ?? ""} ${c.chips.join(" ")}`.toLowerCase().includes(q))
        .sort((x, y) => sort === "name" ? x.name.localeCompare(y.name) : RANK[x.state] - RANK[y.state] || x.name.localeCompare(y.name));
    const counts = { all: cards.length, local: 0, direct_api: 0, cloud_platform: 0 } as Record<Filter, number>;
    cards.forEach(c => counts[c.source]++);
    const isLocal = a.source === "local";
    const health = a.chat_provider === "ollama" ? (runtimeUp === null ? null : runtimeUp) : null;

    const configureActive = () => {
        if (a.chat_provider === "ollama") return document.getElementById("tab-installed")?.click();
        if (a.chat_provider === "vllm") return setSelected({ kind: "vllm" });
        const d = data.direct.find(x => x.id === a.chat_provider);
        if (d) return setSelected({ kind: "direct", p: d });
        const p = data.platforms.find(x => x.id === a.chat_provider);
        if (p) setSelected({ kind: "platform", p });
    };

    return <div className="space-y-5">
        {/* In-use hero */}
        <section className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-indigo-600 via-indigo-500 to-violet-500 p-5 text-white shadow-sm sm:p-6">
            <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-white/10 blur-3xl" aria-hidden />
            <div className="relative flex flex-wrap items-start gap-5">
                <div className="rounded-2xl bg-white p-1.5 shadow-sm"><ProviderLogo id={a.chat_provider} name={activeName} size={52} className="ring-0" /></div>
                <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-indigo-100"><Sparkles className="h-3.5 w-3.5" />Powering Tagent AI</p>
                    <p className="mt-1 text-2xl font-semibold tracking-tight">{activeName}</p>
                    <p className="mt-0.5 text-sm text-indigo-100">
                        <span className="font-mono">{a.chat_model}</span> · {isLocal ? "Local cluster" : SOURCE[a.source].label}{a.cloud_account ? ` · ${a.cloud_account}` : ""} · Embeddings: <span className="font-mono">{a.embedding_model}</span> (local)
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                        <HeroChip>{latency === null ? "Latency: run a test" : `${latency} ms last test`}</HeroChip>
                        {a.chat_provider === "ollama" && <HeroChip>{localModels.length} local model{localModels.length === 1 ? "" : "s"}</HeroChip>}
                        <HeroChip>Selection v{a.version}</HeroChip>
                        {isLocal ? <HeroChip><Lock className="h-3 w-3" />Data stays in your cluster</HeroChip>
                            : <HeroChip warn><ShieldAlert className="h-3 w-3" />Prompts are sent to {activeName}</HeroChip>}
                    </div>
                </div>
                <div className="flex flex-col items-end gap-3">
                    <div className="flex gap-2">
                        <button onClick={() => run("test:active", async () => { const r = await testProvider(a.chat_provider, a.chat_model, a.cloud_account); setLatency(r.latency_ms); setNote(`${activeName} answered in ${r.latency_ms} ms`); })}
                            disabled={busy !== null} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white px-3 text-xs font-semibold text-indigo-700 shadow-sm hover:bg-indigo-50 disabled:opacity-60">
                            {busy === "test:active" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Zap className="h-3.5 w-3.5" />}Test model
                        </button>
                        <button onClick={configureActive} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white/15 px-3 text-xs font-medium ring-1 ring-inset ring-white/30 hover:bg-white/25"><Settings2 className="h-3.5 w-3.5" />Configure</button>
                        <button onClick={load} aria-label="Refresh" className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white/15 ring-1 ring-inset ring-white/30 hover:bg-white/25"><RefreshCw className="h-3.5 w-3.5" /></button>
                    </div>
                    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset",
                        health === false ? "bg-red-500/25 ring-red-200/40" : "bg-white/15 ring-white/30")}>
                        <span className={cn("h-1.5 w-1.5 rounded-full", health === false ? "bg-red-300" : health ? "bg-emerald-300" : latency !== null ? "bg-emerald-300" : "bg-white/70")} />
                        {health === false ? "Ollama not reachable" : health || latency !== null ? "Active & reachable" : "Active · not tested"}
                    </span>
                </div>
            </div>
        </section>

        {error && <Banner tone="error" onClose={() => setError(null)}>{error}</Banner>}
        {note && <Banner tone="ok" onClose={() => setNote(null)}>{note}</Banner>}

        {/* Filter, search, sort, view */}
        <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex rounded-lg bg-slate-100 p-1" role="tablist" aria-label="Filter providers">
                    {(["all", "local", "direct_api", "cloud_platform"] as Filter[]).map(f => <button key={f} role="tab" aria-selected={filter === f} onClick={() => setFilter(f)}
                        className={cn("inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                            filter === f ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800")}>
                        {f === "all" ? "All" : SOURCE[f].label}<span className="rounded bg-slate-200/70 px-1 font-mono text-xs text-slate-500">{counts[f]}</span>
                    </button>)}
                </div>
                <p className="text-xs text-slate-500">You choose. Tagent never switches providers on its own.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[240px] flex-1 sm:max-w-md">
                    <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search models, providers…" aria-label="Search providers" className={`${inputClass} pl-9`} />
                </div>
                <div className="ml-auto flex items-center gap-2">
                    <div className="inline-flex rounded-lg ring-1 ring-inset ring-slate-200" role="group" aria-label="View">
                        <button onClick={() => setView("grid")} aria-pressed={view === "grid"} aria-label="Grid view" className={cn("rounded-l-lg p-2", view === "grid" ? "bg-slate-100 text-slate-900" : "text-slate-400 hover:text-slate-700")}><LayoutGrid className="h-4 w-4" /></button>
                        <button onClick={() => setView("list")} aria-pressed={view === "list"} aria-label="List view" className={cn("rounded-r-lg p-2", view === "list" ? "bg-slate-100 text-slate-900" : "text-slate-400 hover:text-slate-700")}><List className="h-4 w-4" /></button>
                    </div>
                    <label className="flex items-center gap-1.5 text-xs text-slate-500">Sort by
                        <select value={sort} onChange={e => setSort(e.target.value as typeof sort)} className="h-9 rounded-lg border-0 bg-white px-2 text-sm text-slate-700 ring-1 ring-inset ring-slate-200 focus:ring-2 focus:ring-indigo-500">
                            <option value="status">Active &amp; status</option><option value="name">Name</option>
                        </select></label>
                </div>
            </div>
        </div>

        {/* Gallery */}
        {shown.length === 0 ? <p className="rounded-xl bg-white py-12 text-center text-sm text-slate-500 ring-1 ring-inset ring-slate-200">No providers match “{query}”.</p>
            : view === "grid"
                ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    {shown.map(c => <ProviderCard key={c.id} id={c.id} name={c.name} description={BLURB[c.id] ?? ""} state={c.state} sourceLabel={c.id === "vllm" ? "Local serving" : SOURCE[c.source].card}
                        chips={c.chips} meta={c.meta} actionLabel={c.action} onClick={c.open} />)}
                </div>
                : <div className="divide-y divide-slate-100 overflow-hidden rounded-xl bg-white ring-1 ring-inset ring-slate-200">
                    {shown.map(c => <ProviderCard key={c.id} view="list" id={c.id} name={c.name} description={BLURB[c.id] ?? ""} state={c.state} sourceLabel={c.id === "vllm" ? "Local serving" : SOURCE[c.source].card}
                        chips={c.chips} meta={c.meta} actionLabel={c.action} onClick={c.open} />)}
                </div>}

        <GpuStrip gpus={gpus} />

        <p className="flex items-center gap-1.5 text-xs text-slate-500"><KeyRound className="h-3.5 w-3.5" />
            API keys and cloud connections are stored as Kubernetes Secrets in Tagent&apos;s namespace and are never returned by the API. Tagent never switches providers automatically.</p>

        {/* Detail sheet for the selected provider */}
        <DetailSheet selected={selected} onClose={() => setSelected(null)} data={data} azure={azure} gcp={gcp} run={run} busy={busy} setNote={setNote}
            onChanged={load} openKey={() => setSheet("key")} openAzure={() => setSheet("azure")} openGcp={() => setSheet("gcp")} />

        <DirectKeySheet provider={selected?.kind === "direct" ? selected.p : null} open={sheet === "key"} onClose={() => setSheet(null)} run={run} busy={busy} storageReady={data.storage.available} />
        {data.platforms.filter(p => p.id === "azure-foundry").map(p => <AzureSheet key={p.id} platform={p} connections={azure} open={sheet === "azure"} onClose={() => setSheet(null)} run={run} busy={busy} />)}
        {data.platforms.filter(p => p.id === "vertex").map(p => <GcpSheet key={p.id} platform={p} connections={gcp} open={sheet === "gcp"} onClose={() => setSheet(null)} run={run} busy={busy} />)}
    </div>;
}

function HeroChip({ children, warn }: { children: React.ReactNode; warn?: boolean }) {
    return <span className={cn("inline-flex items-center gap-1 rounded-md px-2 py-1 font-mono text-xs ring-1 ring-inset",
        warn ? "bg-amber-300/20 text-amber-50 ring-amber-200/40" : "bg-white/15 text-white ring-white/25")}>{children}</span>;
}


function DetailSheet({ selected, onClose, data, azure, gcp, run, busy, setNote, openKey, openAzure, openGcp, onChanged }: {
    selected: Selected; onClose: () => void; data: ProvidersResponse; azure: AzureConnection[]; gcp: GcpConnection[];
    run: (l: string, f: () => Promise<void>) => Promise<void>; busy: string | null; setNote: (s: string) => void;
    openKey: () => void; openAzure: () => void; openGcp: () => void; onChanged: () => void;
}) {
    const [model, setModel] = useState("");
    const [account, setAccount] = useState("");
    const [live, setLive] = useState<string[] | null>(null);
    useEffect(() => { setModel(""); setAccount(""); setLive(null); }, [selected]);
    if (!selected) return null;

    const a = data.active;
    let id: string, name: string, models: string[], accounts: string[] = [], ready: boolean, setup: React.ReactNode = null;
    if (selected.kind === "vllm") {
        const v = data.local.find(l => l.id === "vllm")!;
        id = "vllm"; name = v.name; models = []; ready = v.available;
        if (!ready) setup = <p className="text-sm text-slate-600">Set <code className="font-mono">vllm.enabled=true</code> (GPU nodes) or <code className="font-mono">vllm.endpoint</code> for OpenShift AI / KServe in your Helm values.</p>;
    } else if (selected.kind === "direct") {
        const p = data.direct.find(d => d.id === selected.p.id) ?? selected.p;
        id = p.id; name = p.name; models = p.models; ready = p.has_key;
        setup = <Button variant={p.has_key ? "secondary" : "primary"} onClick={openKey}><KeyRound className="h-4 w-4" />{p.has_key ? "Manage API key" : "Add API key"}</Button>;
    } else {
        const p = data.platforms.find(d => d.id === selected.p.id) ?? selected.p;
        id = p.id; name = p.name; models = p.models; accounts = p.accounts; ready = p.accounts.length > 0;
        if (p.id === "azure-foundry") {
            models = Array.from(new Set(azure.filter(c => !account || c.name === account).map(c => c.deployment)));
            setup = <Button variant={ready ? "secondary" : "primary"} onClick={openAzure}>{ready ? "Manage Azure connections" : "Connect Azure"}</Button>;
        } else if (p.id === "vertex") {
            models = Array.from(new Set(gcp.filter(c => !account || c.name === account).map(c => c.model)));
            setup = <Button variant={ready ? "secondary" : "primary"} onClick={openGcp}>{ready ? "Manage Google Cloud connections" : "Connect Google Cloud"}</Button>;
        } else if (p.id === "bedrock") setup = <BedrockHint />;
    }
    const options = Array.from(new Set([...(live ?? []), ...models]));
    const chosenAccount = account || accounts[0] || "";
    const chosenModel = model || options[0] || "";
    const isActive = a.chat_provider === id && a.chat_model === chosenModel && (a.cloud_account || "") === (accounts.length ? chosenAccount : "");
    const needsAccount = accounts.length > 0;

    return <Sheet open onClose={onClose} title={name} subtitle={BLURB[id]} icon={<ProviderLogo id={id} name={name} size={40} />}
        footer={ready ? <>
            <Button onClick={() => run(`test:${id}`, async () => { const r = await testProvider(id, chosenModel, chosenAccount); setNote(`${name} / ${chosenModel} answered in ${r.latency_ms} ms`); })} disabled={!chosenModel || busy !== null}>
                {busy === `test:${id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}Test
            </Button>
            <Button variant="primary" disabled={!chosenModel || isActive || busy !== null} onClick={() => {
                if (id !== "ollama" && id !== "vllm" && !window.confirm(`Use ${name} / ${chosenModel} for all Tagent AI features? Prompts and cluster context will be sent to ${name}.`)) return;
                run(`act:${id}`, async () => { await activateProvider(id, chosenModel, chosenAccount); setNote(`Tagent now uses ${name} / ${chosenModel}`); onClose(); });
            }}>{busy === `act:${id}` && <Loader2 className="h-4 w-4 animate-spin" />}{isActive ? "In use" : "Use this model"}</Button>
        </> : undefined}>
        <section>
            <p className="text-xs font-medium uppercase tracking-wider text-slate-500">Status</p>
            <div className="mt-2 flex items-center gap-2">
                {a.chat_provider === id ? <StatusPill tone="active">In use</StatusPill> : ready ? <StatusPill tone="ready">Connected</StatusPill> : <StatusPill tone="idle">Not connected</StatusPill>}
            </div>
        </section>
        {setup && <section className="space-y-2"><p className="text-xs font-medium uppercase tracking-wider text-slate-500">Setup</p>{setup}</section>}
        {ready && <section className="space-y-3">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-500">Model</p>
            {needsAccount && <label className="block"><span className="text-xs font-medium text-slate-700">Account</span>
                <select value={chosenAccount} onChange={e => { setAccount(e.target.value); setModel(""); }} className={`${inputClass} mt-1.5`}>{accounts.map(x => <option key={x}>{x}</option>)}</select></label>}
            <div className="flex gap-2">
                {options.length > 0
                    ? <select value={chosenModel} onChange={e => setModel(e.target.value)} aria-label="Model" className={`${inputClass} font-mono`}>{options.map(o => <option key={o}>{o}</option>)}</select>
                    : <input value={model} onChange={e => setModel(e.target.value.trim())} placeholder="model name" aria-label="Model" className={`${inputClass} font-mono`} />}
                {(selected.kind === "direct" || id === "bedrock" || id === "vllm") && <Button onClick={() => run(`list:${id}`, async () => {
                    const r = await getProviderModels(id, chosenAccount); setLive(r.models); setNote(`${r.models.length} models from ${name}`);
                })} disabled={busy !== null} title="Load models from the provider's API">{busy === `list:${id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : "Load"}</Button>}
            </div>
        </section>}
        {ready && chosenAccount && (id === "bedrock" || id === "azure-foundry" || id === "vertex") &&
            <ModelCatalog key={`${id}:${chosenAccount}`} providerId={id} account={chosenAccount} onPick={setModel} onChanged={onChanged} setNote={setNote} />}
    </Sheet>;
}

function Banner({ tone, children, onClose }: { tone: "ok" | "error"; children: React.ReactNode; onClose: () => void }) {
    return <div role={tone === "error" ? "alert" : "status"} className={cn("flex items-center gap-2 rounded-xl px-4 py-3 text-sm ring-1 ring-inset",
        tone === "ok" ? "bg-emerald-50 text-emerald-800 ring-emerald-600/20" : "bg-red-50 text-red-700 ring-red-600/20")}>
        {tone === "ok" ? <Check className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
        <span className="flex-1">{children}</span>
        <button onClick={onClose} aria-label="Dismiss" className="text-current/60 hover:text-current">×</button>
    </div>;
}

function EmptyState({ error, onRetry }: { error: string; onRetry: () => void }) {
    return <div className="flex flex-col items-center rounded-2xl bg-white px-6 py-16 text-center ring-1 ring-inset ring-slate-200">
        <div className="flex -space-x-2">{["ollama", "openai", "azure-foundry", "vertex"].map(id => <ProviderLogo key={id} id={id} name={id} size={40} className="ring-2 ring-white" />)}</div>
        <p className="mt-5 text-base font-semibold text-slate-900">AI providers are unavailable</p>
        <p className="mt-1 max-w-md text-sm text-slate-500">{error}. The provider list comes from the AI Engine. Install Tagent with Helm, or start the AI Engine, then try again.</p>
        <Button className="mt-5" onClick={onRetry}><RefreshCw className="h-4 w-4" />Try again</Button>
    </div>;
}

function GpuStrip({ gpus }: { gpus: GpuResponse | null }) {
    return <section className="flex flex-wrap items-center gap-4 rounded-xl bg-white p-4 ring-1 ring-inset ring-slate-200">
        <ProviderLogo id="nvidia" name="NVIDIA" size={40} />
        <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-900">GPU nodes</p>
            <p className="text-xs text-slate-500">{!gpus ? "Discovery service not reachable, so GPU nodes can't be read."
                : gpus.gpu_nodes === 0 ? "No GPU nodes found. Local models run on CPU. Add GPU nodes and set ollama.gpu.enabled=true to use them."
                    : `${gpus.total_gpus} GPU${gpus.total_gpus === 1 ? "" : "s"} on ${gpus.gpu_nodes} node${gpus.gpu_nodes === 1 ? "" : "s"}`}</p>
        </div>
        {gpus && gpus.nodes.length > 0 && <div className="flex flex-wrap gap-2">{gpus.nodes.map(n => <span key={n.name + n.resource} className="rounded-lg bg-slate-50 px-2.5 py-1 font-mono text-xs text-slate-600 ring-1 ring-inset ring-slate-200">{n.name} · {n.capacity}× {n.model || n.resource}</span>)}</div>}
    </section>;
}
