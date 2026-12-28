"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowUpRight, Check, Cloud, Plus, RefreshCw } from "lucide-react";
import {
    createAwsStack, deleteAwsStack, disconnectAwsAccount, getAwsAccounts, getAwsStacks, getAzureConnections, getCloudHost, getGcpConnections,
    type AwsAccount, type AzureConnection, type CloudHost, type GcpConnection,
} from "@/lib/api";
import { cn } from "@/lib/utils";
import { ProviderLogo } from "@/components/models/ProviderLogo";
import { ConnectAwsSheet } from "@/components/cloud/ConnectAwsSheet";
import { AccountsTable, BedrockModels, SecurityPanel, StacksPanel, type Stacks } from "@/components/cloud/CloudTabs";
import { HostCloudCard, identityState } from "@/components/cloud/HostCloud";
import { Panel, Pill } from "@/components/cloud/cloud-ui";

type Tab = "accounts" | "bedrock" | "stacks" | "security";

export default function CloudAccountsPage() {
    const [host, setHost] = useState<CloudHost | null>(null);
    const [hostError, setHostError] = useState<string | null>(null);
    const [checking, setChecking] = useState(false);
    const [aws, setAws] = useState<AwsAccount[] | null>(null);
    const [azure, setAzure] = useState<AzureConnection[]>([]);
    const [gcp, setGcp] = useState<GcpConnection[]>([]);
    const [stacks, setStacks] = useState<Stacks>({});
    const [error, setError] = useState<string | null>(null);
    const [note, setNote] = useState<string | null>(null);
    const [busy, setBusy] = useState<string | null>(null);
    const [tab, setTab] = useState<Tab>("accounts");
    const [connectOpen, setConnectOpen] = useState(false);

    const loadStacks = useCallback(async (name: string) => {
        try { const r = await getAwsStacks(name); setStacks(s => ({ ...s, [name]: r.stacks })); }
        catch { setStacks(s => ({ ...s, [name]: "error" })); }
    }, []);
    const loadHost = useCallback(async (refresh = false) => {
        setChecking(true);
        try { setHost(await getCloudHost(refresh)); setHostError(null); }
        catch (e) { setHostError(e instanceof Error ? e.message : "Cloud service is unreachable"); }
        setChecking(false);
    }, []);
    const loadAccounts = useCallback(async () => {
        const [a, az, g] = await Promise.allSettled([getAwsAccounts(), getAzureConnections(), getGcpConnections()]);
        if (a.status === "fulfilled") { setAws(a.value.accounts); a.value.accounts.forEach(x => loadStacks(x.name)); } else setAws([]);
        setAzure(az.status === "fulfilled" ? az.value.connections : []);
        setGcp(g.status === "fulfilled" ? g.value.connections : []);
    }, [loadStacks]);
    const refresh = useCallback(() => { void loadHost(true); void loadAccounts(); }, [loadHost, loadAccounts]);
    useEffect(() => { void loadHost(); void loadAccounts(); }, [loadHost, loadAccounts]);

    const run = async (label: string, fn: () => Promise<void>) => {
        setBusy(label); setError(null); setNote(null);
        try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : "The operation failed"); } finally { setBusy(null); }
    };
    const createBedrock = (name: string) => run(`create:${name}`, async () => { await createAwsStack(name, "bedrock-access"); setNote(`Creating Bedrock access in ${name}. About a minute.`); await loadStacks(name); });
    const deleteStack = (acct: string, stack: string) => {
        if (!window.confirm(`Delete CloudFormation stack ${stack}? This removes every AWS resource it created.`)) return;
        run(`del:${stack}`, async () => { await deleteAwsStack(acct, stack); setNote(`Deleting ${stack}.`); await loadStacks(acct); });
    };
    const disconnect = (name: string) => {
        if (!window.confirm(`Disconnect ${name}? Its Kubernetes Secret is deleted. The connector role in AWS stays until you delete that stack.`)) return;
        run(`disc:${name}`, async () => { await disconnectAwsAccount(name); setNote(`${name} disconnected.`); await loadAccounts(); });
    };

    const awsList = useMemo(() => aws ?? [], [aws]);
    const extra = awsList.length + azure.length + gcp.length;
    const st = host ? identityState(host) : null;

    return <div className="flex-1 overflow-y-auto bg-slate-50/60">
        <main className="mx-auto max-w-7xl space-y-5 p-5 sm:p-6">
            <header className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <p className="mb-1 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-indigo-600"><Cloud className="h-3.5 w-3.5" />Platform</p>
                    <h1 className="page-heading">Cloud accounts</h1>
                    <p className="mt-1 max-w-3xl text-sm text-slate-500">Tagent connects to the cloud it is installed in automatically, using the cluster&apos;s workload identity. Add other accounts only if you want Tagent to work across them.</p>
                </div>
                <button onClick={refresh} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white px-3 text-sm font-medium text-slate-700 ring-1 ring-inset ring-slate-200 hover:bg-slate-50"><RefreshCw className="h-4 w-4" />Refresh</button>
            </header>

            {error && <div role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"><AlertCircle className="h-4 w-4 shrink-0" />{error}<button className="ml-auto" onClick={() => setError(null)} aria-label="Dismiss">×</button></div>}
            {note && <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"><Check className="h-4 w-4 shrink-0" />{note}<button className="ml-auto" onClick={() => setNote(null)} aria-label="Dismiss">×</button></div>}

            {/* 1. The host cloud: automatic */}
            {host ? <HostCloudCard host={host} onRefresh={() => void loadHost(true)} refreshing={checking} />
                : hostError ? <div role="alert" className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /><span><b>Cloud detection unavailable.</b> {hostError}. The cloud service reads the nodes to find out where Tagent runs; it is deployed by Helm with <code className="font-mono">cloud.enabled=true</code>.</span></div>
                    : <div className="h-44 animate-pulse rounded-xl bg-slate-100" />}

            {/* 2. All accounts Tagent can use, across clouds */}
            <Panel title="All cloud accounts" subtitle="The host account is connected by the cluster. Other accounts are optional."
                action={<span className="text-xs text-slate-500">{(host && host.identity.verified ? 1 : 0) + extra} connected</span>}>
                <div className="-mx-5 -my-5 overflow-x-auto">
                    <table className="w-full min-w-[760px] text-left text-sm">
                        <thead className="bg-slate-50/70 text-xs font-medium uppercase tracking-wide text-slate-500">
                            <tr>{["Cloud", "Account", "How it connects", "Used for", "Status"].map(h => <th key={h} className="px-5 py-2.5">{h}</th>)}</tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {host && (host.provider === "aws" || host.provider === "azure" || host.provider === "gcp") && <tr className="bg-indigo-50/30">
                                <td className="px-5 py-3"><span className="flex items-center gap-2"><ProviderLogo id={host.provider} name={host.provider_name} size={24} /><span className="font-medium text-slate-900">{host.provider_name}</span></span></td>
                                <td className="px-5 py-3"><p className="font-mono text-xs text-slate-900">{host.account_name || host.account_id || "—"}</p>{host.account_name && <p className="font-mono text-xs text-slate-500">{host.account_id}</p>}</td>
                                <td className="px-5 py-3 text-xs text-slate-600">Host cluster · {host.identity.source === "pod_identity" ? "workload identity" : host.identity.source === "node_identity" ? "node identity" : "no identity"}</td>
                                <td className="px-5 py-3 text-xs text-slate-600">{host.service} cluster, AI models</td>
                                <td className="px-5 py-3">{st && <Pill tone={st.tone}>{st.label}</Pill>}</td>
                            </tr>}
                            {awsList.map(a => <Row key={`aws-${a.name}`} cloud="aws" cloudName="Amazon Web Services" account={a.name} sub={a.account_id} how="Assumed IAM role + External ID" used="Bedrock, CloudFormation"
                                tone={stacks[a.name] === "error" ? "bad" : "ok"} status={stacks[a.name] === "error" ? "Role unreachable" : "Connected"} />)}
                            {azure.map(a => <Row key={`az-${a.name}`} cloud="azure" cloudName="Microsoft Azure" account={a.name} sub={a.subscription || a.endpoint} how="Entra workload identity" used={`Azure OpenAI · ${a.deployment}`} tone="ok" status="Connected" />)}
                            {gcp.map(g => <Row key={`gcp-${g.name}`} cloud="gcp" cloudName="Google Cloud" account={g.name} sub={g.project} how="Google workload identity" used={`Vertex AI · ${(g.models ?? [g.model]).length} model(s)`} tone="ok" status="Connected" />)}
                            {(!host || host.provider === "kind" || host.provider === "other") && extra === 0 && <tr><td colSpan={5} className="px-5 py-8 text-center text-sm text-slate-500">No cloud accounts. On EKS, AKS or GKE the host account appears here automatically.</td></tr>}
                        </tbody>
                    </table>
                </div>
            </Panel>

            {/* 3. Optional: add accounts in other clouds */}
            <Panel title="Add another account" subtitle="Optional. Only needed to reach accounts other than the one this cluster runs in.">
                <div className="grid gap-3 md:grid-cols-3">
                    <AddCard id="aws" name="AWS account" detail="Cross-account IAM role with a unique External ID. Deploy one CloudFormation stack." onClick={() => setConnectOpen(true)} cta="Connect" />
                    <AddCard id="azure" name="Azure subscription" detail="Azure OpenAI through Entra workload identity. No keys." href="/models" cta="Connect on AI Models" />
                    <AddCard id="gcp" name="Google Cloud project" detail="Vertex AI through Workload Identity Federation. No keys." href="/models" cta="Connect on AI Models" />
                </div>
            </Panel>

            {/* 4. AWS details, only when AWS accounts exist */}
            {awsList.length > 0 && <section className="space-y-4">
                <nav role="tablist" aria-label="AWS account details" className="flex gap-1 overflow-x-auto border-b border-slate-200">
                    {([["accounts", "AWS accounts"], ["bedrock", "Bedrock models"], ["stacks", "CloudFormation stacks"], ["security", "IAM permissions"]] as [Tab, string][]).map(([k, l]) =>
                        <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                            className={cn("-mb-px whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium", tab === k ? "border-indigo-600 text-indigo-700" : "border-transparent text-slate-500 hover:text-slate-800")}>{l}</button>)}
                </nav>
                {tab === "accounts" && <AccountsTable accounts={awsList} stacks={stacks} busy={busy} onCreateBedrock={createBedrock} onDisconnect={disconnect} onSelect={() => setTab("stacks")} />}
                {tab === "bedrock" && <BedrockModels accounts={awsList} stacks={stacks} />}
                {tab === "stacks" && <StacksPanel accounts={awsList} stacks={stacks} busy={busy} onDelete={deleteStack} onCreateBedrock={createBedrock} />}
                {tab === "security" && <SecurityPanel />}
            </section>}

            <ConnectAwsSheet open={connectOpen} onClose={() => setConnectOpen(false)} onConnected={n => { setConnectOpen(false); setNote(`${n} connected. Tagent assumed the role successfully.`); void loadAccounts(); }} />
        </main>
    </div>;
}

function Row({ cloud, cloudName, account, sub, how, used, tone, status }: { cloud: string; cloudName: string; account: string; sub: string; how: string; used: string; tone: "ok" | "bad"; status: string }) {
    return <tr>
        <td className="px-5 py-3"><span className="flex items-center gap-2"><ProviderLogo id={cloud} name={cloudName} size={24} /><span className="font-medium text-slate-900">{cloudName}</span></span></td>
        <td className="px-5 py-3"><p className="font-mono text-xs text-slate-900">{account}</p><p className="max-w-[260px] truncate font-mono text-xs text-slate-500" title={sub}>{sub}</p></td>
        <td className="px-5 py-3 text-xs text-slate-600">{how}</td>
        <td className="px-5 py-3 text-xs text-slate-600">{used}</td>
        <td className="px-5 py-3"><Pill tone={tone}>{status}</Pill></td>
    </tr>;
}

function AddCard({ id, name, detail, cta, onClick, href }: { id: string; name: string; detail: string; cta: string; onClick?: () => void; href?: string }) {
    const body = <><ProviderLogo id={id} name={name} size={36} />
        <div className="min-w-0 flex-1"><p className="text-sm font-medium text-slate-900">{name}</p><p className="mt-0.5 text-xs text-slate-500">{detail}</p>
            <span className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-indigo-600">{onClick ? <Plus className="h-3.5 w-3.5" /> : null}{cta}{href ? <ArrowUpRight className="h-3.5 w-3.5" /> : null}</span></div></>;
    const cls = "flex w-full items-start gap-3 rounded-lg p-3 text-left ring-1 ring-inset ring-slate-200 transition-colors hover:bg-slate-50 hover:ring-slate-300";
    return href ? <Link href={href} className={cls}>{body}</Link> : <button onClick={onClick} className={cls}>{body}</button>;
}
