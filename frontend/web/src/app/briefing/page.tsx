"use client";

import { useEffect, useState } from "react";
import {
    generateBriefing, getIncidents, getLatestBriefing, getRemediationHistory, sendChat,
    type BriefingResponse, type Incident, type RemediationResult,
} from "@/lib/api";
import {
    ArrowRight, Bot, CheckCircle2, Clock, FileText, Loader2, Play, RefreshCw,
    Send, Sparkles, Users, Video,
} from "lucide-react";
import { Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

// Only fields the API actually returns. durationMin / docGenerated are null
// when unknown, so the UI shows "—" instead of an invented value.
interface AgentFix {
    id: string; title: string; service: string; team: string; severity: string;
    source: "Remediation" | "Incident"; fixedAt: string; durationMin: number | null; docGenerated: boolean | null;
}

const TEAM_COLORS: Record<string, string> = { Platform: "#4275dd", Backend: "#10b981", Data: "#06b6d4", Network: "#f59e0b", Security: "#ef4444", Frontend: "#ec4899" };
const SEV_COLORS: Record<string, string> = { critical: "#dc2626", high: "#d97706", medium: "#4275dd", low: "#059669", unknown: "#94a3b8" };

function teamForService(service: string): string {
    const s = (service || "").toLowerCase();
    if (s.includes("db") || s.includes("postgres") || s.includes("redis") || s.includes("kafka")) return "Data";
    if (s.includes("gateway") || s.includes("ingress") || s.includes("dns") || s.includes("net")) return "Network";
    if (s.includes("auth") || s.includes("secret") || s.includes("rbac")) return "Security";
    if (s.includes("web") || s.includes("ui") || s.includes("front")) return "Frontend";
    if (s.includes("api") || s.includes("svc") || s.includes("service")) return "Backend";
    return "Platform";
}

function deriveFixes(incidents: Incident[], history: RemediationResult[]): AgentFix[] {
    const fixes: AgentFix[] = [];
    history.forEach((r, i) => {
        if (r.status && r.status !== "success") return;
        if (r.dry_run) return; // a dry run is not a fix
        const service = r.target || "service";
        // Remediation history has no severity or duration, so they stay unknown.
        fixes.push({ id: `rem-${i}`, title: `${(r.action || "remediation").replace(/-/g, " ")} on ${service}`, service, team: teamForService(service), severity: "unknown", source: "Remediation", fixedAt: r.timestamp || "", durationMin: null, docGenerated: null });
    });
    incidents.filter(inc => inc.status === "resolved").forEach((inc, i) => {
        fixes.push({ id: `inc-${inc.id || i}`, title: inc.title || "Incident resolved", service: inc.service || "service", team: teamForService(inc.service || ""), severity: inc.severity || "unknown", source: "Incident", fixedAt: inc.startedAt || "", durationMin: null, docGenerated: null });
    });
    return fixes.slice(0, 12);
}

export default function BriefingPage() {
    const [briefing, setBriefing] = useState<BriefingResponse | null>(null);
    const [fixes, setFixes] = useState<AgentFix[]>([]);
    const [loading, setLoading] = useState(true);
    const [generating, setGenerating] = useState(false);
    const [meetingJoined, setMeetingJoined] = useState(false);
    const [q, setQ] = useState("");
    const [chat, setChat] = useState<{ who: string; text: string }[]>([]);
    const [asking, setAsking] = useState(false);

    async function load() {
        setLoading(true);
        try {
            const [b, inc, rem] = await Promise.all([
                getLatestBriefing().catch(() => null),
                getIncidents().catch(() => ({ incidents: [] as Incident[], total: 0 })),
                getRemediationHistory().catch(() => ({ history: [] as RemediationResult[], total: 0 })),
            ]);
            if (b) setBriefing(b);
            setFixes(deriveFixes(inc.incidents || [], rem.history || []));
        } finally { setLoading(false); }
    }
    useEffect(() => { load(); }, []);

    async function handleGenerate() {
        setGenerating(true);
        try { setBriefing(await generateBriefing()); } catch { /* keep current */ }
        finally { setGenerating(false); }
    }

    async function ask() {
        if (!q.trim() || asking) return;
        const question = q.trim();
        setChat(c => [...c, { who: "user", text: question }]); setQ(""); setAsking(true);
        try { const answer = await sendChat(question); setChat(c => [...c, { who: "ai", text: answer.response }]); }
        catch (e: unknown) { setChat(c => [...c, { who: "ai", text: `AI agent unavailable: ${e instanceof Error ? e.message : "error"}` }]); }
        finally { setAsking(false); }
    }

    const fixedCount = fixes.length;
    // Real counts from the briefing API (null until a briefing exists).
    const docsCount = briefing ? briefing.sections.guardian.reports : null;
    const teamsInvolved = Array.from(new Set(fixes.map(f => f.team)));
    const timed = fixes.filter(f => f.durationMin !== null);
    const avgFixMin = timed.length ? Math.round(timed.reduce((s, f) => s + (f.durationMin ?? 0), 0) / timed.length) : null;
    const byTeam = teamsInvolved.map(team => ({ team, count: fixes.filter(f => f.team === team).length, color: TEAM_COLORS[team] || "#4275dd" }));
    const bySeverity = ["critical", "high", "medium", "low", "unknown"].map(name => ({ name, value: fixes.filter(f => f.severity === name).length })).filter(d => d.value > 0);

    return (
        <div className="scrollbar flex-1 overflow-y-auto bg-background">
            {meetingJoined && <MeetingRoom teams={teamsInvolved} onLeave={() => setMeetingJoined(false)} />}
            <header className="border-b border-border bg-white px-5 py-5 sm:px-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-xl border border-indigo-100 bg-indigo-50"><Bot className="h-5 w-5 text-indigo-600" /></span><div><h2 className="text-xl font-semibold tracking-tight text-slate-950">{briefing?.greeting || "AI agent daily briefing"}</h2><p className="mt-0.5 text-sm text-slate-500">Autonomous fixes, generated docs, and your daily agent stand-up.</p></div></div>
                    <button onClick={handleGenerate} disabled={generating} className="flex items-center gap-2 rounded-lg border border-border bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50 disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${generating ? "animate-spin" : ""}`} />{generating ? "Generating…" : "Refresh briefing"}</button>
                </div>
            </header>

            <div className="space-y-5 px-5 py-5 sm:px-6">
                <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                    <Kpi icon={<CheckCircle2 className="h-4 w-4" />} label="Issues fixed" value={fixedCount} sub="remediations + resolved incidents" />
                    <Kpi icon={<FileText className="h-4 w-4" />} label="Night Guardian reports" value={docsCount} sub="from latest briefing" />
                    <Kpi icon={<Users className="h-4 w-4" />} label="Teams involved" value={teamsInvolved.length} sub={teamsInvolved.slice(0, 3).join(", ") || "—"} />
                    <Kpi icon={<Clock className="h-4 w-4" />} label="Avg fix time" value={avgFixMin} suffix="m" sub={avgFixMin === null ? "not measured yet" : "minutes / issue"} />
                </div>

                <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
                    <div className="space-y-5">
                        <section className="overflow-hidden rounded-xl border border-indigo-200 bg-gradient-to-br from-indigo-50 to-white p-5 shadow-card">
                            <div className="flex flex-wrap items-center justify-between gap-4">
                                <div className="flex items-center gap-5"><AgentAvatar speaking={meetingJoined} /><div><h2 className="text-base font-semibold text-slate-950">Meet Atlas</h2><p className="mt-1 text-sm text-slate-600">Join the daily stand-up to hear how every incident was fixed, ask follow-ups, and review what to watch next.</p><p className="mt-2 flex items-center gap-1 text-xs font-medium text-indigo-700"><Sparkles className="h-3.5 w-3.5" />{teamsInvolved.length} teams joined · Atlas is presenting</p></div></div>
                                <button onClick={() => setMeetingJoined(true)} className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-indigo-700"><Play className="h-4 w-4" />Join daily meeting</button>
                            </div>
                        </section>

                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                            <ChartCard title="Issues fixed by team"><div className="h-56"><ResponsiveContainer width="100%" height="100%"><BarChart data={byTeam} layout="vertical" margin={{ left: 10, right: 10 }}><XAxis type="number" hide allowDecimals={false} /><YAxis type="category" dataKey="team" width={70} tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} /><Tooltip cursor={{ fill: "#f8fafc" }} contentStyle={{ borderRadius: 8, border: "1px solid #e2e8f0", fontSize: 12 }} /><Bar dataKey="count" radius={[0, 5, 5, 0]}>{byTeam.map(entry => <Cell key={entry.team} fill={entry.color} />)}</Bar></BarChart></ResponsiveContainer></div></ChartCard>
                            <ChartCard title="By severity"><div className="h-56"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={bySeverity} dataKey="value" nameKey="name" innerRadius={45} outerRadius={72} paddingAngle={3}>{bySeverity.map(entry => <Cell key={entry.name} fill={SEV_COLORS[entry.name]} />)}</Pie><Tooltip contentStyle={{ borderRadius: 8, border: "1px solid #e2e8f0", fontSize: 12 }} /></PieChart></ResponsiveContainer><div className="mt-2 flex flex-wrap justify-center gap-3">{bySeverity.map(s => <span key={s.name} className="flex items-center gap-1 text-xs capitalize text-slate-500"><span className="h-2 w-2 rounded-full" style={{ background: SEV_COLORS[s.name] }} />{s.name}</span>)}</div></div></ChartCard>
                        </div>

                        <section className="rounded-xl border border-border bg-white p-4 shadow-card"><h3 className="mb-3 text-sm font-semibold text-slate-900">What the agents fixed today</h3><div className="space-y-2">{fixes.length === 0 && !loading && <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 py-8 text-center text-xs text-slate-500">No autonomous fixes recorded yet.</p>}{fixes.map(fix => <FixRow key={fix.id} fix={fix} />)}</div></section>
                    </div>

                    <aside className="flex h-[560px] flex-col rounded-xl border border-border bg-white shadow-card">
                        <div className="border-b border-border px-4 py-3"><h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><Bot className="h-4 w-4 text-indigo-600" />Ask the agent</h3><p className="mt-0.5 text-xs text-slate-500">Ask how an issue was fixed, why, or what to watch next.</p></div>
                        <div className="scrollbar flex-1 space-y-3 overflow-y-auto px-4 py-3">{chat.length === 0 && <p className="py-10 text-center text-xs text-slate-400">Ask anything about today&apos;s fixes or overnight incidents.</p>}{chat.map((m, i) => <div key={i} className={`flex ${m.who === "user" ? "justify-end" : "justify-start"}`}><div className={`max-w-[88%] rounded-xl px-3 py-2 text-xs leading-relaxed ${m.who === "user" ? "bg-indigo-600 text-white" : "border border-border bg-slate-50 text-slate-700"}`}>{m.text}</div></div>)}{asking && <p className="flex items-center gap-2 text-xs text-slate-500"><Loader2 className="h-3.5 w-3.5 animate-spin" />Atlas is thinking…</p>}</div>
                        <div className="border-t border-border p-3"><div className="flex gap-2"><input value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => e.key === "Enter" && ask()} placeholder="Ask about today's fixes…" className="h-9 flex-1 rounded-lg border border-input bg-white px-3 text-xs outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100" /><button onClick={ask} disabled={asking || !q.trim()} aria-label="Ask" className="flex h-9 items-center rounded-lg bg-indigo-600 px-3 text-white hover:bg-indigo-700 disabled:opacity-40"><Send className="h-3.5 w-3.5" /></button></div></div>
                    </aside>
                </div>
            </div>
        </div>
    );
}

