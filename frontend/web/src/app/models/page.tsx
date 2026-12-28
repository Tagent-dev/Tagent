"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
    deleteModel, getActiveModel, getInstalledModels,
    getModelCatalog, getModelRuntime, getPullStatus, pullModel,
    switchModel, testModel, type ActiveModelResponse,
    type InstalledModel, type LocalModelInfo, type ModelRuntimeResponse,
} from "@/lib/api";
import {
    AlertCircle, Brain, Check, ChevronDown, ChevronRight, Cloud, Download,
    HardDrive, Loader2, Package, Plus,
    RotateCcw, Server, Trash2, Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";
import AiSourcePanel from "@/components/models/AiSourcePanel";
import { SummaryCards } from "@/components/models/SummaryCards";

type Tab = "installed" | "catalog" | "cloud";
type PullState = Record<string, { status: string; progress: number; error?: string | null }>;

const categories = [
    { key: "small", label: "Small models", detail: "Fast, lower-memory chat models", icon: Zap },
    { key: "medium", label: "Medium models", detail: "Balanced quality and resource use", icon: Brain },
    { key: "large", label: "Large models", detail: "Higher-capability models for large nodes", icon: Server },
    { key: "embedding", label: "Embedding models", detail: "Local vectors for search and RAG", icon: HardDrive },
] as const;

function formatBytes(bytes: number) {
    if (!bytes) return "0 B";
    const units = ["B", "KB", "MB", "GB", "TB"];
    const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
    return `${(bytes / 1024 ** index).toFixed(1)} ${units[index]}`;
}

export default function ModelsPage() {
    const [tab, setTab] = useState<Tab>("cloud");
    const [catalog, setCatalog] = useState<LocalModelInfo[]>([]);
    const [installed, setInstalled] = useState<InstalledModel[]>([]);
    const [active, setActive] = useState<ActiveModelResponse | null>(null);
    const [runtime, setRuntime] = useState<ModelRuntimeResponse | null>(null);
    const [pulls, setPulls] = useState<PullState>({});
    const [expanded, setExpanded] = useState<string>("small");
    const [customModel, setCustomModel] = useState("");
    const [busy, setBusy] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [testResult, setTestResult] = useState<string | null>(null);

    const refresh = useCallback(async () => {
        setError(null);
        try {
            const [catalogData, activeData] = await Promise.all([getModelCatalog(), getActiveModel()]);
            setCatalog(catalogData.local_models);
            setActive(activeData);
        } catch (value) {
            setError(value instanceof Error ? value.message : "Model configuration is unavailable");
        }
        const [installedData, runtimeData] = await Promise.allSettled([getInstalledModels(), getModelRuntime()]);
        setInstalled(installedData.status === "fulfilled" ? installedData.value.models : []);
        setRuntime(runtimeData.status === "fulfilled" ? runtimeData.value : null);
        setLoading(false);
    }, []);

    useEffect(() => { refresh(); }, [refresh]);
    useEffect(() => {
        const ids = Object.entries(pulls).filter(([, value]) => value.status === "pulling").map(([id]) => id);
        if (!ids.length) return;
        const timer = window.setInterval(async () => {
            for (const id of ids) {
                try {
                    const state = await getPullStatus(id);
                    setPulls(current => ({ ...current, [id]: state }));
                    if (state.status === "ready" || state.status === "error") await refresh();
                } catch { /* transient polling failure */ }
            }
        }, 2000);
        return () => window.clearInterval(timer);
    }, [pulls, refresh]);

    const installedIds = useMemo(() => new Set(installed.map(item => item.id)), [installed]);
    const diskUsage = installed.reduce((sum, item) => sum + item.size, 0);
    const activeLocalIds = new Set([
        active?.chat_provider === "ollama" ? active.chat_model : "",
        active?.embedding_model ?? "",
    ]);

    async function run(label: string, operation: () => Promise<void>) {
        setBusy(label); setError(null); setTestResult(null);
        try { await operation(); } catch (value) { setError(value instanceof Error ? value.message : "The operation failed"); }
        finally { setBusy(null); }
    }

    async function startPull(modelId: string) {
        const id = modelId.trim(); if (!id) return;
        setPulls(current => ({ ...current, [id]: { status: "pulling", progress: 0 } }));
        await run(`pull:${id}`, async () => { await pullModel(id); setCustomModel(""); });
    }
    async function activate(modelId: string, modelType: "chat" | "embedding", providerId = "ollama") {
        await run(`activate:${providerId}:${modelId}`, async () => { await switchModel(modelId, modelType, providerId); await refresh(); });
    }
    async function removeModel(modelId: string) {
        if (!window.confirm(`Delete ${modelId} from Ollama?`)) return;
        await run(`delete:${modelId}`, async () => { await deleteModel(modelId); await refresh(); });
    }
    async function verify(modelType: "chat" | "embedding", providerId?: string, modelId?: string) {
        await run(`test:${providerId ?? modelType}`, async () => {
            const result = await testModel(modelType, providerId, modelId);
            setTestResult(`${result.provider_id} / ${result.model_id} responded in ${result.latency_ms} ms`);
        });
    }

    if (loading) return <div className="flex h-80 items-center justify-center gap-2 text-sm text-slate-500"><Loader2 className="h-5 w-5 animate-spin text-indigo-600" />Loading model inventory…</div>;

    return <div className="flex-1 overflow-y-auto bg-slate-50">
        <main className="mx-auto max-w-7xl space-y-6 p-5 sm:p-8">
            <header className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="page-heading">AI Models</h1>
                    <p className="mt-1 text-sm text-slate-500">Choose what powers Tagent: models in your cluster, your own API key, or your cloud&apos;s AI service.</p>
                </div>
            </header>

            <SummaryCards active={active} installed={installed} runtime={runtime} />

            {error && <div role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"><AlertCircle className="h-4 w-4 shrink-0" />{error}<button className="ml-auto" onClick={() => setError(null)} aria-label="Dismiss error">×</button></div>}
            {testResult && <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"><Check className="h-4 w-4" />{testResult}</div>}


            <nav className="flex gap-6 border-b border-slate-200" aria-label="AI model sections">
                {([{ id: "cloud", label: "AI source", icon: Cloud }, { id: "installed", label: `Local models${installed.length ? ` (${installed.length})` : ""}`, icon: Package }, { id: "catalog", label: "Model library", icon: Server }] as const).map(item =>
                    <button key={item.id} id={`tab-${item.id}`} onClick={() => setTab(item.id)} aria-current={tab === item.id ? "page" : undefined}
                        className={cn("-mb-px inline-flex items-center gap-2 border-b-2 px-0.5 pb-3 text-sm font-medium transition-colors",
                            tab === item.id ? "border-indigo-600 text-indigo-700" : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800")}>
                        <item.icon className="h-4 w-4" />{item.label}
                    </button>)}
            </nav>

            {tab === "installed" && <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
                <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                    <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3"><div><h2 className="text-sm font-semibold text-slate-900">Installed models</h2><p className="text-xs text-slate-500">Exact tags reported by Ollama · {formatBytes(diskUsage)} used · {runtime?.available ? `${runtime.loaded_models.length} loaded` : "Ollama unreachable"}</p></div></div>
                    {installed.length === 0 ? <div className="py-14 text-center"><Package className="mx-auto h-9 w-9 text-slate-300" /><p className="mt-3 text-sm font-medium text-slate-700">No local models reported</p><p className="mt-1 text-xs text-slate-500">Install from the catalog when Ollama is available.</p></div> : <div className="divide-y divide-slate-100">{installed.map(model => {
                        const isActive = activeLocalIds.has(model.id);
                        return <div key={model.id} className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-slate-50/70">
                            <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-slate-50">{model.model_type === "embedding" ? <HardDrive className="h-4 w-4 text-violet-600" /> : <Brain className="h-4 w-4 text-indigo-600" />}</span>
                            <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><span className="font-mono text-sm font-medium text-slate-900">{model.id}</span>{isActive && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">ACTIVE</span>}</div><p className="mt-0.5 text-xs text-slate-500">{model.size_human} · {model.parameter_size || model.family || "metadata unavailable"} · {model.quantization || "default quantization"}</p></div>
                            <div className="flex items-center gap-2">{!isActive && <button onClick={() => activate(model.id, model.model_type)} disabled={busy !== null} className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50">Activate</button>}<button onClick={() => verify(model.model_type, "ollama", model.id)} disabled={busy !== null} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50">Test</button><button aria-label={`Delete ${model.id}`} title={isActive ? "Switch away before deleting" : "Delete model"} onClick={() => removeModel(model.id)} disabled={isActive || busy !== null} className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-30"><Trash2 className="h-4 w-4" /></button></div>
                        </div>;
                    })}</div>}
                </section>
                <aside className="space-y-4"><div className="rounded-xl border border-slate-200 bg-white p-4"><h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><Plus className="h-4 w-4 text-indigo-600" />Pull custom model</h2><p className="mt-1 text-xs text-slate-500">Use an exact Ollama model name and tag.</p><input value={customModel} onChange={event => setCustomModel(event.target.value)} onKeyDown={event => event.key === "Enter" && startPull(customModel)} placeholder="model-name:tag" className="mt-3 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100" /><button onClick={() => startPull(customModel)} disabled={!customModel.trim() || !runtime?.available || busy !== null} className="mt-2 inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-40"><Download className="h-4 w-4" />Pull model</button></div>
                    <div className="rounded-xl border border-slate-200 bg-white p-4"><h2 className="text-sm font-semibold text-slate-900">Selection persistence</h2><p className="mt-2 text-xs leading-5 text-slate-500">{active?.persistence.configured ? `Stored by ${active.persistence.backend}.` : "Selection is process-local. Configure MODEL_SETTINGS_FILE or the Helm ConfigMap for restart durability."}</p><div className="mt-3 rounded-lg bg-slate-50 p-3 font-mono text-xs text-slate-600">version {active?.version ?? "—"}</div></div>
                </aside>
                {Object.entries(pulls).filter(([, item]) => item.status === "pulling" || item.status === "error").length > 0 && <div className="lg:col-span-2 space-y-2">{Object.entries(pulls).filter(([, item]) => item.status === "pulling" || item.status === "error").map(([id, item]) => <div key={id} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">{item.status === "pulling" ? <Loader2 className="h-4 w-4 animate-spin text-indigo-600" /> : <AlertCircle className="h-4 w-4 text-red-500" />}<span className="min-w-0 flex-1 truncate font-mono text-xs text-slate-700">{id}</span>{item.status === "pulling" ? <><div className="h-1.5 w-36 overflow-hidden rounded-full bg-slate-100"><div className="h-full bg-indigo-500" style={{ width: `${item.progress}%` }} /></div><span className="w-8 text-xs text-slate-500">{item.progress}%</span></> : <button onClick={() => startPull(id)} className="inline-flex items-center gap-1 text-xs font-semibold text-red-600"><RotateCcw className="h-3.5 w-3.5" />Retry</button>}</div>)}</div>}
            </div>}

            {tab === "catalog" && catalog.length === 0 && <div className="rounded-xl border border-slate-200 bg-white p-5"><p className="text-sm font-semibold text-slate-900">Model catalog unavailable</p><p className="mt-1 text-xs text-slate-500">The catalog comes from the AI Engine, which is not reachable. Start the AI Engine or install Tagent with Helm, then refresh.</p></div>}
            {tab === "catalog" && <div className="space-y-3">{categories.map(category => {
                const models = catalog.filter(item => item.category === category.key); const open = expanded === category.key;
                return <section key={category.key} className="overflow-hidden rounded-xl border border-slate-200 bg-white"><button onClick={() => setExpanded(open ? "" : category.key)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-slate-50"><span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-50"><category.icon className="h-4 w-4 text-indigo-600" /></span><div className="flex-1"><h2 className="text-sm font-semibold text-slate-900">{category.label}</h2><p className="text-xs text-slate-500">{category.detail}</p></div><span className="text-xs text-slate-500">{models.length}</span>{open ? <ChevronDown className="h-4 w-4 text-slate-400" /> : <ChevronRight className="h-4 w-4 text-slate-400" />}</button>{open && <div className="divide-y divide-slate-100 border-t border-slate-200">{models.map(model => { const hasModel = installedIds.has(model.id); const isActive = activeLocalIds.has(model.id); const pull = pulls[model.id]; return <div key={model.id} className="flex flex-wrap items-center gap-3 px-4 py-3"><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><span className="text-sm font-medium text-slate-900">{model.name}</span>{model.default && <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700 ring-1 ring-indigo-200">DEFAULT</span>}{isActive && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">ACTIVE</span>}{hasModel && !isActive && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">INSTALLED</span>}</div><p className="mt-1 text-xs text-slate-500">{model.description}</p><p className="mt-1 font-mono text-xs text-slate-400">{model.id} · {model.size}</p></div>{pull?.status === "pulling" ? <div className="flex items-center gap-2 text-xs text-indigo-700"><Loader2 className="h-4 w-4 animate-spin" />{pull.progress}%</div> : !hasModel ? <button onClick={() => startPull(model.id)} disabled={!runtime?.available || busy !== null} className="inline-flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-40"><Download className="h-3.5 w-3.5" />Install</button> : !isActive ? <button onClick={() => activate(model.id, model.category === "embedding" ? "embedding" : "chat")} disabled={busy !== null} className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40">Activate</button> : null}</div>; })}</div>}</section>;
            })}</div>}

            {tab === "cloud" && <AiSourcePanel onChanged={refresh} localModels={installed.filter(m => m.model_type === "chat").map(m => m.id)} runtimeUp={runtime ? runtime.available : null} />}
        </main>
    </div>;
}
