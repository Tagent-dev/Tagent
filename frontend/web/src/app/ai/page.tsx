"use client";

import { useEffect, useRef, useState } from "react";
import { sendChat, type ChatModelChoice } from "@/lib/api";
import { ChatModelPicker } from "@/components/models/ChatModelPicker";
import { ArrowUpRight, Bot, Clock, Loader2, MessageSquare, PanelLeftClose, PanelLeftOpen, Plus, Send, Sparkles, Trash2, User } from "lucide-react";
import { cn } from "@/lib/utils";
import { getPlatformMode } from "@/lib/platform-mode";
const chatStorageKey = () => getPlatformMode() === "demo" ? "tagent-demo-ai-sessions" : "tagent-ai-sessions";

interface ChatMessage { role: "user" | "ai"; text: string; timestamp: string; }
interface ChatSession { id: string; title: string; messages: ChatMessage[]; createdAt: string; updatedAt: string; }

const promptGroups = [
    {
        label: "Quick start", icon: Sparkles, prompts: [
            { q: "What is the cluster health?" },
            { q: "How many pods are failing?" },
            { q: "Show me high-restart pods" },
            { q: "Any active incidents?" },
        ]
    },
    {
        label: "Performance", icon: Clock, prompts: [
            { q: "Which nodes have high CPU usage?" },
            { q: "Show memory pressure across nodes" },
            { q: "Why is my service slow?" },
            { q: "What deployments are not ready?" },
        ]
    },
    {
        label: "Troubleshoot & investigate", icon: MessageSquare, prompts: [
            { q: "Root cause analysis for CrashLoopBackOff pods" },
            { q: "What changed in the last hour?" },
            { q: "Show risk scores for all services" },
            { q: "Predict which service will fail next" },
        ]
    },
];
const generateId = () => crypto.randomUUID();
const generateTitle = (message: string) => { const clean = message.replace(/\n/g, " ").trim(); return clean.length > 40 ? `${clean.slice(0, 40)}...` : clean; };
function formatTime(iso: string) { const diff = Date.now() - new Date(iso).getTime(); if (diff < 60000) return "just now"; if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`; if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`; return new Date(iso).toLocaleDateString(); }
function loadSessions(): ChatSession[] { if (typeof window === "undefined") return []; try { const raw = localStorage.getItem(chatStorageKey()); return raw ? JSON.parse(raw) : []; } catch { return []; } }
function saveSessions(sessions: ChatSession[]) { if (typeof window !== "undefined") localStorage.setItem(chatStorageKey(), JSON.stringify(sessions)); }

