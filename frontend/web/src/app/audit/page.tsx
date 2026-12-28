"use client";

import { useEffect, useState } from "react";
import { getRemediationHistory, type RemediationResult } from "@/lib/api";
import { FileText, Loader2, WifiOff } from "lucide-react";

export default function AuditPage() {
    const [history, setHistory] = useState<RemediationResult[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        async function load() {
            try {
                const data = await getRemediationHistory();
                setHistory(data.history || []);
                setError(null);
            } catch (e: any) { setError(e.message); }
            finally { setLoading(false); }
        }
        load();
    }, []);

    return (
        <div className="min-h-0 flex-1 overflow-y-auto scrollbar bg-background">
            <header className="border-b border-border bg-white px-4 py-5 sm:px-6">
                <div className="flex items-center justify-between">
                    <div>
                        <h2 className="page-heading">Audit Log</h2>
                        <p className="text-sm text-slate-500 mt-0.5">{history.length} actions recorded</p>
                    </div>
                    {loading && <Loader2 className="w-4 h-4 text-slate-500 animate-spin" />}
                    {error && <WifiOff className="w-4 h-4 text-amber-400" />}
                </div>
            </header>
            <div className="px-6 py-5">
                {history.length === 0 && !loading ? (
                    <div className="text-center py-12">
                        <FileText className="w-8 h-8 text-slate-400 mx-auto mb-3" />
                        <p className="text-sm text-slate-600">{error ? "Cannot reach service" : "No audit entries yet"}</p>
                    </div>
                ) : (
                    <div className="rounded-lg border border-border overflow-hidden">
                        <table className="w-full text-xs">
                            <thead className="bg-[#ffffff] border-b border-border">
                                <tr>
                                    <th className="text-left px-4 py-2.5 text-[#64748b]">Action</th>
                                    <th className="text-left px-4 py-2.5 text-[#64748b]">Target</th>
                                    <th className="text-left px-4 py-2.5 text-[#64748b]">Status</th>
                                    <th className="text-left px-4 py-2.5 text-[#64748b]">Message</th>
                                    <th className="text-left px-4 py-2.5 text-[#64748b]">Time</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-zinc-800/50">
                                {history.map((r, i) => (
                                    <tr key={i} className="hover:bg-[#ffffff]">
                                        <td className="px-4 py-2.5 text-[#0f172a] font-mono">{r.action}</td>
                                        <td className="px-4 py-2.5 text-[#64748b] font-mono">{r.target}</td>
                                        <td className="px-4 py-2.5">
                                            <span className={`px-1.5 py-0.5 rounded text-xs font-semibold ${r.status === "success" ? "bg-emerald-500/10 text-emerald-400" : r.status === "failed" ? "bg-red-500/10 text-red-400" : "bg-amber-500/10 text-amber-400"}`}>{r.status}</span>
                                        </td>
                                        <td className="px-4 py-2.5 text-[#64748b] max-w-[200px] truncate">{r.message}</td>
                                        <td className="px-4 py-2.5 text-[#64748b]">{r.timestamp?.slice(0, 19)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
}
