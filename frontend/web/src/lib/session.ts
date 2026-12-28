/**
 * Browser session for Tagent.
 * Login details live in MongoDB on the server. The browser only keeps the
 * signed session token and a non-sensitive copy of the profile for display.
 */

import { DEMO_ACCOUNT, getPlatformMode, setPlatformMode } from "./platform-mode";

export interface SessionAccount {
    id: string;
    name: string;
    email: string;
    phone?: string;
    company?: string;
    role: string;
    cluster_name?: string;
    is_admin: boolean;
    permissions?: string[];
}

interface StoredSession {
    token: string;
    expiresAt: number;
    account: SessionAccount;
}

const KEY = "tagent_session";
// Old localStorage keys from before server-side login. Cleared on sign-in/out.
const LEGACY_KEYS = ["tagent_admin", "tagent_users", "tagent_current_user", "tagent_setup_complete"];

export const SESSION_EVENT = "tagent-session-change";

function read(): StoredSession | null {
    if (typeof window === "undefined") return null;
    try {
        const raw = localStorage.getItem(KEY);
        if (!raw) return null;
        const s = JSON.parse(raw) as StoredSession;
        if (!s.token || !s.account || Date.now() >= s.expiresAt) {
            localStorage.removeItem(KEY);
            return null;
        }
        return s;
    } catch {
        localStorage.removeItem(KEY);
        return null;
    }
}

export function getSession(): StoredSession | null {
    return read();
}

export function getSessionToken(): string | null {
    return read()?.token ?? null;
}

export function getSessionAccount(): SessionAccount | null {
    return getPlatformMode() === "demo" ? { ...DEMO_ACCOUNT } : read()?.account ?? null;
}

export function saveSession(token: string, expiresInSeconds: number, account: SessionAccount) {
    if (getPlatformMode() === "demo") { window.dispatchEvent(new Event(SESSION_EVENT)); return; }
    LEGACY_KEYS.forEach(k => localStorage.removeItem(k));
    const s: StoredSession = { token, expiresAt: Date.now() + expiresInSeconds * 1000, account };
    localStorage.setItem(KEY, JSON.stringify(s));
    window.dispatchEvent(new Event(SESSION_EVENT));
}

export function updateSessionAccount(account: SessionAccount) {
    if (getPlatformMode() === "demo") return;
    const s = read();
    if (!s) return;
    localStorage.setItem(KEY, JSON.stringify({ ...s, account }));
    window.dispatchEvent(new Event(SESSION_EVENT));
}

export function clearSession() {
    localStorage.removeItem(KEY);
    LEGACY_KEYS.forEach(k => localStorage.removeItem(k));
    window.dispatchEvent(new Event(SESSION_EVENT));
}

/** Calls the gateway logout (for the audit log), then clears the browser session. */
export async function signOut() {
    if (getPlatformMode() === "demo") {
        setPlatformMode("live");
        window.location.assign("/setup");
        return;
    }
    const token = getSessionToken();
    if (token) {
        try {
            await fetch("/api/proxy/auth/logout", { method: "POST", headers: { Authorization: `Bearer ${token}` } });
        } catch { /* offline: still sign out locally */ }
    }
    clearSession();
}