export default function AIPage() {
    const [sessions, setSessions] = useState<ChatSession[]>([]);
    const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
    const [input, setInput] = useState("");
    const [loading, setLoading] = useState(false);
    const [historyOpen, setHistoryOpen] = useState(true);
    const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);
    const composerRef = useRef<HTMLTextAreaElement>(null);
    const [choice, setChoice] = useState<ChatModelChoice | null>(null);
    const endRef = useRef<HTMLDivElement>(null);

    useEffect(() => { const loaded = loadSessions(); setSessions(loaded); if (loaded.length) setActiveSessionId(loaded[0].id); }, []);
    useEffect(() => { if (sessions.length) saveSessions(sessions); }, [sessions]);
    useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [sessions, activeSessionId, loading]);

    const activeSession = sessions.find(s => s.id === activeSessionId) || null;
    const messages = activeSession?.messages || [];

    function startNewChat() {
        const session: ChatSession = { id: generateId(), title: "New chat", messages: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
        setSessions(prev => [session, ...prev]); setActiveSessionId(session.id); setInput("");
    }

    function deleteSession(id: string) {
        setSessions(prev => { const updated = prev.filter(s => s.id !== id); saveSessions(updated); return updated; });
        if (activeSessionId === id) setActiveSessionId(sessions.filter(s => s.id !== id)[0]?.id || null);
    }

    function clearHistory() { setSessions([]); setActiveSessionId(null); localStorage.removeItem(chatStorageKey()); }

    async function handleSend() {
        if (!input.trim() || loading) return;
        const q = input.trim(); setInput(""); setLoading(true);
        let sessionId = activeSessionId;
        if (!sessionId) {
            const session: ChatSession = { id: generateId(), title: generateTitle(q), messages: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
            setSessions(prev => [session, ...prev]); sessionId = session.id; setActiveSessionId(sessionId);
        }
        const userMessage: ChatMessage = { role: "user", text: q, timestamp: new Date().toISOString() };
        setSessions(prev => prev.map(s => s.id === sessionId ? { ...s, title: s.messages.length === 0 ? generateTitle(q) : s.title, messages: [...s.messages, userMessage], updatedAt: userMessage.timestamp } : s));
        try {
            const result = await sendChat(q, choice);
            const reply: ChatMessage = { role: "ai", text: result.response, timestamp: new Date().toISOString() };
            setSessions(prev => prev.map(s => s.id === sessionId ? { ...s, messages: [...s.messages, reply], updatedAt: reply.timestamp } : s));
        } catch (e: unknown) {
            const message = e instanceof Error ? e.message : "Unknown error";
            const reply: ChatMessage = { role: "ai", text: `I could not complete that request: ${message}. Check the selected model on the AI Models page.`, timestamp: new Date().toISOString() };
            setSessions(prev => prev.map(s => s.id === sessionId ? { ...s, messages: [...s.messages, reply], updatedAt: reply.timestamp } : s));
        } finally { setLoading(false); }
    }

    return (
        <div className="relative flex min-h-0 flex-1 overflow-hidden bg-background">
            {mobileHistoryOpen && <button aria-label="Close chat history" onClick={() => setMobileHistoryOpen(false)} className="absolute inset-0 z-30 bg-slate-950/30 lg:hidden" />}
            {(historyOpen || mobileHistoryOpen) && (
                <aside className={cn("z-40 w-[260px] shrink-0 flex-col border-r border-border bg-white", mobileHistoryOpen ? "absolute inset-y-0 left-0 flex shadow-elevated lg:relative" : "hidden lg:flex")}>
                    <div className="flex items-center justify-between border-b border-border px-4 py-4">
                        <h3 className="text-sm font-semibold text-slate-900">Conversations</h3>
                        <button onClick={() => { setHistoryOpen(false); setMobileHistoryOpen(false); }} aria-label="Close chat history" className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100"><PanelLeftClose className="h-4 w-4" /></button>
                    </div>
                    <div className="px-3 pt-3"><button onClick={() => { startNewChat(); setMobileHistoryOpen(false); }} className="action-primary w-full"><Plus className="h-4 w-4" />New chat</button></div>
                    <div className="scrollbar min-h-0 flex-1 space-y-1 overflow-y-auto p-3">
                        {sessions.length === 0 && <div className="px-3 py-10 text-center"><MessageSquare className="mx-auto h-7 w-7 text-slate-300" /><p className="mt-3 text-xs text-slate-500">Your conversations will appear here.</p></div>}
                        {sessions.map(session => (
                            <div key={session.id} className={cn("group flex items-start gap-1 rounded-lg border", activeSessionId === session.id ? "border-indigo-200 bg-indigo-50" : "border-transparent hover:bg-slate-50")}>
                                <button onClick={() => { setActiveSessionId(session.id); setMobileHistoryOpen(false); }} className="flex min-w-0 flex-1 items-start gap-2.5 px-2.5 py-3 text-left">
                                    <MessageSquare className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                                    <span className="min-w-0"><span className="block truncate text-xs font-medium text-slate-800">{session.title}</span><span className="mt-1 block text-xs text-slate-500">{formatTime(session.updatedAt)} · {session.messages.length} messages</span></span>
                                </button>
                                <button onClick={() => deleteSession(session.id)} aria-label={"Delete " + session.title} className="mr-1 mt-2 rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-3.5 w-3.5" /></button>
                            </div>
                        ))}
                    </div>
                    {sessions.length > 0 && <div className="border-t border-border p-3"><button onClick={clearHistory} className="flex w-full items-center justify-center gap-2 rounded-lg px-2 py-2 text-xs font-medium text-slate-500 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" />Clear all history</button></div>}
                </aside>
            )}

            <section className="flex min-w-0 flex-1 flex-col overflow-hidden">
                <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border bg-white px-4 py-4 sm:px-6">
                    <div className="flex min-w-0 items-center gap-3">
                        <button onClick={() => setMobileHistoryOpen(true)} aria-label="Open chat history" className="action-secondary h-9 w-9 p-0 lg:hidden"><MessageSquare className="h-4 w-4" /></button>
                        {!historyOpen && <button onClick={() => setHistoryOpen(true)} aria-label="Expand chat history" className="action-secondary hidden h-9 w-9 p-0 lg:inline-flex"><PanelLeftOpen className="h-4 w-4" /></button>}
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600"><Sparkles className="h-5 w-5" /></span>
                        <div className="min-w-0"><h2 className="truncate text-base font-semibold text-slate-950">AI SRE assistant</h2><p className="mt-0.5 text-xs text-slate-500">Ask questions about your live cluster.</p></div>
                    </div>
                    <ChatModelPicker value={choice} onChange={setChoice} />
                </header>

                <div className="scrollbar min-h-0 flex-1 overflow-y-auto">
                    <div className="mx-auto max-w-4xl px-4 py-7 sm:px-7 sm:py-10">
                        {messages.length === 0 && (
                            <div className="mx-auto max-w-3xl">
                                <div className="rounded-xl border border-indigo-100 bg-white p-5 shadow-card sm:p-7">
                                    <div className="flex items-start gap-4">
                                        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600"><Bot className="h-6 w-6" strokeWidth={1.7} /></span>
                                        <div><h3 className="text-xl font-semibold tracking-tight text-slate-950 sm:text-2xl">What would you like to investigate?</h3><p className="mt-2 max-w-lg text-sm leading-relaxed text-slate-500">Explore cluster health, identify the cause of a failure, and understand your next remediation step.</p></div>
                                    </div>
                                </div>
                                <div className="mt-6 space-y-5">
                                    {promptGroups.map(group => <section key={group.label}>
                                        <h4 className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-slate-700"><group.icon className="h-4 w-4 text-indigo-600" />{group.label}</h4>
                                        <div className="grid gap-2 sm:grid-cols-2">{group.prompts.map(prompt => <button key={prompt.q} onClick={() => { setInput(prompt.q); composerRef.current?.focus(); }} className="group flex items-center justify-between gap-3 rounded-lg border border-border bg-white px-3.5 py-3 text-left text-sm text-slate-700 shadow-card hover:border-indigo-300 hover:text-indigo-700"><span>{prompt.q}</span><ArrowUpRight className="h-4 w-4 shrink-0 text-slate-400 group-hover:text-indigo-600" /></button>)}</div>
                                    </section>)}
                                </div>
                            </div>
                        )}
                        <div className="space-y-6" role="log" aria-label="Conversation">
                            {messages.map((message, index) => {
                                const user = message.role === "user";
                                return <div key={index} className={cn("flex items-start gap-3", user && "flex-row-reverse")}>
                                    <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border", user ? "border-indigo-100 bg-indigo-50 text-indigo-700" : "border-border bg-white text-indigo-600")}>{user ? <User className="h-4 w-4" /> : <Bot className="h-5 w-5" />}</span>
                                    <div className="min-w-0 max-w-[85%]">
                                        <div className={cn("mb-1.5 flex items-baseline gap-2 text-xs text-slate-500", user && "justify-end")}><span className="font-semibold text-slate-700">{user ? "You" : "Tagent AI"}</span><span>{formatTime(message.timestamp)}</span></div>
                                        <div className={cn("whitespace-pre-wrap break-words rounded-xl px-4 py-3 text-sm leading-relaxed", user ? "bg-indigo-600 text-white" : "border border-border bg-white text-slate-700 shadow-card")}>{message.text}</div>
                                    </div>
                                </div>;
                            })}
                            {loading && <div className="flex items-center gap-3 text-sm text-slate-500"><span className="flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-white text-indigo-600"><Bot className="h-5 w-5" /></span><Loader2 className="h-4 w-4 animate-spin text-indigo-600" />Analyzing cluster context…</div>}
                        </div>
                        <div ref={endRef} />
                    </div>
                </div>

                <div className="shrink-0 border-t border-border bg-white px-4 py-3 sm:px-6">
                    <div className="mx-auto max-w-4xl">
                        <div className="flex items-end gap-2 rounded-xl border border-input bg-white p-2 shadow-card focus-within:border-indigo-400 focus-within:ring-2 focus-within:ring-indigo-100">
                            <textarea ref={composerRef} aria-label="Ask AI SRE" value={input} onChange={event => setInput(event.target.value)} onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); handleSend(); } }} rows={2} placeholder="Ask about your cluster..." className="min-h-12 min-w-0 flex-1 resize-y bg-transparent px-2 py-2 text-sm text-slate-900 outline-none placeholder:text-slate-400" />
                            <button onClick={handleSend} disabled={loading || !input.trim()} aria-label="Send message" className="action-primary h-10 px-3"><Send className="h-4 w-4" /><span className="hidden sm:inline">Send</span></button>
                        </div>
                        <p className="mt-2 text-center text-xs text-slate-500">Review recommended infrastructure actions before applying them.</p>
                    </div>
                </div>
            </section>
        </div>
    );
}
