"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Boxes, Filter, RefreshCw, Search, WifiOff, X } from "lucide-react";
import { ApiError, getResourceList, type WorkloadItem, type WorkloadKind } from "@/lib/api";
import { cn } from "@/lib/utils";

interface Props {
    kind?: WorkloadKind;
    endpoint?: string;
    clusterScoped?: boolean;
    statusLabel?: string;
    source?: string;
    noun: string;
    blurb: string;
    showReady?: boolean;
    detailLabel?: string;
    disabledTitle?: string;
}

const STATUS_TONE: Record<string, string> = {
    Ready: "bg-emerald-50 text-emerald-700 border-emerald-200",
    Active: "bg-emerald-50 text-emerald-700 border-emerald-200",
    Complete: "bg-emerald-50 text-emerald-700 border-emerald-200",
    Enforced: "bg-indigo-50 text-indigo-700 border-indigo-200",
    Running: "bg-emerald-50 text-emerald-700 border-emerald-200",
    Progressing: "bg-amber-50 text-amber-700 border-amber-200",
    Pending: "bg-amber-50 text-amber-700 border-amber-200",
    Suspended: "bg-slate-100 text-slate-600 border-slate-200",
    "Scaled to 0": "bg-slate-100 text-slate-600 border-slate-200",
    Terminating: "bg-amber-50 text-amber-700 border-amber-200",
    "Not ready": "bg-red-50 text-red-700 border-red-200",
    Failed: "bg-red-50 text-red-700 border-red-200",
};

