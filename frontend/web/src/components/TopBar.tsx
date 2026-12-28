"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Bell, ChevronRight, LogOut, Menu, Search, ShieldCheck } from "lucide-react";
import { getFleetClusters, getSafetyPolicy, updateSafetyPolicy, type ClusterRegistration, type SafetyMode, type SafetyPolicy } from "@/lib/api";
import { signOut as endSession } from "@/lib/session";
import { useSessionAccount } from "@/components/AuthGate";
import { ALL_PAGES, sectionFor } from "@/components/shell/navConfig";
import { CommandPalette } from "@/components/shell/CommandPalette";
import { PlatformModeSwitch } from "@/components/shell/PlatformModeSwitch";

// Slim top bar. Left: where you are. Middle: a button that opens the page
// switcher. Right: connection status, notifications and the account menu.
// Everything shown here is real: the cluster chip is read-only and the status
// reflects whether the cluster actually answered.

function titleFor(pathname: string): string {
    if (pathname.startsWith("/incidents/")) return "Incident detail";
    if (pathname.startsWith("/nodes/")) return "Node detail";
    return ALL_PAGES.find(p => p.href === pathname)?.label ?? "Tagent";
}

interface Notice { title: string; sub: string; time: string; color: string; unread: boolean }

function ago(iso: string): string {
    const mins = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
    if (Number.isNaN(mins)) return "";
    return mins < 60 ? `${mins}m ago` : mins < 1440 ? `${Math.floor(mins / 60)}h ago` : `${Math.floor(mins / 1440)}d ago`;
}

const ENVIRONMENT_SCOPE_KEY = "tagent_environment_scope";

