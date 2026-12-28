"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Layers, Loader2, Lock, MoreHorizontal, Plus, Search, ShieldCheck, Trash2, Unplug } from "lucide-react";
import { ProviderLogo } from "@/components/models/ProviderLogo";
import { getProviderCatalog, type AwsAccount, type CatalogModel, type CloudStack } from "@/lib/api";
import { CopyIcon, Panel, Pill, inputClass, stackTone, timeAgo } from "./cloud-ui";

export type Stacks = Record<string, CloudStack[] | "error" | undefined>;

// What the connector role is allowed to do (mirrors templates/connector.yaml).
export const CONNECTOR_POLICY = [
    { scope: "Trust", detail: "sts:AssumeRole only by Tagent's principal, with your External ID" },
    { scope: "CloudFormation", detail: "Create, delete and describe stacks named tagent-*" },
    { scope: "IAM", detail: "Create and delete roles under the /tagent/ path only" },
];
export const BEDROCK_POLICY = ["bedrock:Converse", "bedrock:ConverseStream", "bedrock:InvokeModel", "bedrock:InvokeModelWithResponseStream",
    "bedrock:ListFoundationModels", "bedrock:GetFoundationModel", "bedrock:ListInferenceProfiles", "bedrock:GetInferenceProfile"];

export const bedrockStack = (s: Stacks[string]) => Array.isArray(s) ? s.find(x => x.name.endsWith("-bedrock-access") && !x.status.startsWith("DELETE_COMPLETE")) : undefined;

// ===== Connected accounts =====