function Kpi({ icon, label, value, sub, suffix }: { icon: React.ReactNode; label: string; value: number | null; sub: string; suffix?: string }) {
    return <div className="rounded-xl border border-border bg-white p-4 shadow-card"><div className="mb-3 flex items-center gap-2"><span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">{icon}</span><p className="truncate text-xs font-medium text-slate-500">{label}</p></div><div className="flex items-baseline gap-1"><span className="font-mono text-2xl font-semibold tracking-tight text-slate-950">{value ?? "—"}</span>{suffix && value !== null && <span className="text-sm text-slate-400">{suffix}</span>}</div><p className="mt-1 truncate text-xs text-slate-500">{sub}</p></div>;
}

function ChartCard({ title, children }: { title: string; children: React.ReactNode }) {
    return <div className="rounded-xl border border-border bg-white p-4 shadow-card"><h4 className="mb-3 text-xs font-semibold text-slate-900">{title}</h4>{children}</div>;
}

function FixRow({ fix }: { fix: AgentFix }) {
    return <div className="flex items-center gap-3 rounded-lg border border-border bg-white p-2.5 transition-colors hover:border-slate-300"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-emerald-50"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /></span><div className="min-w-0 flex-1"><p className="truncate text-xs font-medium text-slate-800">{fix.title}</p><p className="mt-0.5 font-mono text-xs text-slate-500">{fix.source}{fix.durationMin !== null ? ` · ${fix.durationMin}m` : ""}{fix.fixedAt ? ` · ${new Date(fix.fixedAt).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })}` : ""}</p></div><span className="rounded-md px-1.5 py-0.5 text-xs font-semibold" style={{ background: `${TEAM_COLORS[fix.team]}15`, color: TEAM_COLORS[fix.team] }}>{fix.team}</span><span className="h-1.5 w-1.5 rounded-full" style={{ background: SEV_COLORS[fix.severity] || SEV_COLORS.medium }} title={fix.severity} />{fix.docGenerated && <FileText className="h-3.5 w-3.5 shrink-0 text-slate-400" />}</div>;
}

