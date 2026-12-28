import type { SessionAccount } from "./session";

export type PlatformMode = "demo" | "live";
export const MODE_KEY = "tagent_platform_mode";
export const MODE_EVENT = "tagent-mode-change";

export const DEMO_ACCOUNT: SessionAccount = {
    id: "demo-admin", name: "Demo SRE", email: "sre@example.test",
    company: "Acme Commerce · Demo", role: "Manager", is_admin: true,
    cluster_name: "demo-commerce-prod", permissions: ["view", "execute-remediation", "manage-integrations", "manage-autoscaling", "view-costs", "manage-alerts"],
};

export function getPlatformMode(): PlatformMode {
    if (typeof window === "undefined") return "live";
    try {
        const saved = localStorage.getItem(MODE_KEY);
        if (saved === "demo" || saved === "live") return saved;
        const host = window.location.hostname;
        return host === "localhost" || host === "127.0.0.1" ? "demo" : "live";
    }
    catch { return "live"; }
}

export function setPlatformMode(mode: PlatformMode) {
    localStorage.setItem(MODE_KEY, mode);
    window.dispatchEvent(new Event(MODE_EVENT));
}

/** Reload clears page state, pending work, and caches before changing environment. */
export function openPlatform(mode: PlatformMode, path = window.location.pathname) {
    setPlatformMode(mode);
    window.location.assign(path.startsWith("/setup") || path.startsWith("/access") ? "/" : path);
}
