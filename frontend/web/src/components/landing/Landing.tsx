"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { ArchitectureFlow } from "./ArchitectureFlow";
import { openPlatform } from "@/lib/platform-mode";
import {
    Activity, AlertTriangle, ArrowRight, Bot, CheckCircle2, ClipboardCheck, Eye, FileText, FlaskConical,
    Lock, Moon, MessageSquare, ScrollText, ShieldAlert, ShieldCheck, BellRing, DollarSign, Scaling,
    Server, TestTube2, Video, Wrench, Zap, Layers, Network, Brain, KeyRound, ScanLine,
} from "lucide-react";

// ─── Tagent landing page ─────────────────────────────────────────────────────
// Long-form story layout. Artwork lives in /public/landing/*.webp. Until a file
// exists, each slot renders a soft gradient so the page never looks broken.

export type StartTab = "create" | "signin" | "link";

interface LandingProps {
    firstRun: boolean;
    serviceDown: boolean;
    onStart: (tab: StartTab) => void;
}

// Agent names match tagent.cfd. Grouped by the job they do in an incident.
const agentGroups = [
    {
        name: "Detect",
        agents: [
            { icon: AlertTriangle, title: "Incident Detection", text: "Catches CrashLoop, OOMKilled and NodeNotReady as they happen." },
            { icon: Layers, title: "Incident Correlation Engine", text: "Groups 47 firing alerts into the one incident they really are." },
            { icon: ShieldAlert, title: "Risk Scanner", text: "Predicts which services are likely to fail next." },
        ],
    },
    {
        name: "Diagnose",
        agents: [
            { icon: Bot, title: "AI Root Cause Analysis", text: "Correlates logs, metrics and traces to find the cause, not the symptom." },
            { icon: Network, title: "Blast Radius Analysis", text: "Maps which services are affected before your users notice." },
            { icon: MessageSquare, title: "Natural Language Querying", text: "Ask \"why is checkout slow?\" and get a real answer." },
        ],
    },
    {
        name: "Resolve",
        agents: [
            { icon: Wrench, title: "Auto-Remediation Engine", text: "Runs approved runbooks: scale, restart, roll back, with an audit trail." },
            { icon: Moon, title: "Night Guardian", text: "Resolves known issues at 3 AM so nobody gets paged." },
            { icon: BellRing, title: "Smart Escalation", text: "Slack, email and phone calls to the right person, in order." },
        ],
    },
    {
        name: "Learn",
        agents: [
            { icon: Brain, title: "Incident Memory & Learning", text: "Remembers every fix, so a repeat incident resolves itself." },
            { icon: FileText, title: "Automated Postmortems", text: "Timeline, root cause, impact and action items, ready before standup." },
            { icon: Video, title: "On-call Briefing", text: "Meet Atlas, who summarizes the night for the morning shift." },
        ],
    },
    {
        name: "Optimize",
        agents: [
            { icon: DollarSign, title: "Cost Intelligence", text: "Spend per workload, with savings you can act on." },
            { icon: Scaling, title: "Autoscaling Insights", text: "Forecast demand and right-size workloads." },
            { icon: FlaskConical, title: "Chaos Testing", text: "Controlled failure experiments to prove resilience." },
        ],
    },
];
const agentCount = agentGroups.reduce((n, g) => n + g.agents.length, 0);

const integrations = [
    { name: "Slack", kind: "Chat", src: "/slack logo.png" },
    { name: "Microsoft Teams", kind: "Chat", src: "/ms team logo.png" },
    { name: "PagerDuty", kind: "On-call", src: "/pagerduty logo.png" },
    { name: "Opsgenie", kind: "On-call", src: "/opsgenie logo.jpg" },
    { name: "Twilio", kind: "Phone", src: "/twilio logo.png" },
    { name: "Email", kind: "SMTP", src: "/email logo.jpg" },
    { name: "Jira", kind: "Tickets", src: "/Jira logo.jpg" },
    { name: "GitHub", kind: "Code", src: "/github logo.png" },
    { name: "GitLab", kind: "Code", src: "/GitLab logo.jpg" },
    { name: "Webhooks", kind: "API", src: "/Webhooks logo.png" },
];

const navLinks = [
    { href: "#platform", label: "Platform" },
    { href: "#how", label: "How it works" },
    { href: "#agents", label: "Agents" },
    { href: "#integrations", label: "Integrations" },
    { href: "#security", label: "Security" },
];

