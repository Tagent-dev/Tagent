import type { AzureConnection, GcpConnection } from "../api";
import { type DemoState, directProviders, modelCatalog, installedModel, iso } from "./data";
import { type DemoRequest, text, list, requireItem, DemoApiError } from "./infrastructure";

function providers(state: DemoState) {
    return { active: { ...state.activeModel, source: ["ollama", "vllm"].includes(state.activeModel.chat_provider) ? "local" : ["bedrock", "azure-foundry", "vertex"].includes(state.activeModel.chat_provider) ? "cloud_platform" : "direct_api" },
        local: [{ id: "ollama", name: "Ollama", available: true, active: state.activeModel.chat_provider === "ollama" }, { id: "vllm", name: "vLLM", available: true, active: state.activeModel.chat_provider === "vllm" }],
        direct: directProviders.map(([id, name, model]) => ({ id, name, default_model: model, models: [model], console: "", has_key: state.keys.includes(id), active: state.activeModel.chat_provider === id })),
        platforms: [
            { id: "bedrock", name: "Amazon Bedrock", cloud: "aws", available: true, default_model: "amazon.nova-lite-v1:0", models: ["amazon.nova-lite-v1:0"], accounts: state.aws.map(item => item.name), active: state.activeModel.chat_provider === "bedrock" },
            { id: "azure-foundry", name: "Azure OpenAI", cloud: "azure", available: true, default_model: "demo-gpt", models: ["demo-gpt"], accounts: state.azure.map(item => item.name), active: state.activeModel.chat_provider === "azure-foundry" },
            { id: "vertex", name: "Google Vertex AI", cloud: "gcp", available: true, default_model: "gemini-2.5-flash", models: ["gemini-2.5-flash"], accounts: state.gcp.map(item => item.name), active: state.activeModel.chat_provider === "vertex" },
        ], storage: { available: true, namespace: "demo", error: null } };
}
export function connections(request: DemoRequest): unknown {
    const { state, route, parts, body, method, now } = request;
    const isWrite = method !== "GET";
    if (route === "cloud/host") return { provider: "aws", provider_name: "Amazon Web Services", service: "EKS", account_id: "123456789012", account_label: "Sample AWS account", account_name: "Demo Commerce", region: "us-east-1", zones: ["us-east-1a", "us-east-1b", "us-east-1c"], cluster: "demo-commerce-prod", nodes: 3, detected_from: "demo scenario", identity: { verified: true, source: "pod_identity", principal: "arn:aws:iam::123456789012:role/demo-tagent" }, checked_at: iso(0, now) };
    if (route === "cloud/aws/bootstrap") return { external_id: "demo-external-id", principal_arn: "arn:aws:iam::123456789012:role/demo-tagent", connector_template: "Demo connector rehearsal", launch_url: "", same_account: true };
    if (route === "cloud/aws/accounts" || route === "cloud/aws/accounts/self") {
        if (isWrite) {
            state.aws.push({ name: text(body, "name", "sample-account"), account_id: "123456789012", role_arn: text(body, "role_arn", "arn:aws:iam::123456789012:role/demo"), region: text(body, "region", "us-east-1"), created_at: iso(0, now) });
            return { status: "connected", name: body.name, account_id: "123456789012" };
        }
        return list("accounts", state.aws);
    }
    if (parts[0] === "cloud" && parts[3]) {
        if (parts[4] === "stacks") return method === "GET" ? list("stacks", [{ name: "demo-bedrock-access", status: "CREATE_COMPLETE", outputs: { RoleArn: "arn:aws:iam::123456789012:role/demo" } }]) : { status: "CREATE_COMPLETE", name: "demo-bedrock-access" };
        if (method === "DELETE") { state.aws = state.aws.filter(item => item.name !== parts[3]); return { status: "disconnected" }; }
    }
    if (route === "gpus") return { nodes: [{ name: "demo-gpu-worker", resource: "nvidia.com/gpu", capacity: 1, allocatable: 1, model: "NVIDIA A10G (sample)", ready: true }], gpu_nodes: 1, total_gpus: 1 };
    if (route === "models/catalog") return { local_models: modelCatalog, cloud_providers: [] };
    if (route === "models/installed") return list("models", state.installed);
    if (route === "models/active") return { ...state.activeModel, persistence: { configured: true, backend: "demo-browser" } };
    if (route === "models/providers") return providers(state);
    if (route === "models/runtime") return { available: true, provider: state.activeModel.chat_provider, loaded_models: [{ id: state.activeModel.chat_model, size: 2000000000, expires_at: new Date(now + 300000).toISOString() }], pull_state: "process_local" };
    if (route === "models/pull") {
        const id = text(body, "model_id");
        if (!state.installed.some(item => item.id === id)) state.installed.push(installedModel(id, now));
        return { status: "ready", model_id: id, message: "Sample model installation completed." };
    }
    if (route.startsWith("models/pull/status/")) return { model_id: parts.slice(3).join("/"), status: "ready", progress: 100, error: null };
    if (route === "models/switch") {
        if (body.model_type === "embedding") state.activeModel.embedding_model = text(body, "model_id");
        else { state.activeModel.chat_provider = text(body, "provider_id", "ollama"); state.activeModel.chat_model = text(body, "model_id"); state.activeModel.cloud_account = text(body, "account"); }
        state.activeModel.version++;
        return { status: "switched", model_id: body.model_id, provider_id: state.activeModel.chat_provider, source: providers(state).active.source };
    }
    if (route === "models/test") return { status: "passed", provider_id: body.provider_id || state.activeModel.chat_provider, model_id: body.model_id || state.activeModel.chat_model, model_type: body.model_type, latency_ms: 185, dimensions: 768, response_received: true };
    if (route === "models/delete") {
        const id = text(body, "model_id");
        if (id === state.activeModel.chat_model || id === state.activeModel.embedding_model) throw new DemoApiError("Switch the active sample model before deleting it.", 409);
        state.installed = state.installed.filter(item => item.id !== id);
        return { status: "deleted", model_id: id };
    }
    if (route === "models/cloud/keys") return { providers: providers(state).direct.map(item => ({ ...item, inference_supported: true })), storage: { available: true, namespace: "demo", error: null } };
    // Only store provider IDs. Credentials entered during a demo are discarded.
    if (route === "models/cloud/key") { state.keys = Array.from(new Set([...state.keys, text(body, "provider_id")])); return { status: "saved", message: "Demo provider connected. Only sample connection status is retained." }; }
    if (route.startsWith("models/cloud/key/") && method === "DELETE") { state.keys = state.keys.filter(id => id !== parts[3]); return { status: "deleted" }; }
    if (parts[0] === "models" && parts[1] === "providers" && parts[2]) {
        const model = directProviders.find(item => item[0] === parts[2])?.[2] || (parts[2] === "bedrock" ? "amazon.nova-lite-v1:0" : parts[2] === "vertex" ? "gemini-2.5-flash" : parts[2] === "azure-foundry" ? "demo-gpt" : "llama3.2:3b");
        return { provider_id: parts[2], models: parts[3] === "catalog" ? [{ id: model, name: model, version: "demo", publisher: parts[2], lifecycle: "active", state: "available", invoke_id: model, installable: true, notes: "Sample catalog entry" }] : parts[2] === "ollama" ? state.installed.filter(item => item.model_type === "chat").map(item => item.id) : [model], source: "demo" };
    }
    if (route === "models/azure/connections") {
        if (isWrite) { state.azure.push(body as unknown as AzureConnection); return { status: "connected", latency_ms: 200 }; }
        return { connections: state.azure };
    }
    if (route === "models/gcp/connections") {
        if (isWrite) { state.gcp.push({ ...body, models: [text(body, "model", "gemini-2.5-flash")] } as unknown as GcpConnection); return { status: "connected", latency_ms: 200 }; }
        return { connections: state.gcp };
    }
    if (parts[0] === "models" && parts[2] === "connections" && parts[3]) {
        if (parts[4] === "deployments") {
            const connection = requireItem(state.azure.find(item => item.name === parts[3]), "Azure connection");
            connection.deployment = method === "DELETE" ? "" : text(body, "model");
            return { status: "updated", deployment: connection.deployment, note: "Demo deployment updated." };
        }
        if (parts[4] === "models") {
            const connection = requireItem(state.gcp.find(item => item.name === parts[3]), "GCP connection");
            connection.models = method === "DELETE" ? connection.models.filter(model => model !== parts.slice(5).join("/")) : Array.from(new Set([...connection.models, text(body, "model")]));
            return { status: "updated" };
        }
        if (method === "DELETE") { state.azure = state.azure.filter(item => item.name !== parts[3]); state.gcp = state.gcp.filter(item => item.name !== parts[3]); return { status: "disconnected", azure_resources: "Demo connection removed." }; }
    }
    return undefined;
}
