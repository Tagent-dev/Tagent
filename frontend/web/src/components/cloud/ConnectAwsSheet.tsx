"use client";

import { useEffect, useState } from "react";
import { Download, ExternalLink, Loader2, ShieldCheck, X } from "lucide-react";
import { ProviderLogo } from "@/components/models/ProviderLogo";
import { awsBootstrap, connectAwsAccount, connectAwsSameAccount, type AwsBootstrap } from "@/lib/api";
import { CopyIcon, inputClass } from "./cloud-ui";

/** Right-side sheet: create the connector role in AWS, then paste its ARN. */
export function ConnectAwsSheet({ open, onClose, onConnected }: { open: boolean; onClose: () => void; onConnected: (name: string) => void }) {
    const [boot, setBoot] = useState<AwsBootstrap | null>(null);
    const [form, setForm] = useState({ name: "", role_arn: "", region: "us-east-1" });
    const [busy, setBusy] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!open) return;
        setError(null); setBoot(null);
        awsBootstrap(form.region).then(setBoot).catch(e => setError(e instanceof Error ? e.message : "Cloud service is unreachable"));
        const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);
    if (!open) return null;

    const run = async (label: string, fn: () => Promise<void>) => {
        setBusy(label); setError(null);
        try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : "The operation failed"); } finally { setBusy(null); }
    };
    const download = () => {
        if (!boot) return;
        const url = URL.createObjectURL(new Blob([boot.connector_template], { type: "text/yaml" }));
        const a = document.createElement("a"); a.href = url; a.download = "tagent-connector.yaml"; a.click(); URL.revokeObjectURL(url);
    };
    const connect = () => run("connect", async () => {
        if (!boot) return;
        await connectAwsAccount({ ...form, external_id: boot.external_id });
        onConnected(form.name); setForm({ name: "", role_arn: "", region: "us-east-1" });
    });
    const same = () => run("same", async () => {
        await connectAwsSameAccount(form.name, form.region); onConnected(form.name); setForm({ name: "", role_arn: "", region: "us-east-1" });
    });

    return <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Connect AWS account">
        <div className="absolute inset-0 bg-slate-900/25 animate-fade-in" onClick={onClose} />
        <aside className="relative flex h-full w-full max-w-[560px] flex-col bg-white shadow-2xl animate-fade-in motion-reduce:animate-none">
            <header className="flex items-start gap-3 border-b border-slate-200 px-6 py-5">
                <ProviderLogo id="aws" name="AWS" size={36} />
                <div className="min-w-0 flex-1"><h2 className="text-base font-semibold text-slate-900">Connect AWS account</h2>
                    <p className="mt-0.5 text-sm text-slate-500">A role in your account that trusts only Tagent, with a unique External ID. No access keys.</p></div>
                <button onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X className="h-4 w-4" /></button>
            </header>
            <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
                {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
                {!boot && !error && <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Generating External ID…</p>}
                {boot && <>
                    <Step n={1} title="Create the connector role in AWS (once per account)">
                        <p className="text-xs text-slate-500">{boot.launch_url ? "Opens CloudFormation with everything filled in. Tick the IAM acknowledgement and click Create stack."
                            : "One-click launch needs cloud.aws.connectorTemplateUrl. Download the template and upload it in CloudFormation → Create stack."}</p>
                        <div className="flex flex-wrap gap-2">
                            {boot.launch_url && <a href={boot.launch_url} target="_blank" rel="noreferrer noopener" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#ff9900] px-3 text-sm font-semibold text-slate-950 hover:brightness-95"><ExternalLink className="h-4 w-4" />Launch in AWS</a>}
                            <button onClick={download} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-slate-700 ring-1 ring-inset ring-slate-200 hover:bg-slate-50"><Download className="h-4 w-4" />Download template</button>
                        </div>
                        <dl className="space-y-2 rounded-lg bg-slate-50 p-3 text-xs ring-1 ring-inset ring-slate-200">
                            <div><dt className="text-slate-500">TagentPrincipalArn</dt><dd className="flex items-start gap-1 break-all font-mono text-slate-800">{boot.principal_arn}<CopyIcon text={boot.principal_arn} label="Copy principal ARN" /></dd></div>
                            <div><dt className="text-slate-500">ExternalId</dt><dd className="flex items-start gap-1 break-all font-mono text-slate-800">{boot.external_id}<CopyIcon text={boot.external_id} label="Copy External ID" /></dd></div>
                        </dl>
                    </Step>
                    <Step n={2} title="Paste the stack's RoleArn output">
                        <label className="block"><span className="text-xs font-medium text-slate-700">Account name</span>
                            <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value.toLowerCase() }))} placeholder="prod" className={`${inputClass} mt-1`} /></label>
                        <label className="block"><span className="text-xs font-medium text-slate-700">Role ARN</span>
                            <input value={form.role_arn} onChange={e => setForm(f => ({ ...f, role_arn: e.target.value.trim() }))} placeholder="arn:aws:iam::123456789012:role/tagent/tagent-connector" className={`${inputClass} mt-1 font-mono text-xs`} /></label>
                        <label className="block"><span className="text-xs font-medium text-slate-700">Region</span>
                            <input value={form.region} onChange={e => setForm(f => ({ ...f, region: e.target.value.trim() }))} className={`${inputClass} mt-1 font-mono text-xs`} /></label>
                    </Step>
                    <p className="flex items-start gap-1.5 text-xs text-slate-500"><ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />Tagent assumes the role before saving. The role ARN and External ID go to a Kubernetes Secret and never return to the browser.</p>
                </>}
            </div>
            <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50/60 px-6 py-4">
                {boot?.same_account && <button onClick={same} disabled={!form.name || busy !== null} className="mr-auto h-9 rounded-lg px-3 text-sm font-medium text-indigo-700 ring-1 ring-inset ring-indigo-200 hover:bg-indigo-50 disabled:opacity-40">Use this cluster&apos;s AWS account</button>}
                <button onClick={onClose} className="h-9 rounded-lg px-3 text-sm font-medium text-slate-700 ring-1 ring-inset ring-slate-200 hover:bg-white">Cancel</button>
                <button onClick={connect} disabled={!boot || !form.name || !form.role_arn || busy !== null} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-40">
                    {busy === "connect" && <Loader2 className="h-4 w-4 animate-spin" />}Verify and connect</button>
            </footer>
        </aside>
    </div>;
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
    return <div className="flex gap-3">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-xs font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-600/20">{n}</span>
        <div className="min-w-0 flex-1 space-y-2.5"><p className="text-sm font-medium text-slate-900">{title}</p>{children}</div>
    </div>;
}