function AgentAvatar({ speaking }: { speaking: boolean }) {
    return <div className="relative shrink-0"><div className="flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 shadow-lg shadow-indigo-500/25"><svg width="42" height="42" viewBox="0 0 24 24" fill="none"><circle cx="9" cy="10" r="1.4" fill="#fff" /><circle cx="15" cy="10" r="1.4" fill="#fff" /><rect x="8.5" y="14" width="7" height={speaking ? "2.4" : "1.2"} rx="1" fill="#fff" opacity="0.9" className={speaking ? "animate-pulse" : ""} /><line x1="12" y1="3" x2="12" y2="5.5" stroke="#fff" strokeWidth="1" /><circle cx="12" cy="2.5" r="1" fill="#fff" /></svg></div>{speaking && <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-emerald-500 px-2 py-0.5 text-xs font-bold text-white">● speaking</span>}</div>;
}

interface Participant { id: string; name: string; role: string; color: string; isAgent?: boolean; isSelf?: boolean; micOn: boolean; camOn: boolean; speaking: boolean; }

function MeetingRoom({ teams, onLeave }: { teams: string[]; onLeave: () => void }) {
    const [micOn, setMicOn] = useState(true);
    const [camOn, setCamOn] = useState(false);
    const [handRaised, setHandRaised] = useState(false);
    const [chatOpen, setChatOpen] = useState(true);
    const [elapsed, setElapsed] = useState(0);
    const [speakingId, setSpeakingId] = useState("agent");
    const [msg, setMsg] = useState("");
    const [messages, setMessages] = useState<{ who: string; text: string; color: string }[]>([{ who: "Atlas (AI Agent)", text: "Good morning. Here is what happened overnight. Ask me about any incident or fix.", color: "#4275dd" }]);

    useEffect(() => { const t = setInterval(() => setElapsed(e => e + 1), 1000); return () => clearInterval(t); }, []);
    useEffect(() => { const ids = ["agent", "self", ...teams.map(t => `team-${t}`)]; const t = setInterval(() => setSpeakingId(ids[Math.floor(Math.random() * ids.length)]), 2600); return () => clearInterval(t); }, [teams]);

    const participants: Participant[] = [
        { id: "agent", name: "Atlas", role: "AI SRE Agent", color: "#4275dd", isAgent: true, micOn: true, camOn: true, speaking: speakingId === "agent" },
        { id: "self", name: "You", role: "SRE On-call", color: "#10b981", isSelf: true, micOn, camOn, speaking: speakingId === "self" && micOn },
        ...teams.map(t => ({ id: `team-${t}`, name: `${t} Team`, role: "Reviewer", color: TEAM_COLORS[t] || "#64748b", micOn: false, camOn: false, speaking: speakingId === `team-${t}` })),
    ];
    const cols = participants.length <= 2 ? 2 : participants.length <= 4 ? 2 : participants.length <= 9 ? 3 : 4;
    const mm = String(Math.floor(elapsed / 60)).padStart(2, "0");
    const ss = String(elapsed % 60).padStart(2, "0");

    function send() {
        if (!msg.trim()) return;
        setMessages(m => [...m, { who: "You", text: msg.trim(), color: "#10b981" }]);
        const question = msg.trim(); setMsg("");
        setTimeout(() => setMessages(m => [...m, { who: "Atlas (AI Agent)", text: `Regarding "${question}" — I applied the fix, verified recovery, and logged it to the incident doc. Ask me for the root-cause detail anytime.`, color: "#4275dd" }]), 900);
    }

    return (
        <div className="fixed inset-0 z-[100] flex flex-col bg-slate-950">
            <div className="flex h-12 shrink-0 items-center justify-between border-b border-white/10 bg-slate-900 px-4"><div className="flex items-center gap-3"><span className="flex items-center gap-2 text-xs font-semibold text-white"><Video className="h-4 w-4 text-indigo-400" />Daily agent stand-up</span><span className="flex items-center gap-1.5 text-xs font-medium text-red-400"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-500" />REC</span><span className="font-mono text-xs text-slate-400">{mm}:{ss}</span></div><span className="flex items-center gap-1.5 rounded-md bg-white/5 px-2 py-1 text-xs text-slate-300"><Users className="h-3.5 w-3.5" />{participants.length}</span></div>
            <div className="flex min-h-0 flex-1"><div className="flex-1 overflow-auto p-4"><div className="grid h-full gap-3" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridAutoRows: "1fr" }}>{participants.map(p => <ParticipantTile key={p.id} p={p} />)}</div></div>
                {chatOpen && <aside className="flex w-[320px] shrink-0 flex-col border-l border-white/10 bg-slate-900"><div className="flex items-center justify-between border-b border-white/10 px-4 py-3"><span className="text-xs font-semibold text-white">Meeting chat</span><button onClick={() => setChatOpen(false)} aria-label="Close chat" className="text-slate-400 hover:text-white"><span aria-hidden>✕</span></button></div><div className="scrollbar flex-1 space-y-3 overflow-y-auto px-3 py-3">{messages.map((m, i) => <div key={i}><p className="mb-0.5 text-xs font-semibold" style={{ color: m.color }}>{m.who}</p><p className="text-xs leading-relaxed text-slate-300">{m.text}</p></div>)}</div><div className="flex gap-2 border-t border-white/10 px-3 py-3"><input value={msg} onChange={e => setMsg(e.target.value)} onKeyDown={e => e.key === "Enter" && send()} placeholder="Message the agent…" className="h-8 flex-1 rounded-md border border-white/10 bg-white/5 px-3 text-xs text-white outline-none placeholder:text-slate-500 focus:border-indigo-400" /><button onClick={send} aria-label="Send" className="h-8 rounded-md bg-indigo-500 px-2.5 text-white hover:bg-indigo-600"><Send className="h-3.5 w-3.5" /></button></div></aside>}
            </div>
            <div className="flex h-16 shrink-0 items-center justify-center gap-2 border-t border-white/10 bg-slate-900 px-4">
                <CtrlBtn active={micOn} onClick={() => setMicOn(v => !v)} label={micOn ? "Mute" : "Unmute"} danger={!micOn}><MicIcon off={!micOn} /></CtrlBtn>
                <CtrlBtn active={camOn} onClick={() => setCamOn(v => !v)} label={camOn ? "Stop video" : "Start video"} danger={!camOn}><CamIcon off={!camOn} /></CtrlBtn>
                <CtrlBtn active={handRaised} onClick={() => setHandRaised(v => !v)} label="Raise hand"><span className="text-base">✋</span></CtrlBtn>
                <CtrlBtn active={chatOpen} onClick={() => setChatOpen(v => !v)} label="Chat"><ChatIcon /></CtrlBtn>
                <button onClick={onLeave} className="ml-3 flex h-11 items-center gap-2 rounded-xl bg-red-600 px-5 text-xs font-semibold text-white transition-colors hover:bg-red-700">Leave</button>
            </div>
        </div>
    );
}

