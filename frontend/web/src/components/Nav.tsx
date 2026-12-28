"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { ChevronDown, LogOut, PanelLeftClose, PanelLeftOpen, Settings, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { signOut } from "@/lib/session";
import { useSessionAccount } from "@/components/AuthGate";
import { NAV_SECTIONS, isActive, sectionFor, type NavSection } from "@/components/shell/navConfig";
import { useNavCounts, type NavCounts } from "@/components/shell/useNavCounts";

const PANEL_KEY = "tagent_nav_panel";

const sectionLabels: Record<string, string> = {
    fleet: "Fleet",
    kubernetes: "K8s",
    network: "Network",
    storage: "Storage",
    operations: "Incidents",
    observability: "Observe",
    intelligence: "AI",
    delivery: "Delivery",
    optimization: "Cost",
    platform: "Platform",
};

export function Nav({ mobileOpen, onMobileClose }: { mobileOpen: boolean; onMobileClose: () => void }) {
    const pathname = usePathname();
    const router = useRouter();
    const account = useSessionAccount();
    const counts = useNavCounts();
    const routeSection = sectionFor(pathname);
    const [sectionId, setSectionId] = useState(routeSection.id);
    const [panelOpen, setPanelOpen] = useState(true);
    const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

    useEffect(() => { setSectionId(routeSection.id); }, [routeSection.id]);
    useEffect(() => {
        const saved = localStorage.getItem(PANEL_KEY);
        if (saved !== null) setPanelOpen(saved === "open");
    }, []);
    useEffect(() => {
        if (!mobileOpen) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key === "Escape") onMobileClose();
        };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [mobileOpen, onMobileClose]);

    function togglePanel() {
        setPanelOpen(open => {
            localStorage.setItem(PANEL_KEY, open ? "closed" : "open");
            return !open;
        });
    }

    const section = NAV_SECTIONS.find(item => item.id === sectionId) ?? routeSection;

    function selectSection(item: NavSection) {
        setSectionId(item.id);
        if (!panelOpen && !mobileOpen) togglePanel();
    }

    async function handleSignOut() {
        await signOut();
        router.replace("/setup");
    }

    return (
        <>
            {mobileOpen && <button type="button" aria-label="Close navigation" onClick={onMobileClose} className="fixed inset-0 z-40 bg-slate-950/40 backdrop-blur-sm md:hidden" />}
            <aside aria-label="Main navigation" id="app-navigation" className={cn(
                "h-full shrink-0 border-r border-border bg-white md:relative md:z-20 md:flex",
                mobileOpen ? "fixed inset-y-0 left-0 z-50 flex max-w-[calc(100vw-24px)] shadow-elevated" : "hidden",
            )}>
                <div className="flex w-[72px] shrink-0 flex-col bg-[#101a2c] text-slate-300">
                    <Link href="/" aria-label="Tagent home" onClick={onMobileClose} className="flex h-16 shrink-0 items-center justify-center border-b border-white/10">
                        <Image src="/logo.png" alt="Tagent" width={44} height={44} priority className="h-11 w-11 rounded-md bg-white p-0.5 object-contain" />
                    </Link>
                    <nav aria-label="Sections" className="scrollbar flex min-h-0 flex-1 flex-col items-center gap-1 overflow-y-auto px-2 py-3">
                        {NAV_SECTIONS.map(item => {
                            const active = item.id === routeSection.id;
                            const selected = item.id === sectionId && (panelOpen || mobileOpen);
                            const badge = sectionAlert(item, counts);
                            return (
                                <button key={item.id} onClick={() => selectSection(item)} aria-label={item.label} aria-current={active ? "page" : undefined} aria-pressed={selected} title={item.label}
                                    className={cn("relative flex min-h-[49px] w-full shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-1 py-1.5 text-center transition-colors",
                                        active || selected ? "bg-[#2b4267] text-white" : "text-slate-400 hover:bg-white/10 hover:text-white")}>
                                    {(active || selected) && <span className="absolute -left-2 top-3 bottom-3 w-[3px] rounded-r-full bg-[#7dacf9]" />}
                                    <item.icon className="h-[19px] w-[19px]" strokeWidth={active ? 2 : 1.7} />
                                    <span className="text-xs font-medium leading-none">{sectionLabels[item.id] || item.label}</span>
                                    {badge > 0 && <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-xs font-semibold text-white ring-2 ring-[#14223a]">{badge > 9 ? "9+" : badge}</span>}
                                </button>
                            );
                        })}
                    </nav>
                    <div className="flex shrink-0 flex-col items-center gap-1 border-t border-white/10 p-2">
                        <button onClick={togglePanel} aria-label={panelOpen ? "Collapse sidebar" : "Expand sidebar"} title={panelOpen ? "Collapse sidebar" : "Expand sidebar"} className="hidden h-9 w-10 items-center justify-center rounded-md text-slate-400 hover:bg-white/10 hover:text-white md:flex">
                            {panelOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
                        </button>
                        <button onClick={handleSignOut} aria-label="Sign out" title="Sign out" className="flex h-9 w-10 items-center justify-center rounded-md text-slate-400 hover:bg-white/10 hover:text-white">
                            <LogOut className="h-4 w-4" />
                        </button>
                    </div>
                </div>

                {(panelOpen || mobileOpen) && (
                    <div className="flex w-[244px] max-w-[calc(100vw-96px)] flex-col bg-white">
                        <div className="flex h-16 shrink-0 items-center justify-between border-b border-border px-4">
                            <div className="min-w-0">
                                <Link href="/" onClick={onMobileClose} className="block truncate text-base font-semibold leading-tight tracking-[-0.045em] text-slate-950">Tagent<span className="text-indigo-600">.</span></Link>
                                <p className="mt-0.5 text-xs font-medium text-slate-500">SRE workspace</p>
                            </div>
                            <button onClick={onMobileClose} aria-label="Close navigation" className="rounded-md p-2 text-slate-500 hover:bg-slate-100 md:hidden"><X className="h-4 w-4" /></button>
                        </div>

                        <div className="flex items-center gap-2 border-b border-border px-4 py-3">
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-indigo-50 text-indigo-600"><section.icon className="h-4 w-4" strokeWidth={1.8} /></span>
                            <p className="truncate text-sm font-semibold text-slate-900">{section.label}</p>
                        </div>

                        <nav aria-label={section.label + " pages"} className="scrollbar min-h-0 flex-1 overflow-y-auto px-2.5 py-3">
                            {section.groups.map(group => {
                                const pages = group.pages.filter(page => !page.adminOnly || account?.is_admin);
                                if (pages.length === 0) return null;
                                const key = section.id + ":" + group.title;
                                const isCollapsed = collapsed[key];
                                return (
                                    <div key={key} className="mb-3">
                                        <button onClick={() => setCollapsed(current => ({ ...current, [key]: !current[key] }))} aria-expanded={!isCollapsed}
                                            className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-xs font-medium uppercase tracking-wide text-slate-500 hover:bg-slate-50 hover:text-slate-800">
                                            {group.title}
                                            <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", isCollapsed && "-rotate-90")} />
                                        </button>
                                        {!isCollapsed && <ul className="mt-1 space-y-0.5">
                                            {pages.map(page => {
                                                const active = isActive(pathname, page.href);
                                                const value = page.count ? counts[page.count] : undefined;
                                                return (
                                                    <li key={page.href}>
                                                        <Link href={page.href} onClick={onMobileClose} aria-current={active ? "page" : undefined}
                                                            className={cn("group relative flex min-h-9 items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs transition-colors",
                                                                active ? "bg-indigo-50 font-semibold text-indigo-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-950")}>
                                                            {active && <span className="absolute inset-y-2 left-0 w-0.5 rounded-r bg-indigo-600" />}
                                                            <page.icon className={cn("h-4 w-4 shrink-0", active ? "text-indigo-600" : "text-slate-400 group-hover:text-slate-600")} strokeWidth={1.8} />
                                                            <span className="min-w-0 flex-1 truncate">{page.label}</span>
                                                            {value !== undefined && <span className={cn("rounded px-1.5 py-0.5 font-mono text-xs tabular-nums", page.alert && value > 0 ? "bg-red-50 font-semibold text-red-700" : active ? "bg-indigo-100 text-indigo-700" : "bg-slate-100 text-slate-500")}>{value}</span>}
                                                        </Link>
                                                    </li>
                                                );
                                            })}
                                        </ul>}
                                    </div>
                                );
                            })}
                        </nav>
                        {account && <div className="flex items-center gap-3 border-t border-border p-2.5">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-sm font-semibold text-slate-700">{account.name.charAt(0).toUpperCase()}</span>
                            <div className="min-w-0 flex-1"><p className="truncate text-xs font-medium text-slate-800">{account.name}</p><p className="truncate text-xs text-slate-500">{account.role}</p></div><Link href="/settings" aria-label="Account settings" className="rounded p-1 text-slate-500 hover:bg-slate-100"><Settings className="h-3.5 w-3.5" /></Link>
                        </div>}
                    </div>
                )}
            </aside>
        </>
    );
}

function sectionAlert(section: NavSection, counts: NavCounts): number {
    let total = 0;
    for (const group of section.groups) for (const page of group.pages) if (page.alert && page.count) total += counts[page.count] ?? 0;
    return total;
}