export function Landing({ firstRun, serviceDown, onStart }: LandingProps) {
    const primary: StartTab = firstRun ? "create" : "signin";
    const primaryLabel = firstRun ? "Get started" : "Sign in";

    return (
        <div className="min-h-screen scroll-smooth bg-white text-slate-900">
            {/* ── Nav ── */}
            <header className="sticky top-0 z-30 border-b border-border/70 bg-white/80 backdrop-blur-xl">
                <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-6 px-6">
                    <a href="#top" className="flex items-center gap-2.5">
                        <Image src="/logo.png" alt="Tagent" width={30} height={30} priority className="rounded-lg" />
                        <span className="text-[15px] font-semibold tracking-tight text-slate-950">Tagent</span>
                    </a>
                    <nav aria-label="Sections" className="hidden items-center gap-1 md:flex">
                        {navLinks.map(l => (
                            <a key={l.href} href={l.href} className="rounded-md px-3 py-2 text-xs text-slate-600 transition-colors hover:text-slate-950">{l.label}</a>
                        ))}
                    </nav>
                    <div className="flex items-center gap-2">
                        <button onClick={() => openPlatform("demo", "/")} className="rounded-lg border border-border bg-white px-3 py-2 text-xs font-semibold text-indigo-700 shadow-sm hover:bg-indigo-50">Tagent Demo</button>
                        {firstRun && (
                            <button onClick={() => onStart("signin")} className="rounded-lg px-3 py-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900">
                                Sign in
                            </button>
                        )}
                        <button onClick={() => onStart(primary)} className="rounded-lg bg-slate-950 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800">
                            {primaryLabel}
                        </button>
                    </div>
                </div>
            </header>

            {/* ── Hero ── */}
            <section id="top" className="relative overflow-hidden">
                <div className="pointer-events-none absolute inset-0" aria-hidden="true">
                    <div className="absolute left-1/2 top-[-220px] h-[560px] w-[1000px] -translate-x-1/2 rounded-full bg-gradient-to-b from-indigo-100 via-violet-50 to-transparent blur-3xl" />
                    <div className="absolute inset-0 bg-[linear-gradient(to_right,#eef2f7_1px,transparent_1px),linear-gradient(to_bottom,#eef2f7_1px,transparent_1px)] bg-[size:56px_56px] [mask-image:radial-gradient(ellipse_at_top,black_25%,transparent_70%)]" />
                </div>
                <div className="relative mx-auto max-w-6xl px-6 pb-10 pt-20 text-center sm:pt-28">
                    <p className="text-xs font-medium uppercase tracking-[0.18em] text-indigo-600">AI operations for Kubernetes</p>
                    <h1 className="mx-auto mt-5 max-w-4xl text-[44px] font-semibold leading-[1.02] tracking-[-0.03em] text-slate-950 sm:text-[72px]">
                        Incidents happen.
                        <span className="block bg-gradient-to-r from-indigo-600 to-violet-600 bg-clip-text text-transparent">Tagent handles them.</span>
                    </h1>
                    <p className="mx-auto mt-6 max-w-2xl text-[17px] leading-relaxed text-slate-600">
                        An AI SRE that lives in your cluster. It finds the problem, explains the root cause,
                        fixes what is safe to fix and calls the right person for the rest.
                    </p>
                    <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
                        <button onClick={() => onStart(primary)} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-3 text-[14px] font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700">
                            {firstRun ? "Create admin account" : "Sign in to Tagent"} <ArrowRight className="h-4 w-4" />
                        </button>
                        <a href="#architecture" className="rounded-lg border border-border bg-white px-5 py-3 text-[14px] font-medium text-slate-700 shadow-sm transition-colors hover:border-slate-300 hover:bg-slate-50">
                            See how it works
                        </a>
                    </div>
                    {serviceDown && (
                        <p role="status" className="mx-auto mt-6 max-w-md rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                            Login service is not reachable. Start the API Gateway with MongoDB to sign in.
                        </p>
                    )}

                    {/* Three pillars */}
                    <dl className="mx-auto mt-16 grid max-w-4xl gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-3">
                        {[
                            { k: "Detect", v: "every signal watched", icon: Eye },
                            { k: "Diagnose", v: "root cause with evidence", icon: Bot },
                            { k: "Resolve", v: "safe, approved actions", icon: CheckCircle2 },
                        ].map(p => (
                            <div key={p.k} className="flex items-center gap-3 bg-white px-6 py-5 text-left">
                                <p.icon className="h-5 w-5 shrink-0 text-indigo-600" />
                                <div>
                                    <dt className="text-[15px] font-semibold text-slate-950">{p.k}</dt>
                                    <dd className="text-xs text-slate-500">{p.v}</dd>
                                </div>
                            </div>
                        ))}
                    </dl>
                </div>

                <div className="relative mx-auto max-w-6xl px-6 pb-24">
                    <Art name="hero" alt="Tagent watching a Kubernetes cluster" className="aspect-[21/9] w-full rounded-3xl" />
                </div>
            </section>

            {/* ── Platform / architecture ── */}
            <section id="platform" className="scroll-mt-16 border-t border-border bg-slate-50/70">
                <div className="mx-auto grid max-w-6xl items-center gap-14 px-6 py-24 lg:grid-cols-2">
                    <div>
                        <SectionLabel>Architecture</SectionLabel>
                        <h2 className="mt-3 text-[38px] font-semibold leading-[1.08] tracking-[-0.02em] text-slate-950">
                            Intelligence in the agents.<span className="block text-slate-400">Control in your cluster.</span>
                        </h2>
                        <p className="mt-5 text-[16px] leading-relaxed text-slate-600">
                            Agents read metrics, events and logs, form a hypothesis and propose a fix.
                            What actually runs against your cluster stays bounded by policy, dry-run and approval.
                        </p>
                        <ul className="mt-8 space-y-4">
                            {[
                                { icon: Lock, t: "Local models by default", d: "Ollama runs inside the cluster. Nothing leaves unless you add a cloud key." },
                                { icon: ClipboardCheck, t: "Bounded actions", d: "Every remediation has a scope, a dry-run and a rollback path." },
                                { icon: ScrollText, t: "Full audit trail", d: "Who approved what, when, and what changed." },
                            ].map(i => (
                                <li key={i.t} className="flex gap-3">
                                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-indigo-100 bg-white"><i.icon className="h-4 w-4 text-indigo-600" /></span>
                                    <div>
                                        <p className="text-[14px] font-semibold text-slate-900">{i.t}</p>
                                        <p className="text-xs text-slate-500">{i.d}</p>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    </div>
                    <Art name="architecture" alt="Agents connected to a Kubernetes cluster" className="aspect-square w-full rounded-3xl" />
                </div>
            </section>

            {/* ── How it works ── */}
            <section id="how" className="scroll-mt-16 border-t border-border">
                <div className="mx-auto max-w-6xl px-6 py-24">
                    <div className="max-w-2xl">
                        <SectionLabel>Process</SectionLabel>
                        <h2 className="mt-3 text-[38px] font-semibold leading-[1.08] tracking-[-0.02em] text-slate-950">Detect. Diagnose. Resolve.</h2>
                    </div>
                    <ol className="mt-14 grid gap-px overflow-hidden rounded-2xl border border-border bg-border md:grid-cols-3">
                        {[
                            { n: "01", t: "Detect", s: "the incident", d: "Prometheus metrics, Kubernetes events and logs are watched continuously. Duplicates are merged into one incident." },
                            { n: "02", t: "Diagnose", s: "the root cause", d: "The AI walks the dependency graph, ranks hypotheses and shows the evidence behind its answer." },
                            { n: "03", t: "Resolve", s: "and report", d: "A safe fix runs after dry-run and approval, the right person is notified, and a postmortem is written." },
                        ].map(s => (
                            <li key={s.n} className="bg-white p-8">
                                <span className="font-mono text-xs text-indigo-600">{s.n}</span>
                                <h3 className="mt-6 text-[22px] font-semibold text-slate-950">{s.t}</h3>
                                <p className="text-[15px] text-slate-400">{s.s}</p>
                                <p className="mt-4 text-[14px] leading-relaxed text-slate-600">{s.d}</p>
                            </li>
                        ))}
                    </ol>
                </div>
            </section>

            {/* ── Architecture (doc: Tagent.md §25) ── */}
            <section id="architecture" className="scroll-mt-16 border-t border-border">
                <div className="mx-auto max-w-6xl px-6 py-24">
                    <div className="flex flex-wrap items-end justify-between gap-6">
                        <div className="max-w-2xl">
                            <SectionLabel>Inside Tagent</SectionLabel>
                            <h2 className="mt-3 text-[38px] font-semibold leading-[1.08] tracking-[-0.02em] text-slate-950">
                                Four agents investigate.<span className="block text-slate-400">One decides.</span>
                            </h2>
                        </div>
                        <p className="max-w-sm text-[14px] text-slate-500">
                            No single AI answer is trusted on its own. Four agents look at the incident from different
                            angles, and a top-level agent weighs their evidence before anything changes.
                        </p>
                    </div>
                    <div className="mt-12">
                        <ArchitectureFlow />
                    </div>
                </div>
            </section>

            {/* ── Live product preview ── */}
            <section className="border-t border-border bg-slate-50/70">
                <div className="mx-auto max-w-6xl px-6 py-24">
                    <div className="flex flex-wrap items-end justify-between gap-4">
                        <div>
                            <LiveClock />
                            <h2 className="mt-3 text-[38px] font-semibold leading-[1.08] tracking-[-0.02em] text-slate-950">
                                Your cluster,<span className="block text-slate-400">explained in one view.</span>
                            </h2>
                        </div>
                        <p className="max-w-sm text-[14px] text-slate-500">Example dashboard. Your own numbers appear once Tagent is connected to a cluster.</p>
                    </div>
                    <ProductPreview />
                </div>
            </section>

            {/* ── Agents ── */}
            <section id="agents" className="scroll-mt-16 border-t border-border">
                <div className="mx-auto max-w-6xl px-6 py-24">
                    <div className="flex flex-wrap items-end justify-between gap-8">
                        <div className="max-w-2xl">
                            <SectionLabel>{agentCount} AI agents</SectionLabel>
                            <h2 className="mt-3 text-[38px] font-semibold leading-[1.08] tracking-[-0.02em] text-slate-950">
                                One platform.<span className="block text-slate-400">Every part of on-call.</span>
                            </h2>
                            <p className="mt-5 text-[16px] text-slate-600">Each agent does one job. They share context, so an incident moves from detection to fix to report on its own.</p>
                        </div>
                        <div className="flex items-center gap-3 rounded-2xl border border-border bg-white px-4 py-3 shadow-sm">
                            <Image src="/logo.png" alt="Tagent" width={44} height={44} className="rounded-xl" />
                            <div>
                                <p className="text-[14px] font-semibold text-slate-950">Tagent</p>
                                <p className="text-xs text-slate-500">{agentCount} agents · one shared context</p>
                            </div>
                        </div>
                    </div>

                    <div className="mt-14 space-y-8">
                        {agentGroups.map(g => (
                            <div key={g.name} className="grid gap-4 lg:grid-cols-[140px_1fr]">
                                <p className="pt-1 font-mono text-xs font-medium uppercase tracking-[0.14em] text-slate-400">{g.name}</p>
                                <ul className="grid gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-3">
                                    {g.agents.map(a => (
                                        <li key={a.title} className="relative bg-white p-6 transition-colors hover:bg-indigo-50/40">
                                            <div className="flex items-center justify-between">
                                                <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-indigo-100 bg-indigo-50">
                                                    <a.icon className="h-4 w-4 text-indigo-600" />
                                                </span>
                                                <Image src="/logo.png" alt="" width={18} height={18} className="rounded opacity-40" />
                                            </div>
                                            <p className="mt-5 text-[15px] font-semibold text-slate-900">{a.title}</p>
                                            <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{a.text}</p>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            {/* ── Multi-cluster ── */}
            <section className="relative overflow-hidden border-t border-border bg-slate-50/70">
                <div className="mx-auto grid max-w-6xl items-center gap-14 px-6 py-24 lg:grid-cols-2">
                    <Art name="clusters" alt="Clusters across clouds" className="order-last aspect-square w-full rounded-3xl lg:order-first" />
                    <div>
                        <SectionLabel>Infrastructure</SectionLabel>
                        <h2 className="mt-3 text-[38px] font-semibold leading-[1.08] tracking-[-0.02em] text-slate-950">
                            Any cluster.<span className="block text-slate-400">Any cloud.</span>
                        </h2>
                        <p className="mt-5 text-[16px] leading-relaxed text-slate-600">
                            EKS, GKE, AKS, on-prem or a laptop with kind. Tagent runs next to your workloads and
                            watches the whole fleet from one place.
                        </p>
                        <dl className="mt-8 grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-border bg-border">
                            {[["1", "Helm install"], ["6", "services"], ["0", "data sent out"]].map(([n, l]) => (
                                <div key={l} className="bg-white p-4">
                                    <dt className="font-mono text-[26px] font-semibold text-slate-950">{n}</dt>
                                    <dd className="text-xs text-slate-500">{l}</dd>
                                </div>
                            ))}
                        </dl>
                    </div>
                </div>
            </section>

            {/* ── 3 AM escalation (doc: Tagent.md §13–14, escalation.go levels 1–5) ── */}
            <section className="border-t border-border">
                <div className="mx-auto grid max-w-6xl gap-14 px-6 py-24 lg:grid-cols-[1fr_1.2fr]">
                    <div>
                        <SectionLabel>Escalation</SectionLabel>
                        <h2 className="mt-3 text-[38px] font-semibold leading-[1.08] tracking-[-0.02em] text-slate-950">
                            It&apos;s 3 AM.<span className="block text-slate-400">Tagent calls you.</span>
                        </h2>
                        <p className="mt-5 text-[16px] leading-relaxed text-slate-600">
                            If nobody acknowledges an incident, Tagent moves up the configured notification chain. Twilio can send SMS alerts, and every delivery is recorded. Automated remediation still follows the platform&apos;s dry-run and approval policy.
                        </p>
                        <p className="mt-4 text-xs text-slate-500">Any acknowledgment stops the chain. Delays and minimum severity are configurable.</p>
                    </div>
                    <ol className="relative space-y-3 border-l-2 border-slate-200 pl-6">
                        {[
                            { icon: MessageSquare, t: "Slack", d: "Instant alert to the on-call engineer with the root cause.", when: "0 min" },
                            { icon: FileText, t: "Email", d: "Full incident summary with evidence.", when: "0 min" },
                            { icon: BellRing, t: "SMS: primary", d: "Twilio sends an SMS if the incident remains unacknowledged.", when: "after delay" },
                            { icon: BellRing, t: "SMS: secondary", d: "The backup on-call contact is notified next.", when: "+2 min" },
                            { icon: Wrench, t: "Policy decision", d: "The incident stays in the approval and remediation workflow; no silent auto-fix.", when: "final" },
                        ].map((s, i) => (
                            <li key={s.t} className="relative rounded-xl border border-border bg-white p-4">
                                <span className="absolute -left-[33px] top-5 flex h-4 w-4 items-center justify-center rounded-full border-2 border-white bg-indigo-600 text-xs font-bold text-white ring-2 ring-indigo-100">{i + 1}</span>
                                <div className="flex items-start gap-3">
                                    <s.icon className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center justify-between gap-3">
                                            <p className="text-[14px] font-semibold text-slate-900">{s.t}</p>
                                            <span className="shrink-0 font-mono text-xs text-slate-400">{s.when}</span>
                                        </div>
                                        <p className="mt-0.5 text-xs text-slate-500">{s.d}</p>
                                    </div>
                                </div>
                            </li>
                        ))}
                    </ol>
                </div>
            </section>

            {/* ── Integrations ── */}
            <section id="integrations" className="scroll-mt-16 border-t border-border">
                <div className="mx-auto max-w-6xl px-6 py-24">
                    <div className="max-w-2xl">
                        <SectionLabel>Integrations</SectionLabel>
                        <h2 className="mt-3 text-[38px] font-semibold leading-[1.08] tracking-[-0.02em] text-slate-950">
                            Connect your stack.<span className="block text-slate-400">Keep your workflow.</span>
                        </h2>
                        <p className="mt-5 text-[16px] text-slate-600">Send alerts to chat, on-call and phone providers. Open incident tickets in Jira, GitHub and GitLab, or deliver a signed webhook to your own system.</p>
                    </div>
                    <ul className="mt-14 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-3 lg:grid-cols-5">
                        {integrations.map(i => (
                            <li key={i.name} className="flex items-center gap-3 bg-white p-5">
                                <span className="relative h-9 w-9 shrink-0 overflow-hidden rounded-lg border border-border bg-white">
                                    <Image src={encodeURI(i.src)} alt="" fill sizes="36px" className="object-contain p-1" />
                                </span>
                                <div className="min-w-0">
                                    <p className="truncate text-xs font-semibold text-slate-900">{i.name}</p>
                                    <p className="text-xs uppercase tracking-wide text-slate-400">{i.kind}</p>
                                </div>
                            </li>
                        ))}
                        <li className="flex items-center gap-3 bg-white p-5">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-dashed border-slate-300"><Zap className="h-4 w-4 text-slate-400" /></span>
                            <p className="text-xs font-medium text-slate-500">Plugins for the rest</p>
                        </li>
                    </ul>
                    <div className="mt-8 flex flex-wrap items-center gap-x-3 gap-y-2">
                        <span className="text-xs font-medium uppercase tracking-[0.14em] text-slate-400">Reads from</span>
                        {[
                            { name: "Prometheus", detail: "metrics and alerts" },
                            { name: "Kubernetes API", detail: "resources and events" },
                            { name: "Loki", detail: "logs when configured" },
                            { name: "Jaeger", detail: "traces when configured" },
                        ].map(t => (
                            <span key={t.name} title={t.detail} className="rounded-full border border-border bg-white px-3 py-1 text-xs font-medium text-slate-600">{t.name}</span>
                        ))}
                    </div>
                </div>
            </section>

            {/* ── Security ── */}
            <section id="security" className="scroll-mt-16 border-t border-border bg-slate-50/70">
                <div className="mx-auto max-w-6xl px-6 py-24">
                    <div className="grid items-center gap-14 lg:grid-cols-2">
                        <div>
                            <SectionLabel>Security</SectionLabel>
                            <h2 className="mt-3 text-[38px] font-semibold leading-[1.08] tracking-[-0.02em] text-slate-950">
                                Autonomous.<span className="block text-slate-400">Never unchecked.</span>
                            </h2>
                            <p className="mt-5 text-[16px] leading-relaxed text-slate-600">
                                Agents can investigate freely. Changing your cluster always goes through rules
                                you set, and every step is recorded.
                            </p>
                        </div>
                        <Art name="security" alt="A shield protecting a cluster" className="aspect-[4/3] w-full rounded-3xl" />
                    </div>
                    <ul className="mt-14 grid gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
                        {[
                            { icon: ShieldCheck, t: "Approval first", d: "Destructive actions always wait for a human. Low-risk ones follow your policy." },
                            { icon: TestTube2, t: "Dry-run every fix", d: "Each change is simulated before it touches the cluster." },
                            { icon: Lock, t: "Least privilege", d: "Scoped RBAC, read-only by default, protected system namespaces." },
                            { icon: ScrollText, t: "Audit everything", d: "Sign-ins, approvals, remediations and AI decisions are logged." },
                            { icon: Brain, t: "Local AI only", d: "Models run on Ollama in your cluster. Works air-gapped." },
                            { icon: KeyRound, t: "Secure sign-in", d: "Hashed passwords, signed session tokens, lockout after failed attempts." },
                            { icon: Server, t: "Hardened containers", d: "Non-root, read-only filesystem, no privilege escalation, distroless images." },
                            { icon: ScanLine, t: "Scanned every build", d: "Container images are checked for CVEs with Trivy in CI." },
                        ].map(s => (
                            <li key={s.t} className="bg-white p-6">
                                <s.icon className="h-5 w-5 text-indigo-600" />
                                <p className="mt-5 text-[15px] font-semibold text-slate-900">{s.t}</p>
                                <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{s.d}</p>
                            </li>
                        ))}
                    </ul>
                </div>
            </section>

            {/* ── Remediation modes + explainability (doc: Tagent.md §12, VISION Design Philosophy) ── */}
            <section className="border-t border-border">
                <div className="mx-auto max-w-6xl px-6 py-24">
                    <div className="max-w-2xl">
                        <SectionLabel>Your rules</SectionLabel>
                        <h2 className="mt-3 text-[38px] font-semibold leading-[1.08] tracking-[-0.02em] text-slate-950">
                            You decide<span className="block text-slate-400">how much it does alone.</span>
                        </h2>
                    </div>
                    <div className="mt-14 grid gap-4 md:grid-cols-2">
                        {[
                            { t: "Human approval mode", tag: "Default", d: "Tagent investigates, proposes the fix with its reasoning, and waits. An engineer reviews and approves.", flow: ["Incident", "Investigate", "Propose fix", "You approve", "Fix + verify"] },
                            { t: "Automatic mode", tag: "Opt-in", d: "For fixes you trust, Night Guardian acts on its own within your policy, then verifies the result and reports.", flow: ["Incident", "Investigate", "Policy check", "Auto-fix", "Verify + report"] },
                        ].map(m => (
                            <div key={m.t} className="rounded-2xl border border-border bg-white p-6">
                                <div className="flex items-center justify-between">
                                    <h3 className="text-[18px] font-semibold text-slate-950">{m.t}</h3>
                                    <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">{m.tag}</span>
                                </div>
                                <p className="mt-2 text-[14px] leading-relaxed text-slate-600">{m.d}</p>
                                <div className="mt-5 flex flex-wrap items-center gap-1.5">
                                    {m.flow.map((f, i) => (
                                        <span key={f} className="flex items-center gap-1.5">
                                            <span className="rounded-md border border-border bg-slate-50 px-2 py-1 font-mono text-xs text-slate-700">{f}</span>
                                            {i < m.flow.length - 1 && <ArrowRight className="h-3 w-3 text-slate-300" />}
                                        </span>
                                    ))}
                                </div>
                            </div>
                        ))}
                    </div>
                    <div className="mt-4 flex items-start gap-3 rounded-2xl border border-violet-200 bg-violet-50/60 p-5">
                        <Bot className="mt-0.5 h-5 w-5 shrink-0 text-violet-600" />
                        <p className="text-[14px] leading-relaxed text-violet-950">
                            <span className="font-semibold">Every decision is explained.</span> Each fix comes with the evidence,
                            the confidence score and the reason it was chosen, so you never approve a black box.
                        </p>
                    </div>
                </div>
            </section>

            {/* ── CLI (doc: VISION CLI Capabilities, cli/main.go commands) ── */}
            <section className="border-t border-border bg-slate-50/70">
                <div className="mx-auto grid max-w-6xl items-center gap-14 px-6 py-24 lg:grid-cols-2">
                    <div>
                        <SectionLabel>CLI</SectionLabel>
                        <h2 className="mt-3 text-[38px] font-semibold leading-[1.08] tracking-[-0.02em] text-slate-950">
                            Prefer the terminal?<span className="block text-slate-400">So do we.</span>
                        </h2>
                        <p className="mt-5 text-[16px] leading-relaxed text-slate-600">
                            Check status, read incidents, ask the AI and run fixes without opening the dashboard.
                        </p>
                        <ul className="mt-6 flex flex-wrap gap-2">
                            {["status", "incidents", "analyze", "chat", "risks", "remediate", "guardian"].map(c => (
                                <li key={c} className="rounded-md border border-border bg-white px-2.5 py-1 font-mono text-xs text-slate-700">{c}</li>
                            ))}
                        </ul>
                    </div>
                    <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-950 font-mono text-xs leading-relaxed shadow-xl">
                        <div className="flex items-center gap-1.5 border-b border-slate-800 px-4 py-2.5">
                            <span className="h-2.5 w-2.5 rounded-full bg-slate-700" />
                            <span className="h-2.5 w-2.5 rounded-full bg-slate-700" />
                            <span className="h-2.5 w-2.5 rounded-full bg-slate-700" />
                            <span className="ml-2 text-xs text-slate-500">tagent</span>
                        </div>
                        <div className="space-y-1 p-5 text-slate-300">
                            <p><span className="text-slate-500">$</span> tagent status</p>
                            <p className="text-emerald-400">✓ 12 nodes · 312 pods · 2 active incidents</p>
                            <p className="pt-2"><span className="text-slate-500">$</span> tagent analyze &quot;why is checkout slow?&quot;</p>
                            <p className="text-indigo-300">→ DB connection pool exhausted (87/100)</p>
                            <p className="text-indigo-300">→ Blast radius: checkout, orders, notifications</p>
                            <p className="pt-2"><span className="text-slate-500">$</span> tagent remediate restart-pod -n prod -t payment-api-7f9c --dry-run</p>
                            <p className="text-cyan-300">ℹ [DRY-RUN] would restart prod/payment-api-7f9c</p>
                        </div>
                    </div>
                </div>
            </section>

            {/* ── Deployment ── */}
            <section className="border-t border-border">
                <div className="mx-auto max-w-6xl px-6 py-24">
                    <div className="max-w-2xl">
                        <SectionLabel>Deployment</SectionLabel>
                        <h2 className="mt-3 text-[38px] font-semibold leading-[1.08] tracking-[-0.02em] text-slate-950">
                            Start watching.<span className="block text-slate-400">Automate when ready.</span>
                        </h2>
                    </div>
                    <ol className="mt-14 grid gap-8 md:grid-cols-4">
                        {[
                            { t: "Install with Helm", d: "One command deploys every service and a local model." },
                            { t: "Watch first", d: "Tagent observes and explains, without changing anything." },
                            { t: "Approve fixes", d: "Review suggested remediations and approve them in one click." },
                            { t: "Automate", d: "Turn on Night Guardian for the fixes you trust." },
                        ].map((s, i) => (
                            <li key={s.t} className="relative border-t-2 border-slate-200 pt-6">
                                <span className="absolute -top-[5px] left-0 h-2 w-2 rounded-full bg-indigo-600" />
                                <span className="font-mono text-xs text-slate-400">Step {i + 1}</span>
                                <p className="mt-2 text-[16px] font-semibold text-slate-900">{s.t}</p>
                                <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{s.d}</p>
                            </li>
                        ))}
                    </ol>
                    <div className="mt-12 flex items-center gap-3 overflow-x-auto rounded-xl border border-border bg-slate-950 px-5 py-4 font-mono text-xs text-slate-300">
                        <span className="select-none text-slate-500">$</span>
                        <span className="whitespace-nowrap">helm install tagent ./helm-charts/tagent -n tagent --create-namespace</span>
                    </div>
                </div>
            </section>

            {/* ── Closing CTA ── */}
            <section className="relative overflow-hidden border-t border-border">
                <Art name="footer" alt="" className="absolute inset-0 h-full w-full" decorative />
                <div className="absolute inset-0 bg-gradient-to-b from-white via-white/70 to-white/20" aria-hidden="true" />
                <div className="relative mx-auto flex max-w-6xl flex-col items-center px-6 py-32 text-center">
                    <h2 className="max-w-3xl text-[40px] font-semibold leading-[1.05] tracking-[-0.02em] text-slate-950 sm:text-[52px]">
                        Ready to hand off the pager?
                    </h2>
                    <p className="mt-5 max-w-xl text-[16px] text-slate-600">Start by watching one cluster. Let Tagent show you what it finds before you let it fix anything.</p>
                    <button onClick={() => onStart(primary)} className="mt-9 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-6 py-3.5 text-[14px] font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700">
                        {firstRun ? "Create admin account" : "Sign in to Tagent"} <ArrowRight className="h-4 w-4" />
                    </button>
                    <button onClick={() => onStart("link")} className="mt-4 text-xs font-medium text-slate-500 hover:text-slate-900">Have an access link from your admin?</button>
                </div>
            </section>

            {/* ── Footer ── */}
            <footer className="border-t border-border bg-white">
                <div className="mx-auto flex max-w-6xl flex-col gap-6 px-6 py-10 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-2.5">
                        <Image src="/logo.png" alt="" width={24} height={24} className="rounded-md" />
                        <span className="text-xs font-semibold text-slate-900">Tagent</span>
                        <span className="text-xs text-slate-400">AI operations for Kubernetes</span>
                    </div>
                    <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-slate-500">
                        {navLinks.map(l => <a key={l.href} href={l.href} className="hover:text-slate-900">{l.label}</a>)}
                    </nav>
                    <p className="flex items-center gap-1.5 text-xs text-slate-400"><Server className="h-3.5 w-3.5" /> Runs in your cluster</p>
                </div>
            </footer>
        </div>
    );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
    return <p className="text-xs font-semibold uppercase tracking-[0.16em] text-indigo-600">{children}</p>;
}

/** Artwork slot: shows /landing/<name>.webp, or a soft gradient until the file exists. */
function Art({ name, alt, className = "", decorative = false }: { name: string; alt: string; className?: string; decorative?: boolean }) {
    const [missing, setMissing] = useState(false);
    return (
        <div className={`relative overflow-hidden ${decorative ? "" : "border border-border"} ${className}`} aria-hidden={decorative || undefined}>
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_30%_20%,#e0e7ff_0%,transparent_55%),radial-gradient(ellipse_at_80%_80%,#ede9fe_0%,transparent_55%),linear-gradient(180deg,#ffffff,#f8fafc)]" />
            <div className="absolute inset-0 bg-[radial-gradient(#c7d2fe_1px,transparent_1px)] bg-[size:22px_22px] opacity-60 [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]" />
            {!missing && (
                <Image
                    src={`/landing/${name}.webp`}
                    alt={decorative ? "" : alt}
                    fill
                    sizes="(min-width: 1024px) 1100px, 100vw"
                    className="object-cover"
                    onError={() => setMissing(true)}
                />
            )}
        </div>
    );
}

function LiveClock() {
    const [now, setNow] = useState<string | null>(null);
    useEffect(() => {
        const tick = () => setNow(new Date().toISOString().slice(11, 19));
        tick();
        const id = setInterval(tick, 1000);
        return () => clearInterval(id);
    }, []);
    return (
        <p className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 font-mono text-xs font-medium text-emerald-700">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 motion-safe:animate-pulse" />
            LIVE {now ?? "--:--:--"} UTC
        </p>
    );
}

function ProductPreview() {
    return (
        <div className="mt-12 rounded-2xl border border-border bg-white p-2 shadow-[0_30px_80px_-30px_rgba(79,70,229,0.30)]" aria-hidden="true">
            <div className="rounded-xl border border-border bg-slate-50">
                <div className="flex items-center gap-1.5 border-b border-border px-4 py-2.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-red-300" />
                    <span className="h-2.5 w-2.5 rounded-full bg-amber-300" />
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-300" />
                    <span className="ml-3 font-mono text-xs text-slate-400">tagent / dashboard</span>
                </div>
                <div className="grid gap-3 p-4 md:grid-cols-4">
                    {[
                        { label: "Cluster health", value: "98.4%", tone: "text-emerald-600" },
                        { label: "Active incidents", value: "2", tone: "text-red-600" },
                        { label: "Auto-resolved today", value: "14", tone: "text-indigo-600" },
                        { label: "Pods watched", value: "312", tone: "text-slate-900" },
                    ].map(k => (
                        <div key={k.label} className="rounded-lg border border-border bg-white p-4">
                            <p className="text-xs text-slate-500">{k.label}</p>
                            <p className={`mt-1 font-mono text-[28px] font-semibold ${k.tone}`}>{k.value}</p>
                        </div>
                    ))}
                    <div className="rounded-lg border border-border bg-white p-4 md:col-span-2">
                        <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-slate-600">
                            <Activity className="h-3.5 w-3.5 text-indigo-500" /> CPU and memory, last 1h
                        </div>
                        <svg viewBox="0 0 200 60" className="h-28 w-full" preserveAspectRatio="none">
                            <defs>
                                <linearGradient id="lp-g1" x1="0" x2="0" y1="0" y2="1">
                                    <stop offset="0" stopColor="#6366f1" stopOpacity="0.25" />
                                    <stop offset="1" stopColor="#6366f1" stopOpacity="0" />
                                </linearGradient>
                            </defs>
                            <path d="M0 42 L25 36 L50 40 L75 24 L100 30 L125 16 L150 22 L175 12 L200 18 L200 60 L0 60Z" fill="url(#lp-g1)" />
                            <path d="M0 42 L25 36 L50 40 L75 24 L100 30 L125 16 L150 22 L175 12 L200 18" fill="none" stroke="#6366f1" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
                            <path d="M0 50 L25 48 L50 46 L75 47 L100 42 L125 44 L150 38 L175 40 L200 36" fill="none" stroke="#8b5cf6" strokeWidth="1.5" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
                        </svg>
                    </div>
                    <div className="space-y-2.5 rounded-lg border border-border bg-white p-4 md:col-span-2">
                        <p className="text-xs font-medium text-slate-600">Recent incidents</p>
                        {[
                            { t: "payments-api CrashLoopBackOff", s: "Investigating", c: "bg-red-500" },
                            { t: "node-3 memory pressure", s: "Watching", c: "bg-amber-500" },
                            { t: "checkout OOMKilled", s: "Auto-fixed", c: "bg-emerald-500" },
                        ].map(i => (
                            <div key={i.t} className="flex items-center gap-2 text-xs text-slate-700">
                                <span className={`h-2 w-2 shrink-0 rounded-full ${i.c}`} />
                                <span className="flex-1 truncate">{i.t}</span>
                                <span className="text-xs text-slate-400">{i.s}</span>
                            </div>
                        ))}
                    </div>
                    <div className="flex items-start gap-2.5 rounded-lg border border-violet-200 bg-violet-50 p-4 md:col-span-4">
                        <Bot className="mt-0.5 h-4 w-4 shrink-0 text-violet-600" />
                        <p className="text-xs leading-snug text-violet-900">
                            <span className="font-semibold">Root cause:</span> the memory limit of 256Mi is below the observed peak of 310Mi.
                            Suggested fix: raise the limit to 512Mi. Dry-run passed, waiting for approval.
                        </p>
                    </div>
                </div>
            </div>
        </div>
    );
}
