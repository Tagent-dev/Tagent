"use client";

import { useEffect, useState } from "react";
import { Cpu, HardDrive, Layers, Lock, ShieldAlert } from "lucide-react";
import { getProviders, type ActiveModelResponse, type InstalledModel, type ModelRuntimeResponse, type ProvidersResponse } from "@/lib/api";
import { cn } from "@/lib/utils";

function fmt(bytes: number) {
    if (!bytes) return "0 B";
    const u = ["B", "KB", "MB", "GB", "TB"];
    const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), u.length - 1);
    return `${(bytes / 1024 ** i).toFixed(1)} ${u[i]}`;
}

/**
 * Four summary cards above the tabs. Only real numbers: the active selection,
 * what Ollama reports, which providers are connected, and where prompts go.
 * Tagent does not record token throughput, so no throughput card is shown.
 */
export function SummaryCards({ active, installed, runtime }: { active: ActiveModelResponse | null; installed: InstalledModel[]; runtime: ModelRuntimeResponse | null }) {
    const [p, setP] = useState<ProvidersResponse | null>(null);
    useEffect(() => { getProviders().then(setP).catch(() => setP(null)); }, [active?.version]);

    const local = (p?.local ?? []).filter(l => l.id === "ollama" || l.available).length;
    const keys = (p?.direct ?? []).filter(d => d.has_key).length;
    const clouds = (p?.platforms ?? []).filter(x => x.accounts.length > 0).length;
    const connected = [...(p?.direct ?? []).filter(d => d.has_key).map(d => d.name), ...(p?.platforms ?? []).filter(x => x.accounts.length).map(x => x.name)];
    const source = p?.active.source ?? (active?.chat_provider === "ollama" || active?.chat_provider === "vllm" ? "local" : undefined);
    const isLocal = source === "local";
    const disk = installed.reduce((s, m) => s + m.size, 0);

    return <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card icon={Cpu} label="Active AI core"
            value={active ? `${active.chat_model}` : "—"}
            lines={[active ? `${active.chat_provider} · ${isLocal ? "local" : "external"}` : "AI Engine not reachable",
            active ? `Embeddings: ${active.embedding_model}` : ""]} dot={active ? "ok" : "bad"} mono />
        <Card icon={HardDrive} label="Local runtime"
            value={runtime === null ? "—" : runtime.available ? `${runtime.loaded_models.length} loaded · ${installed.length} installed` : "Ollama offline"}
            lines={[runtime?.available ? `${fmt(disk)} of model files` : runtime?.error ?? "Runtime status unknown",
            runtime?.available && runtime.loaded_models.length ? `In memory: ${runtime.loaded_models.map(m => m.id).join(", ")}` : "No model loaded in memory"]}
            dot={runtime === null ? "idle" : runtime.available ? "ok" : "bad"} />
        <Card icon={Layers} label="Configured providers"
            value={p ? `${local + keys + clouds} active source${local + keys + clouds === 1 ? "" : "s"}` : "—"}
            lines={[p ? `${local} local · ${keys} API key · ${clouds} cloud platform` : "Provider list unavailable",
            connected.length ? connected.slice(0, 3).join(", ") + (connected.length > 3 ? ` +${connected.length - 3}` : "") : "Only local models connected"]} dot={p ? "ok" : "idle"} />
        <Card icon={isLocal ? Lock : ShieldAlert} label="Data privacy"
            value={source === undefined ? "—" : isLocal ? "Data stays in cluster" : "Prompts leave the cluster"}
            lines={[source === undefined ? "Unknown until the AI Engine responds" : isLocal ? "Chat and embeddings run on your nodes" : `Chat goes to ${active?.chat_provider}; embeddings stay local`,
                "Credentials live only in Kubernetes Secrets"]} dot={source === undefined ? "idle" : isLocal ? "ok" : "warn"} />
    </div>;
}

function Card({ icon: Icon, label, value, lines, dot, mono }: {
    icon: React.ComponentType<{ className?: string }>; label: string; value: string; lines: string[]; dot: "ok" | "warn" | "bad" | "idle"; mono?: boolean;
}) {
    return <section className="rounded-xl bg-white p-4 ring-1 ring-inset ring-slate-200">
        <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500"><Icon className="h-3.5 w-3.5" />{label}</p>
        <p className={cn("mt-1.5 truncate text-base font-semibold text-slate-900", mono && "font-mono")} title={value}>{value}</p>
        {lines.filter(Boolean).map((l, i) => <p key={i} className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-slate-500" title={l}>
            {i === 0 && <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", { ok: "bg-emerald-500", warn: "bg-amber-500", bad: "bg-red-500", idle: "bg-slate-300" }[dot])} />}{l}</p>)}
    </section>;
}