export function AccountsTable({ accounts, stacks, busy, onCreateBedrock, onDisconnect, onSelect }: {
    accounts: AwsAccount[]; stacks: Stacks; busy: string | null;
    onCreateBedrock: (n: string) => void; onDisconnect: (n: string) => void; onSelect: (n: string) => void;
}) {
    const [menu, setMenu] = useState<string | null>(null);
    return <Panel title="Active cloud accounts" subtitle="Each account is a Kubernetes Secret holding a role ARN, External ID and region.">
        <div className="-mx-5 -my-5 overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-sm">
                <thead className="bg-slate-50/70 text-xs font-medium uppercase tracking-wide text-slate-500">
                    <tr>{["Status", "Account name / ID", "IAM role ARN", "Region", "CloudFormation stack", "Bedrock access", "Connected", ""].map(h => <th key={h} className="px-4 py-2.5">{h}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-slate-100">{accounts.map(a => {
                    const s = stacks[a.name];
                    const b = bedrockStack(s);
                    const status = s === "error" ? { tone: "bad" as const, label: "Role unreachable" } : { tone: "ok" as const, label: "Connected" };
                    return <tr key={a.name} className="align-top hover:bg-slate-50/60">
                        <td className="px-4 py-3"><Pill tone={status.tone}>{status.label}</Pill></td>
                        <td className="px-4 py-3"><button onClick={() => onSelect(a.name)} className="flex items-center gap-2 text-left hover:text-indigo-700">
                            <ProviderLogo id="aws" name="AWS" size={24} />
                            <span><span className="block font-mono text-xs font-medium text-slate-900">{a.name}</span><span className="block font-mono text-xs text-slate-500">{a.account_id}</span></span></button></td>
                        <td className="max-w-[280px] px-4 py-3"><span className="flex items-start gap-1 break-all font-mono text-xs text-slate-700">{a.role_arn}<CopyIcon text={a.role_arn} label="Copy role ARN" /></span></td>
                        <td className="px-4 py-3"><span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-700">{a.region}</span></td>
                        <td className="px-4 py-3">{s === undefined ? <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
                            : s === "error" ? <span className="text-xs text-red-600">Could not read stacks</span>
                                : s.length === 0 ? <span className="text-xs text-slate-500">No Tagent stacks</span>
                                    : s.map(st => <p key={st.name} className="font-mono text-xs"><span className="text-slate-800">{st.name}</span><br /><span className="text-slate-500">{st.status}</span></p>)}</td>
                        <td className="px-4 py-3">{b ? <Pill tone={stackTone(b.status)}>{b.status.endsWith("_COMPLETE") ? "Role ready" : b.status.replaceAll("_", " ").toLowerCase()}</Pill>
                            : <span className="text-xs text-slate-500">Not set up</span>}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">{timeAgo(a.created_at)}</td>
                        <td className="relative px-4 py-3 text-right">
                            <div className="flex justify-end gap-1.5">
                                {!b && <button onClick={() => onCreateBedrock(a.name)} disabled={busy !== null} className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-indigo-700 ring-1 ring-inset ring-indigo-200 hover:bg-indigo-50 disabled:opacity-40">
                                    {busy === `create:${a.name}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}Bedrock access</button>}
                                <button onClick={() => onSelect(a.name)} className="h-8 rounded-lg px-2.5 text-xs font-medium text-slate-700 ring-1 ring-inset ring-slate-200 hover:bg-slate-50">Manage</button>
                                <button onClick={() => setMenu(m => m === a.name ? null : a.name)} aria-label={`More for ${a.name}`} aria-expanded={menu === a.name} className="rounded-lg p-1.5 text-slate-500 ring-1 ring-inset ring-slate-200 hover:bg-slate-50"><MoreHorizontal className="h-4 w-4" /></button>
                            </div>
                            {menu === a.name && <div role="menu" className="absolute right-4 top-12 z-20 w-60 rounded-lg bg-white py-1 text-left shadow-lg ring-1 ring-slate-200">
                                <button role="menuitem" onClick={() => { setMenu(null); navigator.clipboard.writeText(`kubectl get secret tagent-cloud-aws-${a.name} -o jsonpath='{.data.role-arn}' | base64 -d`); }} className="block w-full px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50">Copy kubectl command</button>
                                <button role="menuitem" disabled={Array.isArray(s) && s.length > 0} onClick={() => { setMenu(null); onDisconnect(a.name); }}
                                    title={Array.isArray(s) && s.length > 0 ? "Delete this account's stacks first" : undefined}
                                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"><Unplug className="h-4 w-4" />Disconnect</button>
                            </div>}
                        </td>
                    </tr>;
                })}</tbody>
            </table>
        </div>
    </Panel>;
}

// ===== Bedrock model access (live catalog through the AI Engine) =====

export function BedrockModels({ accounts, stacks }: { accounts: AwsAccount[]; stacks: Stacks }) {
    const ready = accounts.filter(a => bedrockStack(stacks[a.name])?.status.endsWith("_COMPLETE"));
    const [account, setAccount] = useState("");
    const [models, setModels] = useState<CatalogModel[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [q, setQ] = useState("");
    const chosen = account || ready[0]?.name || "";
    useEffect(() => {
        if (!chosen) return;
        setModels(null); setError(null);
        getProviderCatalog("bedrock", chosen).then(r => setModels(r.models)).catch(e => { setError(e instanceof Error ? e.message : "Could not read Bedrock models"); setModels([]); });
    }, [chosen]);

    if (ready.length === 0) return <Panel title="AWS Bedrock model availability" subtitle="Live list from Bedrock in your account.">
        <p className="text-sm text-slate-600">No account has a ready Bedrock access role yet. Use <b>Bedrock access</b> on an account to create it with CloudFormation, then models appear here.</p>
    </Panel>;
    const shown = (models ?? []).filter(m => !q || `${m.name} ${m.publisher} ${m.id}`.toLowerCase().includes(q.toLowerCase()));
    return <Panel title="AWS Bedrock model availability" subtitle="Read live from Bedrock with the access role. Serverless models turn on at first use; some publishers need the AWS Marketplace terms first."
        action={ready.length > 1 ? <select value={chosen} onChange={e => setAccount(e.target.value)} aria-label="Account" className="h-8 rounded-lg px-2 text-xs ring-1 ring-inset ring-slate-200">{ready.map(a => <option key={a.name}>{a.name}</option>)}</select> : undefined}>
        <div className="relative mb-3 max-w-sm"><Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search models or publishers" aria-label="Search Bedrock models" className={`${inputClass} pl-9`} /></div>
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        {models === null ? <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Reading Bedrock catalog…</p>
            : <div className="grid gap-x-6 gap-y-1 md:grid-cols-2 xl:grid-cols-3">{shown.slice(0, 60).map(m => <div key={m.id} className="flex items-center justify-between gap-3 border-b border-slate-100 py-2">
                <div className="min-w-0"><p className="truncate text-sm font-medium text-slate-900" title={m.id}>{m.publisher} {m.name}</p>
                    <p className="truncate font-mono text-xs text-slate-500">{m.invoke_id || m.id}{m.lifecycle === "Legacy" ? " · legacy" : ""}</p></div>
                {m.invoke_id ? <Pill tone="ok">On demand</Pill> : <Pill tone="warn">Provisioned only</Pill>}
            </div>)}</div>}
        {models && shown.length > 60 && <p className="mt-2 text-xs text-slate-500">Showing 60 of {shown.length}. Search to narrow.</p>}
        <Link href="/models" className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline">Use a Bedrock model on AI Models<ArrowUpRight className="h-3.5 w-3.5" /></Link>
    </Panel>;
}

// ===== CloudFormation stacks =====

export function StacksPanel({ accounts, stacks, busy, onDelete, onCreateBedrock }: {
    accounts: AwsAccount[]; stacks: Stacks; busy: string | null; onDelete: (acct: string, stack: string) => void; onCreateBedrock: (n: string) => void;
}) {
    return <div className="space-y-4">{accounts.map(a => {
        const s = stacks[a.name];
        return <Panel key={a.name} title={`Stacks in ${a.name}`} subtitle={`AWS account ${a.account_id} · ${a.region}. Tagent only manages stacks named tagent-* and tagged managed-by=tagent.`}
            action={!bedrockStack(s) ? <button onClick={() => onCreateBedrock(a.name)} disabled={busy !== null} className="inline-flex h-8 items-center gap-1 rounded-lg bg-indigo-600 px-3 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-40"><Plus className="h-3.5 w-3.5" />Create Bedrock access</button> : undefined}>
            {s === undefined ? <p className="text-sm text-slate-500">Loading stacks…</p>
                : s === "error" ? <p className="text-sm text-red-600">Could not read stacks. Check that the connector role still exists in AWS.</p>
                    : s.length === 0 ? <p className="text-sm text-slate-500">No Tagent stacks in this account.</p>
                        : <ul className="divide-y divide-slate-100">{s.map(st => <li key={st.name} className="flex flex-wrap items-start gap-3 py-3">
                            <Layers className="mt-0.5 h-4 w-4 text-slate-400" />
                            <div className="min-w-0 flex-1">
                                <p className="font-mono text-xs font-medium text-slate-900">{st.name}</p>
                                {st.reason && <p className="mt-0.5 text-xs text-slate-500">{st.reason}</p>}
                                {st.outputs && Object.entries(st.outputs).map(([k, v]) => <p key={k} className="mt-0.5 flex items-start gap-1 break-all font-mono text-xs text-slate-600"><span className="text-slate-400">{k}</span> {v}<CopyIcon text={v} label={`Copy ${k}`} /></p>)}
                            </div>
                            <Pill tone={stackTone(st.status)}>{st.status}</Pill>
                            {!st.status.startsWith("DELETE") && <button onClick={() => onDelete(a.name, st.name)} disabled={busy !== null} aria-label={`Delete ${st.name}`} className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30"><Trash2 className="h-4 w-4" /></button>}
                        </li>)}</ul>}
        </Panel>;
    })}</div>;
}

// ===== Security =====

export function SecurityPanel() {
    return <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Connector role (deployed once by you)" subtitle="templates/connector.yaml">
            <ul className="space-y-3">{CONNECTOR_POLICY.map(p => <li key={p.scope} className="flex gap-3">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-emerald-50 text-emerald-700"><ShieldCheck className="h-3.5 w-3.5" /></span>
                <div><p className="text-sm font-medium text-slate-900">{p.scope}</p><p className="text-xs text-slate-600">{p.detail}</p></div></li>)}</ul>
        </Panel>
        <Panel title="Bedrock access role (created by Tagent)" subtitle="templates/bedrock-access.yaml">
            <div className="flex flex-wrap gap-1.5">{BEDROCK_POLICY.map(p => <span key={p} className="rounded-md bg-slate-50 px-2 py-1 font-mono text-xs text-slate-700 ring-1 ring-inset ring-slate-200">{p}</span>)}</div>
            <p className="mt-3 text-xs text-slate-500">Resource scope is every model in the account. No write access to anything except Bedrock inference.</p>
        </Panel>
        <Panel title="How credentials are handled" className="lg:col-span-2">
            <ol className="grid gap-3 text-sm text-slate-700 md:grid-cols-2">
                {["Tagent runs under its own AWS identity (EKS IRSA). It holds no static access keys.",
                    "Your connector role trusts only that identity, and only with this account's unique External ID.",
                    "The role ARN, External ID and region live in the Kubernetes Secret tagent-cloud-aws-<name>.",
                    "After connecting, the External ID never goes back to the browser, and AWS error text is scrubbed of it.",
                    "Tagent deletes only stacks it created (tagent-*, tagged managed-by=tagent). Disconnect is refused while stacks exist.",
                    "Create, delete and disconnect require an admin. Responses bypass the gateway cache."].map((t, i) =>
                        <li key={i} className="flex gap-2.5"><span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-xs font-semibold text-indigo-700">{i + 1}</span>{t}</li>)}
            </ol>
            <p className="mt-4 flex items-center gap-1.5 text-xs text-slate-500"><Lock className="h-3.5 w-3.5" />CloudFormation can&apos;t accept Marketplace terms for third-party models; AWS does that on first use or in the Bedrock console.</p>
        </Panel>
    </div>;
}
