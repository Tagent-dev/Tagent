/**
 * API Proxy Route
 * Frontend calls /api/proxy/... which proxies to the API Gateway internally.
 * Supports GET, POST, PUT, DELETE. Forwards the Authorization header so the
 * gateway can verify the signed-in session.
 */

import { NextRequest, NextResponse } from "next/server";

const API_GATEWAY = process.env.API_GATEWAY_URL || "http://tagent-api-gateway:8080";
const READ_TIMEOUT_MS = 2000;
// Password hashing (bcrypt) on login/setup needs more headroom than reads.
const WRITE_TIMEOUT_MS = 10000;
// LLM inference on CPU-only Ollama commonly takes 30-120s per answer.
const AI_TIMEOUT_MS = 5 * 60 * 1000;
// Model pulls can download tens of GB.
const MODEL_TIMEOUT_MS = 2 * 60 * 60 * 1000;
const AI_INFERENCE_PREFIXES = [
    "/api/proxy/ai/", "/api/proxy/briefing/", "/api/proxy/reports/generate", "/api/proxy/risks/analyze",
    "/api/proxy/predictive/explain", "/api/proxy/knowledge/recommend", "/api/proxy/knowledge/search",
    "/api/proxy/knowledge/ingest", "/api/proxy/knowledge/auto-ingest",
];

function buildUrl(request: NextRequest): string {
    const path = request.nextUrl.pathname.replace("/api/proxy/", "");
    const search = request.nextUrl.search || "";
    return `${API_GATEWAY}/api/v1/${path}${search}`;
}

async function forward(request: NextRequest, method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE") {
    const url = buildUrl(request);
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    const authz = request.headers.get("authorization");
    if (authz) headers["Authorization"] = authz;
    const fwd = request.headers.get("x-forwarded-for");
    if (fwd) headers["X-Forwarded-For"] = fwd;

    const body = method === "GET" ? undefined : (await request.text()) || undefined;

    try {
        const p = request.nextUrl.pathname;
        const modelRequest = p.includes("/api/proxy/models/");
        const timeout = modelRequest ? MODEL_TIMEOUT_MS
            : AI_INFERENCE_PREFIXES.some(prefix => p.startsWith(prefix)) ? AI_TIMEOUT_MS
                : method === "GET" ? READ_TIMEOUT_MS : WRITE_TIMEOUT_MS;
        const res = await fetch(url, {
            method,
            headers,
            body,
            cache: "no-store",
            signal: AbortSignal.timeout(timeout),
        });
        const text = await res.text();
        let data: unknown;
        try {
            data = text ? JSON.parse(text) : {};
        } catch {
            data = { error: "Invalid response from API Gateway" };
        }
        return NextResponse.json(data, { status: res.status, headers: { "Cache-Control": "no-store" } });
    } catch {
        return NextResponse.json({ error: "API Gateway unreachable" }, { status: 502 });
    }
}

export function GET(request: NextRequest) {
    return forward(request, "GET");
}

export function POST(request: NextRequest) {
    return forward(request, "POST");
}

export function PUT(request: NextRequest) {
    return forward(request, "PUT");
}

export function PATCH(request: NextRequest) {
    return forward(request, "PATCH");
}

export function DELETE(request: NextRequest) {
    return forward(request, "DELETE");
}