export function TopBar({ onOpenNavigation }: { onOpenNavigation: () => void }) {
    const pathname = usePathname();
    const router = useRouter();
    const account = useSessionAccount();
    const title = titleFor(pathname);

    const [paletteOpen, setPaletteOpen] = useState(false);
    const [notifOpen, setNotifOpen] = useState(false);
    const [userOpen, setUserOpen] = useState(false);
    const [clusters, setClusters] = useState<ClusterRegistration[]>([]);
    const [environmentScope, setEnvironmentScope] = useState("all");
    const [notifications, setNotifications] = useState<Notice[]>([]);
    const [safetyMode, setSafetyMode] = useState<SafetyMode>("observer");
    const [safetyOpen, setSafetyOpen] = useState(false);

    const closePalette = useCallback(() => setPaletteOpen(false), []);

    // ⌘K / Ctrl+K opens the page switcher from anywhere.
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
                e.preventDefault();
                setPaletteOpen(o => !o);
            }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, []);

    useEffect(() => {
        getSafetyPolicy().then(policy => setSafetyMode(policy.mode)).catch(() => {});
        try { setEnvironmentScope(localStorage.getItem(ENVIRONMENT_SCOPE_KEY) || "all"); } catch { /* Use the all environments default. */ }
        getFleetClusters().then(data => {
            const available = data.clusters || [];
            setClusters(available);
            const saved = localStorage.getItem(ENVIRONMENT_SCOPE_KEY) || "all";
            if (saved !== "all" && !available.some(cluster => cluster.environment === saved)) setEnvironmentScope("all");
        }).catch(() => setClusters([]));

        Promise.all([
            import("@/lib/api").then(m => m.getRecentEvents()).catch(() => ({ events: [], total: 0 })),
            import("@/lib/api").then(m => m.getIncidents()).catch(() => ({ incidents: [], total: 0 })),
        ]).then(([eventsData, incidentsData]) => {
            const out: Notice[] = [];
            for (const inc of (incidentsData.incidents || []).slice(0, 5)) {
                const color = inc.severity === "critical" ? "#dc2626" : inc.severity === "high" ? "#d97706" : "#7c3aed";
                out.push({ title: `${inc.severity.charAt(0).toUpperCase() + inc.severity.slice(1)}: ${inc.title}`, sub: inc.rootCause || inc.service, time: ago(inc.startedAt), color, unread: inc.status === "active" });
            }
            for (const ev of (eventsData.events || []).slice(0, 7)) {
                const color = ev.severity === "critical" ? "#dc2626" : ev.severity === "warning" ? "#d97706" : ev.severity === "success" ? "#059669" : "#2861d5";
                out.push({ title: ev.title || ev.type, sub: ev.detail || ev.source, time: ago(ev.timestamp), color, unread: false });
            }
            setNotifications(out);
        }).catch(() => { });
    }, []);

    const name = account?.name || "User";
    const initial = name.charAt(0).toUpperCase();
    const role = account?.role || (account?.is_admin ? "Administrator" : "Member");
    const unread = notifications.filter(n => n.unread).length;

    const signOut = async () => {
        setUserOpen(false);
        await endSession();
        router.replace("/setup");
    };

    const chooseSafetyMode = async (mode: SafetyMode) => {
        setSafetyOpen(false);
        try {
            const policy = await getSafetyPolicy();
            const updated: SafetyPolicy = await updateSafetyPolicy({ ...policy, mode });
            setSafetyMode(updated.mode);
        } catch { /* Policy page provides the full error and recovery path. */ }
    };

    return (
        <>
            <header className="relative z-30 flex h-16 shrink-0 items-center gap-3 border-b border-border bg-white px-3 sm:px-5">
                {/* Where you are */}
                <div className="flex min-w-0 shrink items-center gap-2">
                    <button type="button" onClick={onOpenNavigation} aria-label="Open navigation" aria-controls="app-navigation" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border text-slate-600 hover:bg-slate-50 md:hidden"><Menu className="h-[18px] w-[18px]" /></button>
                    <span className="hidden text-sm font-medium text-slate-500 2xl:inline">{sectionFor(pathname).label}</span>
                    <ChevronRight aria-hidden className="hidden h-3.5 w-3.5 shrink-0 text-slate-400 2xl:block" />
                    <h1 className="hidden truncate text-sm font-medium tracking-tight text-slate-900 sm:block">{title}</h1>
                </div>

                {/* Page switcher */}
                <button
                    type="button"
                    onClick={() => setPaletteOpen(true)}
                    aria-label="Jump to a page"
                    className="ml-auto flex h-9 w-9 shrink-0 items-center justify-center gap-2 rounded-lg border border-border bg-slate-50 px-2.5 text-left text-sm text-slate-500 transition-colors hover:border-slate-300 hover:bg-white focus-visible:ring-2 focus-visible:ring-ring lg:w-full lg:max-w-[220px] lg:justify-start"
                >
                    <Search className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    <span className="hidden flex-1 truncate lg:inline">Search workspace</span>
                    <kbd className="hidden rounded border border-slate-200 bg-white px-1.5 py-px text-xs text-slate-500 lg:inline">Ctrl K</kbd>
                </button>

                <div className="flex shrink-0 items-center gap-2 sm:gap-2">
                    <PlatformModeSwitch />
                    <select
                        aria-label="Choose environment or cluster"
                        value={environmentScope}
                        onChange={event => {
                            const value = event.target.value;
                            setEnvironmentScope(value);
                            try { localStorage.setItem(ENVIRONMENT_SCOPE_KEY, value); } catch { /* Keep the current selection for this session. */ }
                            window.dispatchEvent(new CustomEvent("tagent-environment-scope-change", { detail: value }));
                        }}
                        className="hidden h-9 max-w-[190px] min-w-[142px] rounded-lg border border-border bg-white px-2.5 text-sm font-medium text-slate-800 sm:block"
                    >
                        <option value="all">All environments</option>
                        {[...new Set(clusters.map(cluster => cluster.environment).filter(Boolean))].map(environment => <option key={environment} value={environment}>{environment.charAt(0).toUpperCase() + environment.slice(1)}</option>)}
                    </select>
                    <div className="relative hidden sm:block">
                        <button type="button" onClick={() => setSafetyOpen(v => !v)} aria-expanded={safetyOpen} aria-haspopup="menu" className="inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-white px-3 text-sm font-medium text-slate-800 shadow-sm hover:bg-slate-50"><ShieldCheck className="h-4 w-4 text-indigo-600" /><span className="capitalize">{safetyMode.replace("-", " ")}</span></button>
                        {safetyOpen && <div role="menu" className="absolute right-0 top-full z-50 mt-2 w-60 rounded-xl border border-border bg-white p-1.5 shadow-elevated">{(["observer", "approval-required", "autonomous"] as const).map(mode => <button key={mode} role="menuitemradio" aria-checked={mode === safetyMode} onClick={() => void chooseSafetyMode(mode)} className="block w-full rounded-lg px-3 py-2 text-left text-sm capitalize hover:bg-indigo-50">{mode.replace("-", " ")}</button>)}<a href="/policies" className="mt-1 block border-t border-border px-3 py-2 text-sm font-medium text-indigo-700">Configure safety policies</a></div>}
                    </div>
                    {/* Notifications */}
                    <div className="relative">
                        <button
                            type="button"
                            onClick={() => { setNotifOpen(o => !o); setUserOpen(false); }}
                            aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
                            aria-expanded={notifOpen}
                            className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-border text-slate-500 transition-colors hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-ring"
                        >
                            <Bell className="h-4 w-4" />
                            {unread > 0 && <span className="absolute right-1 top-1 h-2 w-2 rounded-full border border-white bg-red-500" aria-hidden />}
                        </button>
                        {notifOpen && (
                            <>
                                <div className="fixed inset-0 z-40" onClick={() => setNotifOpen(false)} />
                                <div className="fixed right-3 top-14 z-50 mt-2 w-[min(360px,calc(100vw-24px))] sm:absolute sm:right-0 sm:top-full overflow-hidden rounded-xl border border-border bg-white shadow-elevated">
                                    <div className="flex items-center justify-between border-b border-border px-4 py-3">
                                        <h2 className="text-sm font-semibold text-slate-900">Notifications</h2>
                                        <span className="text-xs text-slate-500">{unread} unread</span>
                                    </div>
                                    <div className="max-h-[400px] overflow-y-auto">
                                        {notifications.length === 0 && <p className="px-4 py-6 text-center text-xs text-slate-500">Nothing new.</p>}
                                        {notifications.map((n, i) => (
                                            <div key={i} className={`flex items-start gap-3 border-b border-border/70 px-4 py-2.5 ${n.unread ? "bg-indigo-50/50" : ""}`}>
                                                <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: n.color }} />
                                                <div className="min-w-0 flex-1">
                                                    <p className={`text-sm leading-snug ${n.unread ? "font-semibold text-slate-900" : "text-slate-700"}`}>{n.title}</p>
                                                    <p className="mt-0.5 truncate text-xs text-slate-500">{n.sub}</p>
                                                </div>
                                                <span className="mt-0.5 shrink-0 font-mono text-xs text-slate-500">{n.time}</span>
                                            </div>
                                        ))}
                                    </div>
                                    <div className="border-t border-border bg-slate-50/60 px-4 py-2.5">
                                        <a href="/timeline" className="text-sm font-medium text-indigo-600 hover:text-indigo-700">Open the incident timeline →</a>
                                    </div>
                                </div>
                            </>
                        )}
                    </div>

                    {/* Account */}
                    <div className="relative">
                        <button
                            type="button"
                            onClick={() => { setUserOpen(o => !o); setNotifOpen(false); }}
                            aria-label="Account menu"
                            aria-haspopup="menu"
                            aria-expanded={userOpen}
                            className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-100 bg-slate-100 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                        >
                            {initial}
                        </button>
                        {userOpen && (
                            <>
                                <div className="fixed inset-0 z-40" onClick={() => setUserOpen(false)} />
                                <div role="menu" className="absolute right-0 top-full z-50 mt-2 w-64 overflow-hidden rounded-xl border border-border bg-white shadow-elevated">
                                    <div className="border-b border-border px-4 py-3">
                                        <p className="truncate text-xs font-semibold text-slate-900">{name}</p>
                                        {account?.email && <p className="truncate text-xs text-slate-500">{account.email}</p>}
                                        <p className="mt-1 text-xs text-slate-500">{role}{account?.company ? ` · ${account.company}` : ""}</p>
                                    </div>
                                    <div className="p-1.5">
                                        <a href="/settings" role="menuitem" className="block rounded-md px-2.5 py-1.5 text-xs text-slate-700 transition-colors hover:bg-slate-50">Settings</a>
                                        <button role="menuitem" onClick={signOut} className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-red-600 transition-colors hover:bg-red-50">
                                            <LogOut className="h-3.5 w-3.5" /> Sign out
                                        </button>
                                    </div>
                                </div>
                            </>
                        )}
                    </div>
                </div>
            </header>
            <CommandPalette open={paletteOpen} onClose={closePalette} />
        </>
    );
}