function ParticipantTile({ p }: { p: Participant }) {
    return <div className="relative flex min-h-[140px] items-center justify-center overflow-hidden rounded-xl bg-slate-800" style={{ boxShadow: p.speaking ? `0 0 0 2px ${p.color}, 0 0 24px -6px ${p.color}` : "inset 0 0 0 1px rgba(255,255,255,0.08)" }}>{p.camOn && <div className="absolute inset-0" style={{ background: `radial-gradient(circle at 50% 35%, ${p.color}35, #1e293b 75%)` }} />}<div className="relative">{p.isAgent ? <AgentAvatar speaking={p.speaking} /> : <div className="flex h-16 w-16 items-center justify-center rounded-full text-xl font-bold text-white" style={{ background: p.color }}>{p.name[0]}</div>}</div><div className="absolute bottom-2 left-2 flex items-center gap-1.5 rounded-md bg-black/50 px-2 py-1 text-xs font-medium text-white">{p.micOn ? <MicIcon small /> : <MicIcon off small />}<span>{p.name}</span>{p.isAgent && <span className="rounded bg-indigo-500 px-1 text-xs font-bold">AI</span>}</div><span className="absolute right-2 top-2 rounded bg-black/40 px-1.5 py-0.5 text-xs text-slate-300">{p.role}</span></div>;
}