function getFacets(items: WorkloadItem[], key: "status" | "namespace") {
    const counts = new Map<string, number>();
    for (const item of items) {
        const value = item[key] || "—";
        counts.set(value, (counts.get(value) || 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
}

export function ResourceTable({ kind, endpoint, clusterScoped, statusLabel = "Status", source = "discovery", noun, blurb, showReady = true, detailLabel = "Details", disabledTitle = "Not installed" }: Props) {
    const path = endpoint ?? "/api/v1/workloads/" + kind;
    const plural = noun.endsWith("s") ? noun + "es" : noun + "s";
    const [notInstalled, setNotInstalled] = useState("");
    const [items, setItems] = useState<WorkloadItem[]>([]);
    const [state, setState] = useState<"loading" | "ready" | "error">("loading");
    const [error, setError] = useState("");
    const [query, setQuery] = useState("");
    const [statuses, setStatuses] = useState<Set<string>>(new Set());
    const [namespaces, setNamespaces] = useState<Set<string>>(new Set());
    const [refreshing, setRefreshing] = useState(false);
    const [filterOpen, setFilterOpen] = useState(false);

    const load = useCallback(async (manual = false) => {
        if (manual) setRefreshing(true);
        try {
            const data = await getResourceList(path);
            setItems(data.items || []);
            setNotInstalled(data.installed === false ? data.message || "Not installed in this cluster." : "");
            setState("ready");
            setError("");
        } catch (error) {
            setState(current => current === "ready" ? current : "error");
            setError(error instanceof ApiError && (error.status === 0 || error.status === 502)
                ? "The " + source + " service is not reachable."
                : error instanceof Error ? error.message : "Could not load resources.");
        } finally {
            setRefreshing(false);
        }
    }, [path, source]);

    useEffect(() => {
        load();
        const id = setInterval(() => load(), 30000);
        return () => clearInterval(id);
    }, [load]);

    const statusFacet = useMemo(() => getFacets(items, "status"), [items]);
    const nsFacet = useMemo(() => getFacets(items, "namespace"), [items]);
    const isClusterScoped = clusterScoped ?? kind === "namespaces";
    const visible = useMemo(() => {
        const q = query.trim().toLowerCase();
        return items.filter(item =>
            (statuses.size === 0 || statuses.has(item.status || "—")) &&
            (namespaces.size === 0 || namespaces.has(item.namespace || "—")) &&
            (!q || [item.name, item.namespace, item.detail].join(" ").toLowerCase().includes(q)));
    }, [items, query, statuses, namespaces]);

    function toggle(set: Set<string>, setter: (next: Set<string>) => void, value: string) {
        const next = new Set(set);
        if (next.has(value)) next.delete(value); else next.add(value);
        setter(next);
    }

    function clear() {
        setQuery("");
        setStatuses(new Set());
        setNamespaces(new Set());
    }

    const applied = statuses.size + namespaces.size;
    const filtersOn = applied > 0 || query.length > 0;

    return (
        <div className="flex min-h-0 flex-1 flex-col bg-background p-4 sm:p-6">
            <div className="mb-5 flex shrink-0 flex-wrap items-center justify-between gap-3">
                <div>
                    <h2 className="page-heading">{plural}</h2>
                    <p className="mt-1.5 text-sm text-slate-500">{isClusterScoped ? "Cluster-scoped resources" : "Inventory across all namespaces"}</p>
                </div>
                <button onClick={() => load(true)} disabled={refreshing} className="action-secondary"><RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} />Refresh</button>
            </div>

            <section className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-white shadow-card">
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3.5">
                    <div className="relative min-w-[150px] flex-1 sm:max-w-md">
                        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input value={query} onChange={event => setQuery(event.target.value)} placeholder={"Search " + plural.toLowerCase() + "..."} aria-label={"Search " + plural.toLowerCase()}
                            className="search-input h-9 w-full rounded-lg pl-9 pr-3 text-sm" />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <button onClick={() => setFilterOpen(open => !open)} aria-expanded={filterOpen} aria-controls="resource-filters" className={cn("action-secondary", filterOpen && "border-indigo-300 bg-indigo-50 text-indigo-700")}><Filter className="h-4 w-4" />Filters{applied > 0 && <span className="rounded bg-indigo-100 px-1.5 text-xs text-indigo-700">{applied}</span>}</button>
                        {filtersOn && <button onClick={clear} className="inline-flex h-9 items-center gap-1 rounded-md px-2 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900"><X className="h-3.5 w-3.5" />Clear</button>}
                        <span aria-live="polite" className="text-xs text-slate-500">{state === "ready" ? visible.length + " of " + items.length : "—"} resources</span>
                    </div>
                </div>

                {filterOpen && <div id="resource-filters" className="grid max-h-[180px] shrink-0 gap-4 overflow-y-auto border-b border-border bg-slate-50/60 p-4 sm:grid-cols-2">
                    <Facet title={statusLabel} entries={statusFacet} selected={statuses} onToggle={value => toggle(statuses, setStatuses, value)} />
                    {!isClusterScoped && <Facet title="Namespace" entries={nsFacet} selected={namespaces} onToggle={value => toggle(namespaces, setNamespaces, value)} mono />}
                </div>}

                {state === "ready" && error && <p role="status" className="shrink-0 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-800">Showing the last successful snapshot. {error}</p>}
                <div className="scrollbar min-h-0 flex-1 overflow-auto">
                    {state === "loading" ? (
                        <div aria-label="Loading resources" className="space-y-2 p-4">{Array.from({ length: 6 }, (_, index) => <div key={index} className="h-11 animate-pulse rounded-lg bg-slate-100" />)}</div>
                    ) : state === "error" ? (
                        <Empty title={plural + " unavailable"} body={error} action={() => load(true)} />
                    ) : notInstalled ? (
                        <Empty title={disabledTitle} body={notInstalled} />
                    ) : items.length === 0 ? (
                        <Empty title={"No " + plural.toLowerCase() + " in this cluster"} body={blurb} />
                    ) : visible.length === 0 ? (
                        <Empty title="No matching resources" body="Adjust your search or filters to see more results." action={clear} actionLabel="Clear filters" />
                    ) : (
                        <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                            <thead className="sticky top-0 z-10 border-b border-border bg-slate-50 text-xs font-semibold text-slate-600">
                                <tr>
                                    <th scope="col" className="px-4 py-3">Name</th>
                                    {!isClusterScoped && <th scope="col" className="px-4 py-3">Namespace</th>}
                                    <th scope="col" className="px-4 py-3">{statusLabel}</th>
                                    {showReady && <th scope="col" className="px-4 py-3 text-right">Ready</th>}
                                    <th scope="col" className="px-4 py-3">{detailLabel}</th>
                                    <th scope="col" className="px-4 py-3 text-right">Age</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border/70">
                                {visible.map((item, index) => (
                                    <tr key={[item.namespace, item.name, index].join("/")} className="bg-white hover:bg-indigo-50/50">
                                        <td className="max-w-[260px] truncate px-4 py-3 font-medium text-slate-900" title={item.name}>{item.name}</td>
                                        {!isClusterScoped && <td className="px-4 py-3 font-mono text-xs text-slate-600">{item.namespace}</td>}
                                        <td className="px-4 py-3"><span className={cn("inline-flex items-center whitespace-nowrap rounded-md border px-2 py-1 text-xs font-medium", STATUS_TONE[item.status] || "border-slate-200 bg-slate-50 text-slate-600")}><span className="mr-1.5 h-1.5 w-1.5 rounded-full bg-current" />{item.status || "—"}</span></td>
                                        {showReady && <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-slate-700">{item.desired !== undefined ? (item.ready ?? 0) + "/" + item.desired : "—"}</td>}
                                        <td className="max-w-[340px] truncate px-4 py-3 text-slate-500" title={item.detail}>{item.detail || "—"}</td>
                                        <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs text-slate-500">{item.age || "—"}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </div>
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border bg-slate-50/60 px-4 py-2.5 text-xs text-slate-500">
                    <span>Source: {source}</span><span>Refreshes every 30 seconds</span>
                </div>
            </section>
        </div>
    );
}

function Facet({ title, entries, selected, onToggle, mono }: { title: string; entries: [string, number][]; selected: Set<string>; onToggle: (value: string) => void; mono?: boolean }) {
    return (
        <fieldset>
            <legend className="mb-2 text-xs font-semibold text-slate-700">{title}</legend>
            {entries.length === 0 && <p className="text-xs text-slate-500">No filters available</p>}
            <div className="flex flex-wrap gap-1.5">
                {entries.map(([value, count]) => <label key={value} className="flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-white px-2 py-1.5 text-xs text-slate-700 hover:border-indigo-300">
                    <input type="checkbox" checked={selected.has(value)} onChange={() => onToggle(value)} className="h-3.5 w-3.5 rounded accent-indigo-600" />
                    <span className={cn("max-w-[160px] truncate", mono && "font-mono")}>{value}</span><span className="text-slate-400">{count}</span>
                </label>)}
            </div>
        </fieldset>
    );
}

function Empty({ title, body, action, actionLabel = "Retry" }: { title: string; body: string; action?: () => void; actionLabel?: string }) {
    const Icon = action && actionLabel === "Retry" ? WifiOff : Boxes;
    return (
        <div className="flex h-full min-h-[240px] items-center justify-center p-6">
            <div className="max-w-sm text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-slate-50 text-slate-500"><Icon className="h-6 w-6" strokeWidth={1.6} /></div>
                <p className="mt-4 text-base font-semibold text-slate-900">{title}</p>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-500">{body}</p>
                {action && <button onClick={action} className="action-secondary mt-4">{actionLabel}</button>}
            </div>
        </div>
    );
}
