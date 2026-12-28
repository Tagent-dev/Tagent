"use client";

import { useState } from "react";
import { Check, Loader2, ShieldQuestion, X } from "lucide-react";
import { ApiError, rbacCanI, type RbacCheckResult } from "@/lib/api";

type Kind = "ServiceAccount" | "User" | "Group";

export function RbacAnalyzer() {
    const [kind, setKind] = useState<Kind>("ServiceAccount");
    const [name, setName] = useState("");
    const [namespace, setNamespace] = useState("default");
    const [results, setResults] = useState<RbacCheckResult[] | null>(null);
    const [asked, setAsked] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        try {
            const r = await rbacCanI({ kind, name: name.trim(), namespace: kind === "ServiceAccount" ? namespace.trim() : undefined });
            setResults(r.results);
            setAsked(kind === "ServiceAccount" ? `${namespace.trim()}/${name.trim()}` : name.trim());
        } catch (err) {
            setResults(null);
            setError(err instanceof ApiError && (err.status === 0 || err.status === 502)
                ? "The discovery service is not reachable, or it cannot create access reviews."
                : err instanceof Error ? err.message : "Request failed");
        } finally {
            setBusy(false);
        }
    };

    const allowed = results?.filter(r => r.allowed) ?? [];
    const field = "h-9 rounded-lg border border-border bg-white px-3 text-sm text-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-ring";

    return (
        <div className="scrollbar flex-1 overflow-y-auto bg-background px-5 py-5 sm:px-6">
            <form onSubmit={submit} className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-white p-4 shadow-card">
                <label className="text-xs font-medium text-slate-600">Subject type
                    <select value={kind} onChange={e => setKind(e.target.value as Kind)} className={`${field} mt-1 block`}>
                        <option value="ServiceAccount">Service account</option>
                        <option value="User">User</option>
                        <option value="Group">Group</option>
                    </select>
                </label>
                {kind === "ServiceAccount" && (
                    <label className="text-xs font-medium text-slate-600">Namespace
                        <input value={namespace} onChange={e => setNamespace(e.target.value)} required className={`${field} mt-1 block w-44 font-mono`} />
                    </label>
                )}
                <label className="text-xs font-medium text-slate-600">Name
                    <input value={name} onChange={e => setName(e.target.value)} required placeholder={kind === "ServiceAccount" ? "default" : kind === "User" ? "jane@example.com" : "system:masters"}
                        className={`${field} mt-1 block w-64 font-mono`} />
                </label>
                <button type="submit" disabled={busy || !name.trim()}
                    className="inline-flex h-9 items-center gap-2 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50">
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldQuestion className="h-4 w-4" />}Check access
                </button>
            </form>
            <p className="mt-2 text-xs text-slate-500">
                Each answer comes from the Kubernetes API server (SubjectAccessReview), so it includes every binding, group and aggregated role. Nothing is changed.
            </p>

            {error && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

            {results && (
                <section className="mt-5" aria-live="polite">
                    <h3 className="text-sm font-semibold text-slate-900">
                        <span className="font-mono">{asked}</span> can do {allowed.length} of {results.length} sensitive actions
                    </h3>
                    <ul className="mt-3 divide-y divide-border overflow-hidden rounded-xl border border-border bg-white">
                        {results.map((r, i) => (
                            <li key={i} className="flex items-center gap-3 px-4 py-2.5">
                                {r.error ? <span className="rounded-md bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">Unknown</span>
                                    : r.allowed ? <span className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700"><Check className="h-3 w-3" />Allowed</span>
                                        : <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700"><X className="h-3 w-3" />Denied</span>}
                                <span className="text-sm text-slate-900">{r.label || `${r.verb} ${r.resource}`}</span>
                                <span className="ml-auto font-mono text-xs text-slate-500">
                                    {r.verb} {r.group ? `${r.group}/` : ""}{r.resource}{r.subresource ? `/${r.subresource}` : ""}
                                </span>
                                {r.error && <span className="text-xs text-amber-700">{r.error}</span>}
                            </li>
                        ))}
                    </ul>
                </section>
            )}
        </div>
    );
}
