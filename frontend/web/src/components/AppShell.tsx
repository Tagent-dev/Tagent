"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Nav } from "@/components/Nav";
import { TopBar } from "@/components/TopBar";
import { NavCountsProvider } from "@/components/shell/useNavCounts";
import { getMe } from "@/lib/api";
import { getPlatformMode, MODE_KEY } from "@/lib/platform-mode";
import { resetDemo } from "@/lib/demo/data";
import { getSessionAccount, getSessionToken, SESSION_EVENT, updateSessionAccount } from "@/lib/session";

// Routes that don't show the Nav/TopBar shell
const STANDALONE_ROUTES = ["/setup", "/access"];
// Routes only the admin may open
const ADMIN_ROUTES = ["/admin"];

export function AppShell({ children }: { children: React.ReactNode }) {
    const pathname = usePathname();
    const router = useRouter();
    const [checked, setChecked] = useState(false);
    const [mode, setMode] = useState<"demo" | "live">("live");
    const [mobileNavOpen, setMobileNavOpen] = useState(false);

    const isStandalone = STANDALONE_ROUTES.some(r => pathname.startsWith(r));

    useEffect(() => { setMobileNavOpen(false); }, [pathname]);

    useEffect(() => {
        const onModeChange = (event: StorageEvent) => {
            if (event.key === MODE_KEY || event.key === null) window.location.reload();
        };
        window.addEventListener("storage", onModeChange);
        return () => window.removeEventListener("storage", onModeChange);
    }, []);

    useEffect(() => {
        const currentMode = getPlatformMode();
        setMode(currentMode);
        if (currentMode === "demo") {
            setChecked(true);
            return;
        }
        if (isStandalone) {
            setChecked(true);
            return;
        }

        // No session (or expired): go to sign in / create account.
        if (!getSessionToken()) {
            router.replace("/setup");
            return;
        }

        if (ADMIN_ROUTES.some(r => pathname.startsWith(r)) && !getSessionAccount()?.is_admin) {
            router.replace("/");
            return;
        }

        setChecked(true);

        // Refresh the profile from the server. A 401 clears the session
        // (handled in api.ts), which triggers the redirect below.
        getMe().then(updateSessionAccount).catch(() => { });
    }, [pathname, router, isStandalone]);

    // Sign-out or a revoked session in this or another tab.
    useEffect(() => {
        if (isStandalone || getPlatformMode() === "demo") return;
        const onChange = () => {
            if (getPlatformMode() !== "demo" && !getSessionToken()) router.replace("/setup");
        };
        window.addEventListener(SESSION_EVENT, onChange);
        window.addEventListener("storage", onChange);
        return () => {
            window.removeEventListener(SESSION_EVENT, onChange);
            window.removeEventListener("storage", onChange);
        };
    }, [isStandalone, router]);

    if (isStandalone) {
        return <>{children}</>;
    }

    if (!checked) return null;

    return (
        <NavCountsProvider>
            <div className="app-workspace relative flex h-dvh overflow-hidden bg-background text-foreground">
                <a href="#main-content" className="sr-only z-[70] rounded-lg bg-white p-3 text-sm font-medium focus:not-sr-only focus:absolute focus:left-3 focus:top-3">Skip to content</a>
                <Nav mobileOpen={mobileNavOpen} onMobileClose={() => setMobileNavOpen(false)} />
                <div className="relative z-[1] flex min-w-0 flex-1 flex-col overflow-hidden">
                    <TopBar onOpenNavigation={() => setMobileNavOpen(true)} />
                    {mode === "demo" && <div className="flex min-h-9 shrink-0 items-center justify-between gap-3 border-b border-indigo-200 bg-indigo-50/70 px-4 text-xs text-indigo-900 sm:px-5">
                        <p className="truncate"><span className="font-semibold">Demo environment</span><span className="hidden sm:inline"> · Simulated data and actions · No live infrastructure connected</span></p>
                        <button type="button" onClick={() => { if (window.confirm("Reset the simulated demo workspace?")) { resetDemo(); window.location.reload(); } }} className="shrink-0 rounded-md px-2 py-1 font-medium text-indigo-700 hover:bg-indigo-100">Reset demo</button>
                    </div>}
                    <main id="main-content" tabIndex={-1} className="flex min-h-0 flex-1 flex-col overflow-hidden">
                        {children}
                    </main>
                </div>
            </div>
        </NavCountsProvider>
    );
}