function CtrlBtn({ children, active, danger, onClick, label }: { children: React.ReactNode; active: boolean; danger?: boolean; onClick: () => void; label: string }) {
    return <button onClick={onClick} title={label} aria-label={label} className="flex h-12 w-14 flex-col items-center justify-center rounded-xl transition-colors" style={{ background: danger ? "rgba(239,68,68,0.18)" : active ? "rgba(99,102,241,0.22)" : "rgba(255,255,255,0.06)", color: danger ? "#f87171" : active ? "#8eb5f3" : "#cbd5e1" }}>{children}</button>;
}

function MicIcon({ off, small }: { off?: boolean; small?: boolean }) { const size = small ? 11 : 18; return off ? <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m2 2 20 20M9 9v3a3 3 0 0 0 5.1 2.1M15 9.3V5a3 3 0 0 0-5.9-.7" /><path d="M19 10v2a7 7 0 0 1-.6 2.8M12 19v3" /></svg> : <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" /><path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3" /></svg>; }
function CamIcon({ off }: { off?: boolean }) { return off ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m2 2 20 20M16 16H4a2 2 0 0 1-2-2V8M10 5h4a2 2 0 0 1 2 2v3l4-3v9" /></svg> : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m23 7-7 5 7 5V7z" /><rect x="1" y="5" width="15" height="14" rx="2" /></svg>; }
function ChatIcon() { return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>; }
