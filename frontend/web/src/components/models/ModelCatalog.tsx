"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Search } from "lucide-react";
import { Button } from "./ui";
import {
    disableGcpModel, enableGcpModel, getProviderCatalog, installAzureModel, removeAzureModel, type CatalogModel,
} from "@/lib/api";

const STATE_LABEL: Record<CatalogModel["state"], string> = { available: "Available", enabled: "Enabled", deployed: "Installed" };

/**
 * Live list of the models a cloud offers right now. Install (Azure), enable
 * (Google) or just pick (Bedrock). Nothing here is hard-coded: the list comes
 * from the provider's own API through the AI Engine.
 */
export function ModelCatalog({ providerId, account, onPick, onChanged, setNote }: {
    providerId: "bedrock" | "azure-foundry" | "vertex"; account: string;
    onPick: (invokeId: string) => void; onChanged: () => void; setNote: (s: string) => void;
}) {
    const [items, setItems] = useState<CatalogModel[] | null>(null);
    const [error, setError] = useState("");
    const [query, setQuery] = useState("");
    const [busy, setBusy] = useState<string | null>(null);

    const load = useCallback(async () => {
        setItems(null); setError("");
        try { setItems((await getProviderCatalog(providerId, account)).models); }
        catch (e) { setError(e instanceof Error ? e.message : "Could not load models"); setItems([]); }
    }, [providerId, account]);
    useEffect(() => { if (account) void load(); }, [load, account]);

    const act = async (key: string, fn: () => Promise<string>) => {
        setBusy(key);
        try { setNote(await fn()); await load(); onChanged(); }
        catch (e) { setError(e instanceof Error ? e.message : "Action failed"); }
        finally { setBusy(null); }
    };

    const q = query.trim().toLowerCase();
    const shown = (items ?? []).filter(m => !q || `${m.name} ${m.publisher}`.toLowerCase().includes(q));

    return <section className="space-y-3">
        <div className="flex items-center justify-between">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-500">Available models</p>
            <button onClick={() => void load()} className="text-xs text-indigo-600 hover:underline">Refresh</button>
        </div>
        <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search models" aria-label="Search models"
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20" />
        </div>
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
        {items === null && <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Loading from {providerId}…</p>}
        {items !== null && shown.length === 0 && !error && <p className="text-sm text-slate-500">No models found.</p>}
        <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto rounded-xl ring-1 ring-inset ring-slate-200">
            {shown.map(m => {
                const key = `${m.id}:${m.version}`;
                const on = m.state !== "available";
                const legacy = m.lifecycle && !["GenerallyAvailable", "ACTIVE", ""].includes(m.lifecycle);
                return <li key={key} className="flex items-center gap-3 px-3 py-2.5">
                    <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-slate-900">{m.name}{m.version && <span className="ml-1 font-mono text-xs text-slate-400">{m.version}</span>}</p>
                        <p className="truncate text-xs text-slate-500">{m.publisher}{legacy ? ` · ${m.lifecycle}` : ""}{m.notes ? ` · ${m.notes}` : ""}</p>
                    </div>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${on ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{STATE_LABEL[m.state]}</span>
                    {providerId === "azure-foundry" && (on
                        ? <Button disabled={busy !== null} onClick={() => void act(`rm:${key}`, async () => { await removeAzureModel(account, m.invoke_id); return `Removed ${m.name}`; })}>{busy === `rm:${key}` ? <Loader2 className="h-4 w-4 animate-spin" /> : "Remove"}</Button>
                        : <Button disabled={busy !== null || !m.installable} onClick={() => void act(`in:${key}`, async () => (await installAzureModel(account, m.id, m.version)).note)}>{busy === `in:${key}` ? <Loader2 className="h-4 w-4 animate-spin" /> : "Install"}</Button>)}
                    {providerId === "vertex" && (on
                        ? <Button disabled={busy !== null} onClick={() => void act(`rm:${key}`, async () => { await disableGcpModel(account, m.id); return `Disabled ${m.name}`; })}>{busy === `rm:${key}` ? <Loader2 className="h-4 w-4 animate-spin" /> : "Disable"}</Button>
                        : <Button disabled={busy !== null} onClick={() => void act(`in:${key}`, async () => { await enableGcpModel(account, m.id); return `Enabled ${m.name}`; })}>{busy === `in:${key}` ? <Loader2 className="h-4 w-4 animate-spin" /> : "Enable"}</Button>)}
                    {providerId === "bedrock" && <Button disabled={!m.invoke_id} onClick={() => onPick(m.invoke_id)}>Select</Button>}
                    {providerId !== "bedrock" && on && <Button onClick={() => onPick(m.invoke_id || m.id)}>Select</Button>}
                </li>;
            })}
        </ul>
        {providerId === "bedrock" && <p className="text-xs text-slate-500">Bedrock turns a model on at its first call. The first call to a third-party model can take a few minutes while AWS Marketplace finishes the subscription.</p>}
    </section>;
}
