import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { request, ApiError, type ClusterState, type IncidentListResponse, type GeneratedReport, type ActiveModelResponse } from "../api";
import { DEMO_STATE_KEY, initialDemoState, saveDemoState } from "./data";
import { handleDemoRequest } from "./api";
import { MODE_KEY } from "../platform-mode";
import { getSessionAccount, signOut, updateSessionAccount } from "../session";

const now = new Date(2026, 11, 24, 12).getTime();
let storage: Map<string, string>;

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    storage = new Map([[MODE_KEY, "demo"], ["tagent_session", JSON.stringify({ token: "real-session", expiresAt: now + 3600000, account: { id: "real-user", name: "Real User", is_admin: false } })]]);
    vi.stubGlobal("localStorage", {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => storage.set(key, value),
        removeItem: (key: string) => storage.delete(key),
    });
    vi.stubGlobal("window", { dispatchEvent: vi.fn(), location: { assign: vi.fn() } });
    vi.stubGlobal("fetch", vi.fn());
    saveDemoState(initialDemoState(now));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("demo environment boundary", () => {
    it("routes demo reads and writes locally without sending live credentials", async () => {
        const result = await request<ClusterState>("/api/v1/resources");
        expect(result.summary.total_nodes).toBe(3);
        await request("/api/v1/models/cloud/key", { method: "POST", body: JSON.stringify({ provider_id: "openai", api_key: "must-not-be-stored" }) });
        expect(fetch).not.toHaveBeenCalled();
        expect(storage.get(DEMO_STATE_KEY)).not.toContain("must-not-be-stored");
        expect(storage.get("tagent_session")).toContain("real-session");
    });
    it("restores the live identity and forwards live requests through the normal gateway", async () => {
        expect(getSessionAccount()?.id).toBe("demo-admin");
        updateSessionAccount({ id: "demo", name: "Demo", email: "", role: "", is_admin: true });
        expect(storage.get("tagent_session")).toContain("real-user");
        storage.set(MODE_KEY, "live");
        vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ total_nodes: 9 }), { status: 200 }));
        expect(await request("/api/v1/clusters")).toEqual({ total_nodes: 9 });
        expect(fetch).toHaveBeenCalledWith("/api/proxy/clusters", expect.objectContaining({ headers: expect.objectContaining({ Authorization: "Bearer real-session" }) }));
        expect(getSessionAccount()?.id).toBe("real-user");
    });
    it("rejects an unknown demo operation without falling through to the backend", async () => {
        await expect(request("/api/v1/unsupported-demo-write", { method: "POST" })).rejects.toMatchObject({ status: 501 });
        expect(fetch).not.toHaveBeenCalled();
    });
    it("exits demo without logging out the live session", async () => {
        await signOut();
        expect(fetch).not.toHaveBeenCalled();
        expect(storage.get("tagent_session")).toContain("real-session");
        expect(storage.get(MODE_KEY)).toBe("live");
    });
});

describe("connected sample workflows", () => {
    it("keeps dry runs isolated, then propagates recovery to inventory, incidents, history, and reports", async () => {
        const action = { action: "restart-pod", target: "payment-api", namespace: "production", dry_run: true };
        const before = await request<ClusterState>("/api/v1/resources");
        await request("/api/v1/remediation/execute", { method: "POST", body: JSON.stringify(action) });
        expect((await request<IncidentListResponse>("/api/v1/incidents")).incidents.find(item => item.id === "DEMO-1042")?.status).toBe("active");
        await request("/api/v1/remediation/execute", { method: "POST", body: JSON.stringify({ ...action, dry_run: false }) });
        const after = await request<ClusterState>("/api/v1/resources");
        expect(after.summary.running_pods).toBe(before.summary.running_pods + 1);
        expect((await request<IncidentListResponse>("/api/v1/incidents")).incidents.find(item => item.id === "DEMO-1042")?.status).toBe("resolved");
        const report = await request<GeneratedReport>("/api/v1/reports/REPORT-DEMO-1042");
        expect(report.status).toBe("resolved");
        expect(report.content).toContain("Recovery verified");
    });
    it("persists model choices and rejects deleting the active model", async () => {
        await request("/api/v1/models/pull", { method: "POST", body: JSON.stringify({ model_id: "qwen2.5:7b" }) });
        await request("/api/v1/models/switch", { method: "POST", body: JSON.stringify({ model_id: "qwen2.5:7b", model_type: "chat", provider_id: "ollama" }) });
        expect((await request<ActiveModelResponse>("/api/v1/models/active")).chat_model).toBe("qwen2.5:7b");
        await expect(request("/api/v1/models/delete", { method: "DELETE", body: JSON.stringify({ model_id: "qwen2.5:7b" }) })).rejects.toBeInstanceOf(ApiError);
    });
    it("rebases seeded dates and resets the scenario when revisited a month later", () => {
        const original = handleDemoRequest("/api/v1/incidents") as IncidentListResponse;
        const future = new Date(2027, 0, 24, 12).getTime();
        const next = handleDemoRequest("/api/v1/incidents", undefined, future) as IncidentListResponse;
        expect(new Date(next.incidents[0].startedAt).getTime() - new Date(original.incidents[0].startedAt).getTime()).toBe(future - now);
        expect(new Date(next.incidents[0].startedAt).toDateString()).toBe(new Date(future).toDateString());
    });
    it("validates optimistic settings versions", async () => {
        const settings = { ...initialDemoState(now).workspace, name: "Changed sample workspace" };
        await request("/api/v1/settings/workspace", { method: "PATCH", body: JSON.stringify(settings) });
        await expect(request("/api/v1/settings/workspace", { method: "PATCH", body: JSON.stringify(settings) })).rejects.toMatchObject({ status: 409 });
    });
});
