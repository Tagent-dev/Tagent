"use client";

import { useEffect, useState } from "react";
import { getAzureConnections, getGcpConnections, getProviderCatalog, getProviders, type ChatModelChoice } from "@/lib/api";

interface Option extends ChatModelChoice { label: string; group: string }

const key = (c: ChatModelChoice | null) => (c ? `${c.provider}|${c.account ?? ""}|${c.model}` : "");

/**
 * Pick the model for this chat. Lists only models the user already connected
 * (API keys, Azure deployments, enabled Vertex models). The default is the
 * model active for all of Tagent.
 */
export function ChatModelPicker({ value, onChange }: { value: ChatModelChoice | null; onChange: (c: ChatModelChoice | null) => void }) {
    const [options, setOptions] = useState<Option[]>([]);
    const [active, setActive] = useState("");

    useEffect(() => {
        let cancelled = false;
        (async () => {
            const out: Option[] = [];
            try {
                const p = await getProviders();
                setActive(`${p.active.chat_model}`);
                for (const d of p.direct) if (d.has_key) for (const m of d.models) out.push({ provider: d.id, model: m, label: m, group: d.name });
            } catch { /* AI Engine unreachable: only the default remains */ }
            const [az, gc] = await Promise.allSettled([getAzureConnections(), getGcpConnections()]);
            if (az.status === "fulfilled") {
                for (const c of az.value.connections) {
                    let deployed: string[] = [c.deployment];
                    try {
                        const cat = await getProviderCatalog("azure-foundry", c.name);
                        deployed = Array.from(new Set([c.deployment, ...cat.models.filter(m => m.state === "deployed").map(m => m.invoke_id)]));
                    } catch { /* catalog needs Contributor; fall back to the connection's deployment */ }
                    for (const m of deployed) out.push({ provider: "azure-foundry", account: c.name, model: m, label: m, group: `Azure · ${c.name}` });
                }
            }
            if (gc.status === "fulfilled") for (const c of gc.value.connections) for (const m of c.models ?? [c.model]) if (m)
                out.push({ provider: "vertex", account: c.name, model: m, label: m, group: `Vertex · ${c.name}` });
            if (!cancelled) setOptions(out);
        })();
        return () => { cancelled = true; };
    }, []);

    const groups = Array.from(new Set(options.map(o => o.group)));
    const isCloud = value !== null;
    return <label className="inline-flex items-center gap-2 text-xs text-slate-500">
        <span className={`h-1.5 w-1.5 rounded-full ${isCloud ? "bg-indigo-500" : "bg-emerald-500"}`} aria-hidden />
        <span className="sr-only">Model for this chat</span>
        <select value={key(value)} onChange={e => onChange(options.find(o => key(o) === e.target.value) ?? null)}
            title={isCloud ? "Prompts and cluster context are sent to this provider" : "Uses the model active for Tagent"}
            className="h-9 max-w-[245px] rounded-lg border border-border bg-white px-3 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20">
            <option value="">Default{active ? ` (${active})` : ""}</option>
            {groups.map(g => <optgroup key={g} label={g}>{options.filter(o => o.group === g).map(o => <option key={key(o)} value={key(o)}>{o.label}</option>)}</optgroup>)}
        </select>
    </label>;
}
