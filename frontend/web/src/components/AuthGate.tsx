"use client";

import { useEffect, useState } from "react";
import { getPlatformMode } from "@/lib/platform-mode";
import { usePathname, useRouter } from "next/navigation";
import { getSessionAccount, getSessionToken, SESSION_EVENT, type SessionAccount } from "@/lib/session";

// ─── Auth Gate ───────────────────────────────────────────────────────────────
// Requires a signed-in session. Public routes (setup, access) bypass this.

const PUBLIC_ROUTES = ["/setup", "/access"];

export function AuthGate({ children }: { children: React.ReactNode }) {
    const pathname = usePathname();
    const router = useRouter();
    const [ready, setReady] = useState(false);

    useEffect(() => {
        if (PUBLIC_ROUTES.some(r => pathname.startsWith(r))) {
            setReady(true);
            return;
        }
        if (getPlatformMode() !== "demo" && !getSessionToken()) {
            router.replace("/setup");
            return;
        }
        setReady(true);
    }, [pathname, router]);

    if (!ready) return null;
    return <>{children}</>;
}

// ─── Helpers: current user info ─────────────────────────────────────────────

export function getCurrentUser(): (SessionAccount & { isAdmin: boolean }) | null {
    const a = getSessionAccount();
    return a ? { ...a, isAdmin: a.is_admin } : null;
}

export function isAdmin(): boolean {
    return getSessionAccount()?.is_admin === true;
}

/** React hook that re-renders when the session changes. */
export function useSessionAccount(): SessionAccount | null {
    const [account, setAccount] = useState<SessionAccount | null>(null);
    useEffect(() => {
        const sync = () => setAccount(getSessionAccount());
        sync();
        window.addEventListener(SESSION_EVENT, sync);
        window.addEventListener("storage", sync);
        return () => {
            window.removeEventListener(SESSION_EVENT, sync);
            window.removeEventListener("storage", sync);
        };
    }, []);
    return account;
}
