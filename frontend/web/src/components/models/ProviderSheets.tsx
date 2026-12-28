"use client";

import { useState } from "react";
import Link from "next/link";
import { ExternalLink, Eye, EyeOff, Loader2, ShieldCheck, Trash2 } from "lucide-react";
import {
    connectAzure, connectGcp, deleteCloudKey, disconnectAzure, disconnectGcp, storeCloudKey,
    type AzureConnection, type CloudPlatformStatus, type DirectProviderStatus, type GcpConnection,
} from "@/lib/api";
import { ProviderLogo } from "./ProviderLogo";
import { Button, CopyBlock, Field, Sheet, Step, inputClass } from "./ui";

type Run = (label: string, fn: () => Promise<void>) => Promise<void>;

/** API key provider: store / replace / remove a key kept in a Kubernetes Secret. */
export function DirectKeySheet({ provider, open, onClose, run, busy, storageReady }: {
    provider: DirectProviderStatus | null; open: boolean; onClose: () => void; run: Run; busy: string | null; storageReady: boolean;
}) {
    const [key, setKey] = useState("");
    const [show, setShow] = useState(false);
    if (!provider) return null;
    const save = () => run(`key:${provider.id}`, async () => { await storeCloudKey(provider.id, key.trim()); setKey(""); onClose(); });
    const remove = () => {
        if (!window.confirm(`Remove the ${provider.name} key from the cluster?`)) return;
        run(`delkey:${provider.id}`, async () => { await deleteCloudKey(provider.id); onClose(); });
    };
    return <Sheet open={open} onClose={onClose} title={`Connect ${provider.name}`} subtitle="Bring your own API key"
        icon={<ProviderLogo id={provider.id} name={provider.name} size={40} />}
        footer={<>
            {provider.has_key && <Button variant="danger" onClick={remove} disabled={provider.active || busy !== null} title={provider.active ? "Switch provider first" : undefined} className="mr-auto"><Trash2 className="h-4 w-4" />Remove key</Button>}
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" onClick={save} disabled={!key.trim() || !storageReady || busy !== null}>
                {busy === `key:${provider.id}` && <Loader2 className="h-4 w-4 animate-spin" />}{provider.has_key ? "Replace key" : "Save key"}
            </Button>
        </>}>
        <Step n={1} title="Create an API key">
            <a href={provider.console} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:text-indigo-500">
                Open {provider.name} console<ExternalLink className="h-3.5 w-3.5" />
            </a>
        </Step>
        <Step n={2} title="Paste it here">
            <Field label="API key" hint={provider.has_key ? "A key is stored. Enter a new one to replace it." : undefined}>
                <div className="relative">
                    <input type={show ? "text" : "password"} autoComplete="new-password" value={key} onChange={e => setKey(e.target.value)}
                        placeholder={provider.has_key ? "••••••••••••••••" : "Paste key"} className={`${inputClass} pr-10 font-mono`} />
                    <button type="button" onClick={() => setShow(s => !s)} aria-label={show ? "Hide key" : "Show key"} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                </div>
            </Field>
        </Step>
        {!storageReady && <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800 ring-1 ring-inset ring-amber-600/20">Secret storage is unavailable. Keys can only be stored when Tagent runs in Kubernetes.</p>}
        <SecurityNote>Stored as Kubernetes Secret <code className="font-mono">tagent-llm-{provider.id}</code>. Tagent never shows it again. Prompts and cluster context go to {provider.name} only after you activate it.</SecurityNote>
    </Sheet>;
}

export function SecurityNote({ children }: { children: React.ReactNode }) {
    return <div className="flex gap-2.5 rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-600 ring-1 ring-inset ring-slate-200">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /><div>{children}</div>
    </div>;
}

const AZURE_DEPLOY = (oid: string) => `az group create -n tagent-ai -l eastus
az deployment group create -g tagent-ai \\
  --template-file foundry-access.json \\
  -p tagentPrincipalId=${oid || "<tagent-identity-object-id>"}`;

/** Azure OpenAI: deploy the keyless template, then connect its endpoint. */
export function AzureSheet({ platform, connections, open, onClose, run, busy }: {
    platform: CloudPlatformStatus; connections: AzureConnection[]; open: boolean; onClose: () => void; run: Run; busy: string | null;
}) {
    const [f, setF] = useState({ name: "", endpoint: "", deployment: "gpt-5.4-mini", resource_group: "tagent-ai", subscription: "" });
    const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF(s => ({ ...s, [k]: e.target.value.trim() }));
    const connect = () => run("azure:connect", async () => { await connectAzure(f); setF(s => ({ ...s, name: "", endpoint: "" })); onClose(); });
    const remove = (c: AzureConnection, deleteResources: boolean) => {
        const msg = deleteResources
            ? `Delete Azure resource group "${c.resource_group}" and everything in it? This cannot be undone.`
            : `Disconnect "${c.name}"? The Azure resources stay in your subscription.`;
        if (!window.confirm(msg)) return;
        run(`azure:del:${c.name}`, async () => { await disconnectAzure(c.name, deleteResources); });
    };
    return <Sheet open={open} onClose={onClose} title="Microsoft Foundry (Azure OpenAI)" subtitle="Keyless: Microsoft Entra identity only"
        icon={<ProviderLogo id={platform.id} name={platform.name} size={40} />}
        footer={<><Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" onClick={connect} disabled={!f.name || !f.endpoint || !f.deployment || busy !== null}>
                {busy === "azure:connect" && <Loader2 className="h-4 w-4 animate-spin" />}Verify and connect
            </Button></>}>
        {connections.length > 0 && <div className="space-y-2">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-500">Connected</p>
            {connections.map(c => <div key={c.name} className="flex items-center gap-3 rounded-lg p-3 ring-1 ring-inset ring-slate-200">
                <div className="min-w-0 flex-1"><p className="text-sm font-medium text-slate-900">{c.name}</p><p className="truncate font-mono text-xs text-slate-500">{c.deployment} · {c.resource_group || "—"}</p></div>
                <Button size="sm" onClick={() => remove(c, false)} disabled={busy !== null}>Disconnect</Button>
                <Button size="sm" variant="danger" onClick={() => remove(c, true)} disabled={busy !== null || !c.subscription} title={c.subscription ? "Delete the Azure resource group" : "No subscription recorded"}><Trash2 className="h-3.5 w-3.5" /></Button>
            </div>)}
        </div>}
        <Step n={1} title="Deploy the Tagent template in Azure">
            <p>Creates an Azure OpenAI resource with API keys turned off, a model deployment, and a role for Tagent on that resource only.</p>
            <CopyBlock label="Azure CLI" text={AZURE_DEPLOY("")} />
            <p className="text-xs text-slate-500">Template: <code className="font-mono">foundry-access.json</code> in the Tagent repo. Copy the <code className="font-mono">endpoint</code> output.</p>
        </Step>
        <Step n={2} title="Connect it">
            <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Name"><input value={f.name} onChange={set("name")} placeholder="prod" className={inputClass} /></Field>
                <Field label="Deployment"><input value={f.deployment} onChange={set("deployment")} className={`${inputClass} font-mono`} /></Field>
            </div>
            <Field label="Endpoint"><input value={f.endpoint} onChange={set("endpoint")} placeholder="https://tagent-aoai-….openai.azure.com/openai/v1/" className={`${inputClass} font-mono text-xs`} /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Resource group" hint="Lets Delete remove it"><input value={f.resource_group} onChange={set("resource_group")} className={inputClass} /></Field>
                <Field label="Subscription ID" hint="Optional"><input value={f.subscription} onChange={set("subscription")} placeholder="0000…" className={`${inputClass} font-mono text-xs`} /></Field>
            </div>
        </Step>
        <SecurityNote>No key is stored. Secret <code className="font-mono">tagent-cloud-azure-&lt;name&gt;</code> holds only the endpoint and deployment. Tagent proves it can call the model before saving. Role assignments can take a few minutes to apply.</SecurityNote>
    </Sheet>;
}

const GCP_SETUP = `gcloud services enable aiplatform.googleapis.com
gcloud projects add-iam-policy-binding <PROJECT_ID> \\
  --role=roles/aiplatform.user \\
  --member="principal://iam.googleapis.com/projects/<PROJECT_NUMBER>/locations/global/workloadIdentityPools/<PROJECT_ID>.svc.id.goog/subject/ns/<namespace>/sa/<release>-ai-engine"`;

/** Google Vertex AI: grant the pod's identity, then connect the project. */
export function GcpSheet({ platform, connections, open, onClose, run, busy }: {
    platform: CloudPlatformStatus; connections: GcpConnection[]; open: boolean; onClose: () => void; run: Run; busy: string | null;
}) {
    const [f, setF] = useState({ name: "", project: "", location: "global", model: "" });
    const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF(s => ({ ...s, [k]: e.target.value.trim() }));
    const connect = () => run("gcp:connect", async () => { await connectGcp(f); setF(s => ({ ...s, name: "" })); onClose(); });
    const remove = (c: GcpConnection) => {
        if (!window.confirm(`Disconnect "${c.name}"?`)) return;
        run(`gcp:del:${c.name}`, async () => { await disconnectGcp(c.name); });
    };
    return <Sheet open={open} onClose={onClose} title="Google Vertex AI" subtitle="Keyless: Workload Identity Federation"
        icon={<ProviderLogo id={platform.id} name={platform.name} size={40} />}
        footer={<><Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" onClick={connect} disabled={!f.name || !f.project || !f.model || busy !== null}>
                {busy === "gcp:connect" && <Loader2 className="h-4 w-4 animate-spin" />}Verify and connect
            </Button></>}>
        {connections.length > 0 && <div className="space-y-2">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-500">Connected</p>
            {connections.map(c => <div key={c.name} className="flex items-center gap-3 rounded-lg p-3 ring-1 ring-inset ring-slate-200">
                <div className="min-w-0 flex-1"><p className="text-sm font-medium text-slate-900">{c.name}</p><p className="truncate font-mono text-xs text-slate-500">{c.project} · {c.location} · {c.model}</p></div>
                <Button size="sm" onClick={() => remove(c)} disabled={busy !== null}>Disconnect</Button>
            </div>)}
        </div>}
        <Step n={1} title="Allow Tagent to use Vertex AI">
            <p>Grant Tagent&apos;s Kubernetes ServiceAccount the <code className="font-mono">Vertex AI User</code> role. No service account key is created.</p>
            <CopyBlock label="gcloud" text={GCP_SETUP} />
        </Step>
        <Step n={2} title="Connect your project">
            <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Name"><input value={f.name} onChange={set("name")} placeholder="prod" className={inputClass} /></Field>
                <Field label="Location"><input value={f.location} onChange={set("location")} className={`${inputClass} font-mono`} /></Field>
            </div>
            <Field label="Project ID"><input value={f.project} onChange={set("project")} placeholder="my-project-123" className={`${inputClass} font-mono`} /></Field>
            <Field label="Model" hint="A Gemini model your project can use, for example from Vertex AI Model Garden."><input value={f.model} onChange={set("model")} placeholder="gemini-…" className={`${inputClass} font-mono`} /></Field>
        </Step>
        <SecurityNote>No key is stored. Secret <code className="font-mono">tagent-cloud-gcp-&lt;name&gt;</code> holds only the project, location and model. Tagent proves it can call the model before saving.</SecurityNote>
    </Sheet>;
}

export function BedrockHint() {
    return <p className="text-sm text-slate-600">Connect an AWS account in <Link href="/cloud-accounts" className="font-medium text-indigo-600 hover:text-indigo-500">Cloud Accounts</Link>, then create Bedrock access. No access keys are used.</p>;
}
