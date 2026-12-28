"use client";

import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { ApiError, getServices, type ServiceInfo } from "@/lib/api";
import { cn } from "@/lib/utils";

// Kubernetes Services list. Data: GET /api/v1/services (discovery scanner).

const TYPE_TONE: Record<string, string> = {
    ClusterIP: "border-slate-200 bg-slate-50 text-slate-700",
    NodePort: "border-indigo-200 bg-indigo-50 text-indigo-700",
    LoadBalancer: "border-violet-200 bg-violet-50 text-violet-700",
    ExternalName: "border-amber-200 bg-amber-50 text-amber-700",
};

export default function ServicesPage() {
    const [items, setItems] = useState<ServiceInfo[]>([]);
    const [state, setState] = useState<"loading" | "ready" | "error">("loading");
    const [error, setError] = useState("");
    const [query, setQuery] = useState("");
    const [type, setType] = useState("");

    useEffect(() => {
        let alive = true;
        const load = () => getServices()
            .then(r => { if (alive) { setItems(r || []); setState("ready"); } })
            .catch(e => { if (alive) { setState(s => (s === "ready" ? s : "error")); setError(e instanceof ApiError && (e.status === 0 || e.status === 502) ? "The discovery service is not reachable." : "Could not load services."); } });
        load();
        const id = setInterval(load, 30000);
        return () => { alive = false; clearInterval(id); };
    }, []);

    const types = useMemo(() => [...new Set(items.map(s => s.type))].sort(), [items]);
    const visible = useMemo(() => {
        const q = query.trim().toLowerCase();
        return items.filter(s => (!type || s.type === type) && (!q || `${s.name} ${s.namespace} ${s.cluster_ip} ${s.ports}`.toLowerCase().includes(q)));
    }, [items, query, type]);

    return (
        <div className="flex min-h-0 flex-1 flex-col bg-background">
            <div className="flex flex-wrap items-center gap-2 border-b border-border bg-white px-4 py-2.5">
                <div className="relative min-w-[200px] flex-1">
                    <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search services" aria-label="Search services"
                        className="h-8 w-full rounded-md border border-border bg-slate-50 pl-8 pr-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100" />
                </div>
                <div role="tablist" aria-label="Service type" className="flex gap-1 rounded-md bg-slate-100 p-0.5 text-xs font-medium">
                    {["", ...types].map(t => (
                        <button key={t || "all"} role="tab" aria-selected={type === t} onClick={() => setType(t)}
                            className={cn("rounded px-2.5 py-1 transition-colors", type === t ? "bg-white text-indigo-700 shadow-sm" : "text-slate-600 hover:text-slate-900")}>
                            {t || "All"}
                        </button>
                    ))}
                </div>
                <span className="font-mono text-xs text-slate-500">{visible.length} of {items.length}</span>
            </div>
            <div className="scrollbar min-h-0 flex-1 overflow-auto">
                {state === "loading" ? (
                    <div className="space-y-1.5 p-4">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-9 animate-pulse rounded bg-slate-100 motion-reduce:animate-none" />)}</div>
                ) : state === "error" ? (
                    <Empty title="Services unavailable" body={error} />
                ) : visible.length === 0 ? (
                    <Empty title={items.length ? "No matches" : "No services in this cluster"} body={items.length ? "Nothing matches the current filters." : "Services appear here once the discovery service scans the cluster."} />
                ) : (
                    <table className="w-full border-collapse text-left text-xs">
                        <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                            <tr className="border-b border-border">
                                <th scope="col" className="px-4 py-2">Name</th>
                                <th scope="col" className="px-4 py-2">Namespace</th>
                                <th scope="col" className="px-4 py-2">Type</th>
                                <th scope="col" className="px-4 py-2">Cluster IP</th>
                                <th scope="col" className="px-4 py-2">Ports</th>
                            </tr>
                        </thead>
                        <tbody>
                            {visible.map(s => (
                                <tr key={`${s.namespace}/${s.name}`} className="border-b border-border/70 bg-white hover:bg-indigo-50/30">
                                    <td className="px-4 py-2 font-medium text-slate-900">{s.name}</td>
                                    <td className="px-4 py-2 font-mono text-xs text-slate-600">{s.namespace}</td>
                                    <td className="px-4 py-2"><span className={cn("inline-flex rounded-full border px-2 py-0.5 text-xs font-medium", TYPE_TONE[s.type] || TYPE_TONE.ClusterIP)}>{s.type}</span></td>
                                    <td className="px-4 py-2 font-mono text-xs text-slate-600">{s.cluster_ip || "—"}</td>
                                    <td className="px-4 py-2 font-mono text-xs text-slate-600">{s.ports || "—"}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>
        </div>
    );
}

function Empty({ title, body }: { title: string; body: string }) {
    return (
        <div className="flex h-full min-h-[260px] items-center justify-center p-6">
            <div className="max-w-sm text-center">
                <p className="text-xs font-semibold text-slate-900">{title}</p>
                <p className="mt-1 text-xs text-slate-500">{body}</p>
            </div>
        </div>
    );
}
