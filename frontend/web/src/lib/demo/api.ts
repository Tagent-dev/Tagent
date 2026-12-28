import type { GeneratedReport } from "../api";
import { readDemoState, saveDemoState } from "./data";
import { infrastructure, DemoApiError, type DemoRequest } from "./infrastructure";
import { intelligence } from "./intelligence";
import { operations } from "./operations";
import { connections } from "./connections";

export { DemoApiError } from "./infrastructure";

/** All demo operations end in this browser-only simulation, including writes. */
export function handleDemoRequest(path: string, options?: RequestInit, now = Date.now()): unknown {
    const url = new URL(path, "https://demo.example.test");
    const route = url.pathname.replace(/^\/api\/(v1|proxy)\//, "");
    const method = options?.method?.toUpperCase() || "GET";
    const state = readDemoState(now);
    const body: Record<string, unknown> = typeof options?.body === "string" && options.body ? JSON.parse(options.body) : {};
    const request: DemoRequest = { state, route, method, body, now, url, parts: route.split("/").map(decodeURIComponent) };
    for (const handler of [infrastructure, operations, intelligence, connections]) {
        const response = handler(request);
        if (response !== undefined) {
            if (method !== "GET") saveDemoState(state);
            return structuredClone(response);
        }
    }
    throw new DemoApiError("This operation has no demo simulation: " + method + " " + route, 501);
}

export function demoReportUrl(id: string) {
    const report = handleDemoRequest("/api/v1/reports/" + encodeURIComponent(id)) as GeneratedReport;
    const escape = (value: string) => value.replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]!));
    const html = '<!doctype html><html><head><meta charset="utf-8"><title>Tagent demo report</title><style>body{font:16px/1.6 system-ui;max-width:800px;margin:48px auto;padding:24px}pre{font:inherit;white-space:pre-wrap}button{padding:10px 18px}@media print{button{display:none}}</style></head><body><p>Tagent · Demo scenario</p><h1>' + escape(report.title) + '</h1><pre>' + escape(report.content || "") + '</pre><button onclick="window.print()">Print / Save as PDF</button></body></html>';
    return URL.createObjectURL(new Blob([html], { type: "text/html" }));
}
