"use client";

import { Fingerprint, Info, RefreshCw, Server, ShieldAlert, ShieldCheck } from "lucide-react";
import type { CloudHost } from "@/lib/api";
import { ProviderLogo } from "@/components/models/ProviderLogo";
import { CopyIcon, Pill, timeAgo, type Tone } from "./cloud-ui";

const SETUP: Record<string, { title: string; steps: string[] }> = {
    aws: {
        title: "Give Tagent its own IAM role (EKS)", steps: [
            "Create an IAM role that trusts the cluster's OIDC provider for ServiceAccount <release>-cloud, or add an EKS Pod Identity association.",
            "helm upgrade tagent … --set cloud.aws.principalArn=arn:aws:iam::<account>:role/tagent",
        ]
    },
    azure: {
        title: "Enable workload identity (AKS)", steps: [
            "az aks update --enable-oidc-issuer --enable-workload-identity, then create a user-assigned managed identity.",
            "Federate it with system:serviceaccount:<namespace>:<release>-cloud and <release>-ai-engine.",
            "helm upgrade tagent … --set cloud.azure.clientId=<managed-identity-client-id>",
        ]
    },
    gcp: {
        title: "Enable Workload Identity (GKE)", steps: [
            "Enable Workload Identity on the cluster and node pool, and create a Google service account.",
            "Grant roles/iam.workloadIdentityUser to <project>.svc.id.goog[<namespace>/<release>-cloud].",
            "helm upgrade tagent … --set cloud.gcp.serviceAccount=tagent@<project>.iam.gserviceaccount.com",
        ]
    },
};

export function identityState(h: CloudHost): { tone: Tone; label: string } {
    if (h.provider === "kind" || h.provider === "other") return { tone: "idle", label: "No cloud account" };
    if (!h.identity.verified) return { tone: "bad", label: "Identity missing" };
    if (h.identity.source === "node_identity") return { tone: "warn", label: "Connected · node identity" };
    return { tone: "ok", label: "Connected automatically" };
}

/** The account Tagent is installed in. Connected by the cluster, not by the user. */
export function HostCloudCard({ host, onRefresh, refreshing }: { host: CloudHost; onRefresh: () => void; refreshing: boolean }) {
    const st = identityState(host);
    const cloud = host.provider === "aws" || host.provider === "azure" || host.provider === "gcp";
    const facts = [
        { label: host.account_label || "Account", value: host.account_id, copy: true },
        host.account_name ? { label: "Name", value: host.account_name } : null,
        { label: "Cluster", value: host.cluster || "—" },
        host.resource_group ? { label: "Node resource group", value: host.resource_group } : null,
        { label: "Region", value: host.region || "—" },
        { label: "Zones", value: host.zones.length ? host.zones.sort().join(", ") : "—" },
        { label: "Nodes", value: String(host.nodes) },
    ].filter(Boolean) as { label: string; value: string; copy?: boolean }[];

    return <section className="overflow-hidden rounded-xl bg-white ring-1 ring-inset ring-slate-200">
        <div className="flex flex-wrap items-start gap-4 border-b border-slate-100 p-5">
            <ProviderLogo id={host.provider === "kind" || host.provider === "other" ? "kubernetes" : host.provider} name={host.provider_name} size={48} />
            <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">This cluster runs on</p>
                <div className="mt-0.5 flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-semibold text-slate-900">{host.provider_name}{host.service && cloud ? ` · ${host.service}` : ""}</h2>
                    <Pill tone={st.tone}>{st.label}</Pill>
                </div>
                <p className="mt-0.5 text-sm text-slate-500">{cloud ? "Detected at install from the nodes. No account form, no keys: Tagent uses the identity Kubernetes gives its pod." : host.identity.hint}</p>
            </div>
            <button onClick={onRefresh} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-slate-700 ring-1 ring-inset ring-slate-200 hover:bg-slate-50">
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />Re-check</button>
        </div>
        {cloud && <div className="grid gap-0 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 p-5 sm:grid-cols-3">
                {facts.map(f => <div key={f.label} className="min-w-0">
                    <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{f.label}</dt>
                    <dd className="mt-0.5 flex items-center gap-1 truncate font-mono text-xs text-slate-900" title={f.value}>{f.value || <span className="text-slate-400">—</span>}{f.copy && f.value && <CopyIcon text={f.value} label={`Copy ${f.label}`} />}</dd>
                </div>)}
            </dl>
            <div className="border-t border-slate-100 bg-slate-50/60 p-5 lg:border-l lg:border-t-0">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-700"><Fingerprint className="h-3.5 w-3.5" />Identity</p>
                {host.identity.verified ? <>
                    <p className="mt-2 flex items-center gap-1.5 text-sm text-slate-900">
                        {host.identity.source === "pod_identity" ? <ShieldCheck className="h-4 w-4 text-emerald-600" /> : <ShieldAlert className="h-4 w-4 text-amber-600" />}
                        {host.identity.source === "pod_identity" ? "Tagent's own workload identity" : "The node's identity (shared with every pod on the node)"}</p>
                    {host.identity.principal && <p className="mt-1 flex items-start gap-1 break-all font-mono text-xs text-slate-600">{host.identity.principal}<CopyIcon text={host.identity.principal} label="Copy principal" /></p>}
                </> : <p className="mt-2 flex items-start gap-1.5 text-sm text-red-700"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />{host.identity.error || "No identity available"}</p>}
                {host.identity.hint && host.identity.verified && <p className="mt-2 text-xs text-amber-800">{host.identity.hint}</p>}
                {host.identity.error && host.identity.verified && <p className="mt-2 text-xs text-slate-600">{host.identity.error}</p>}
                <p className="mt-3 text-xs text-slate-500">Checked {timeAgo(host.checked_at)} · from {host.detected_from}</p>
            </div>
        </div>}
        {cloud && (!host.identity.verified || host.identity.source === "node_identity") && SETUP[host.provider] && <div className="border-t border-slate-100 p-5">
            <p className="flex items-center gap-1.5 text-sm font-medium text-slate-900"><Info className="h-4 w-4 text-indigo-600" />{SETUP[host.provider].title}</p>
            <ol className="mt-2 space-y-1.5">{SETUP[host.provider].steps.map((s, i) => <li key={i} className="flex gap-2 text-xs text-slate-600">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-xs font-semibold text-indigo-700">{i + 1}</span>
                <code className="whitespace-pre-wrap break-all font-mono">{s}</code></li>)}</ol>
        </div>}
        {!cloud && <div className="flex items-center gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3 text-xs text-slate-600">
            <Server className="h-3.5 w-3.5" />Cluster <span className="font-mono text-slate-800">{host.cluster || "—"}</span> · {host.nodes} node{host.nodes === 1 ? "" : "s"} · detected from {host.detected_from}</div>}
    </section>;
}
