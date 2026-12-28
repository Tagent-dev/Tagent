/**
 * Tagent API Client
 * Uses Next.js API proxy — browser calls /api/proxy/... on same origin.
 * No CORS, no localhost issues, no port-forward for API Gateway needed.
 */

import { clearSession, getSessionToken, type SessionAccount } from "./session";
import { getPlatformMode } from "./platform-mode";

const API_PREFIX = "/api/proxy";

export class ApiError extends Error {
    status: number;
    constructor(message: string, status: number) {
        super(message);
        this.status = status;
    }
}

export async function request<T>(path: string, options?: RequestInit): Promise<T> {
    const mode = getPlatformMode();
    if (mode === "demo") {
        const { handleDemoRequest, DemoApiError } = await import("./demo/api");
        // Switching environments while loading must never execute an old action.
        if (getPlatformMode() !== mode) throw new ApiError("Environment changed. Try again.", 409);
        try { return handleDemoRequest(path, options) as T; }
        catch (error) {
            if (error instanceof DemoApiError) throw new ApiError(error.message, error.status);
            throw error;
        }
    }
    // Convert /api/v1/resources → /api/proxy/resources
    const proxyPath = path.replace("/api/v1/", "");
    const url = `${API_PREFIX}/${proxyPath}`;
    const token = getSessionToken();
    try {
        const res = await fetch(url, {
            ...options,
            headers: {
                "Content-Type": "application/json",
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
                ...(options?.headers || {}),
            },
            cache: "no-store",
        });
        if (getPlatformMode() !== mode) throw new ApiError("Environment changed. Try again.", 409);
        if (!res.ok) {
            let message = `API ${path}: ${res.statusText}`;
            try {
                const body = await res.json();
                if (body && typeof body.error === "string") message = body.error;
                else if (body && typeof body.detail === "string") message = body.detail;
                else if (body && typeof body.message === "string") message = body.message;
            } catch { /* non-JSON error body */ }
            // Expired or revoked session: drop it so AppShell sends the user to sign in.
            if (res.status === 401 && token) clearSession();
            throw new ApiError(message, res.status);
        }
        return res.json() as Promise<T>;
    } catch (err) {
        if (err instanceof ApiError) throw err;
        throw new ApiError(`Cannot reach API at ${url}`, 0);
    }
}

// ===== Cluster / Discovery =====

export interface ClusterSummary {
    total_nodes: number;
    ready_nodes: number;
    total_pods: number;
    running_pods: number;
    failed_pods: number;
    total_deployments: number;
    total_services: number;
}

export interface PodInfo {
    name: string;
    namespace: string;
    status: string;
    restarts: number;
    cpu_request: string;
    memory_request: string;
    cpu_used: string;
    memory_used: string;
    node: string;
    age: string;
    containers: number;
}

export interface NodeInfo {
    name: string;
    status: string;
    role: string;
    cpu_capacity: string;
    memory_capacity: string;
    pod_capacity: string;
    cpu_used: string;
    memory_used: string;
    pod_count: number;
    internal_ip: string;
    external_ip: string;
    age: string;
    // Inventory fields (newer discovery builds; optional so older builds still render).
    created_at?: string;
    zone?: string;
    region?: string;
    instance_type?: string;
    kubelet_version?: string;
    os_image?: string;
    architecture?: string;
    container_runtime?: string;
    unschedulable?: boolean;
    taint_count?: number;
    pressure?: string[];
    cpu_allocatable?: string;
    memory_allocatable?: string;
    cpu_requests?: string;
    memory_requests?: string;
}

export interface ClusterState {
    scanned_at: string;
    nodes: NodeInfo[];
    pods: PodInfo[];
    deployments: any[];
    services: any[];
    namespaces: string[];
    summary: ClusterSummary;
}

export interface DeploymentInfo {
    name: string;
    namespace: string;
    replicas: number;
    ready: number;
    available: number;
    age: string;
}

export interface ServiceInfo {
    name: string;
    namespace: string;
    type: string;
    cluster_ip: string;
    ports: string;
}

export type Severity = "low" | "medium" | "high" | "critical";
export type IncidentStatus = "active" | "investigating" | "resolved";

export interface Incident {
    id: string;
    title: string;
    severity: Severity;
    status: IncidentStatus;
    service: string;
    namespace: string;
    startedAt: string;
    rootCause?: string;
    confidence?: number;
    blastRadius?: string[];
    evidence?: string[];
}

export interface IncidentListResponse {
    incidents: Incident[];
    total: number;
}

export interface ControlPlaneTelemetry {
    api_server: { requests_per_sec: number; latency_ms: number; error_rate: number };
    etcd: { db_mib: number; write_latency_ms: number; leader: string };
    dns: { qps: number; latency_ms: number; error_rate: number };
    series: { timestamp: string; requests: number; api_latency_ms: number; etcd_mib: number; etcd_latency_ms: number; dns_qps: number; dns_latency_ms: number }[];
}

export interface MetricsSummary {
    control_plane?: ControlPlaneTelemetry;
    cluster_cpu_percent: number;
    cluster_memory_percent: number;
    pod_metrics: Array<{
        pod: string;
        namespace: string;
        cpu_cores: number;
        memory_bytes: number;
    }> | null;
    node_metrics: Array<{
        node: string;
        cpu_percent: number;
        memory_percent: number;
        disk_percent: number;
    }> | null;
    alerts: Array<{
        name: string;
        severity: string;
        message: string;
        since: string;
    }> | null;
}

export interface RemediationRequest {
    action: "restart-pod" | "scale-deployment" | "rollback-deployment" | "cordon-node" | "uncordon-node" | "drain-node";
    reason?: string;
    namespace: string;
    target: string;
    dry_run: boolean;
    incident_id?: string;
}

export type SafetyMode = "observer" | "approval-required" | "autonomous";
export type SafetyDecision = "allowed" | "approval-required" | "blocked" | "bounded";
export interface SafetyPolicy {
    mode: SafetyMode;
    kill_switch: boolean;
    confidence_threshold: number;
    max_actions_per_incident: number;
    protected_namespaces: string[];
    maintenance_window: { enabled: boolean; start: string; end: string; timezone: string };
    auto_rollback: boolean;
    action_rules: Record<string, SafetyDecision>;
    updated_at?: string;
    storage_available?: boolean;
}
export async function getSafetyPolicy(): Promise<SafetyPolicy> {
    return request<SafetyPolicy>("/api/v1/remediation/policy");
}
export async function updateSafetyPolicy(policy: SafetyPolicy): Promise<SafetyPolicy> {
    return request<SafetyPolicy>("/api/v1/remediation/policy", { method: "PUT", body: JSON.stringify(policy) });
}

export interface RemediationResult {
    action: string;
    target: string;
    status: string;
    message: string;
    timestamp: string;
    dry_run: boolean;
}

export interface RemediationHistoryResponse {
    history: RemediationResult[];
    total: number;
}

export interface ReportsResponse {
    reports: Array<{
        id?: string;
        title?: string;
        severity?: string;
        duration?: string;
        resolved_at?: string;
        content?: string;
    }>;
    total: number;
}

export interface AutoscalingSummary {
    hpas: Array<{
        name: string;
        namespace: string;
        current: number;
        desired: number;
        min: number;
        max: number;
        status: string;
        age: string;
    }>;
    vpas: any[];
    events: any[];
}

export interface CostSummary {
    monthly_spend: string;
    potential_savings: string;
    items: Array<{
        name: string;
        kind: string;
        namespace: string;
        estimate: string;
        basis: string;
    }>;
    recommendations: Array<{
        title: string;
        saving: string;
        detail: string;
    }>;
}

export interface ChaosExperiment {
    id: string;
    name: string;
    target: string;
    type: string;
    last_run: string;
    last_result: string;
    description: string;
}

export interface ChaosExperimentsResponse {
    experiments: ChaosExperiment[];
    total: number;
}

export interface ChaosRun {
    id: string;
    status: string;
    message: string;
    timestamp: string;
}

export interface NightGuardianConfig {
    enabled: boolean;
    auto_fix: boolean;
    confidence: number;
    interval_seconds: number;
    min_restarts: number;
    protected_namespace: string;
}

export interface NightGuardianReport {
    id: string;
    incident_id: string;
    title: string;
    namespace: string;
    target: string;
    detected_status: string;
    confidence: number;
    action: string;
    result: RemediationResult;
    recommendation: string;
    created_at: string;
    dry_run: boolean;
    evidence: string[];
}

export interface NightGuardianRun {
    started_at: string;
    finished_at: string;
    findings: number;
    fixed: number;
    reports: NightGuardianReport[];
}

export interface NightGuardianStatus {
    config: NightGuardianConfig;
    latest_run: NightGuardianRun;
    run_count: number;
    report_count: number;
    mode: string;
}

export interface NightGuardianReportsResponse {
    reports: NightGuardianReport[];
    total: number;
}

export async function getClusterState(): Promise<ClusterState> {
    return request<ClusterState>("/api/v1/resources");
}

export async function getClusterSummary(): Promise<ClusterSummary> {
    return request<ClusterSummary>("/api/v1/clusters");
}

export async function getPods(namespace?: string): Promise<PodInfo[]> {
    const path = namespace ? `/api/v1/pods?namespace=${namespace}` : "/api/v1/pods";
    return request<PodInfo[]>(path);
}

export async function getNodes(): Promise<NodeInfo[]> {
    return request<NodeInfo[]>("/api/v1/nodes");
}

export async function getDeployments(): Promise<DeploymentInfo[]> {
    return request<DeploymentInfo[]>("/api/v1/deployments");
}

export async function getServices(): Promise<ServiceInfo[]> {
    return request<ServiceInfo[]>("/api/v1/services");
}

// ===== Incidents =====

export async function getIncidents(): Promise<IncidentListResponse> {
    return request<IncidentListResponse>("/api/v1/incidents");
}

export async function getIncident(id: string): Promise<Incident> {
    return request<Incident>(`/api/v1/incidents/${encodeURIComponent(id)}`);
}

// ===== Metrics / Monitoring =====

export async function getMetricsSummary(): Promise<MetricsSummary> {
    return request<MetricsSummary>("/api/v1/metrics/summary");
}

// ===== Network Metrics =====

export interface NetworkMetrics {
    total_bandwidth: string;
    receive_bytes_per_sec: number;
    transmit_bytes_per_sec: number;
    receive_packets_per_sec: number;
    transmit_packets_per_sec: number;
    receive_errors_per_sec: number;
    transmit_errors_per_sec: number;
    receive_dropped_per_sec: number;
    transmit_dropped_per_sec: number;
    node_receive: Array<{ node: string; bytes_per_sec: number; formatted: string }> | null;
    node_transmit: Array<{ node: string; bytes_per_sec: number; formatted: string }> | null;
}

export async function getNetworkMetrics(): Promise<NetworkMetrics> {
    return request<NetworkMetrics>("/api/v1/metrics/network");
}

// ===== Traffic Telemetry (Service Mesh) =====

export interface TrafficMetrics {
    requests_per_sec: number;
    errors_per_sec: number;
    error_rate_percent: number;
    p50_latency_ms: number;
    p95_latency_ms: number;
    p99_latency_ms: number;
    success_rate: number;
    throughput_bytes: number;
    throughput: string;
    service_traffic: Array<{ node: string; bytes_per_sec: number; formatted: string }> | null;
}

export async function getTrafficMetrics(): Promise<TrafficMetrics> {
    return request<TrafficMetrics>("/api/v1/metrics/traffic");
}

// ===== Log Search (Loki) =====

export interface LogSearchResult {
    entries: Array<{ timestamp: string; line: string; labels: Record<string, string> }>;
    total: number;
    query: string;
    source: string;
}

export async function searchLogs(query: string, namespace?: string, start?: string, end?: string, limit?: number): Promise<LogSearchResult> {
    return request<LogSearchResult>("/api/v1/logs/search", {
        method: "POST",
        body: JSON.stringify({ query, namespace, start, end, limit: limit || 100 }),
    });
}

// ===== Distributed Tracing (Jaeger) =====

export interface TraceSpan {
    traceID: string;
    spanID: string;
    operationName: string;
    serviceName: string;
    duration: number;
    startTime: number;
    tags: Record<string, string>;
}

export interface TraceInfo {
    traceID: string;
    spans: TraceSpan[];
    services: string[];
    duration: number;
    startTime: number;
    spanCount: number;
}

export interface TraceSearchResult {
    traces: TraceInfo[];
    total: number;
    source: string;
}

export async function getTraces(service?: string, operation?: string, minDuration?: string): Promise<TraceSearchResult> {
    const params = new URLSearchParams();
    if (service) params.set("service", service);
    if (operation) params.set("operation", operation);
    if (minDuration) params.set("minDuration", minDuration);
    const query = params.toString();
    return request<TraceSearchResult>(`/api/v1/traces${query ? "?" + query : ""}`);
}

export async function getTrace(traceID: string): Promise<TraceInfo> {
    return request<TraceInfo>(`/api/v1/traces/${encodeURIComponent(traceID)}`);
}

export async function getTraceServices(): Promise<{ services: string[]; source: string }> {
    return request<{ services: string[]; source: string }>("/api/v1/traces/services");
}

// ===== Remediation =====

export async function executeRemediation(payload: RemediationRequest): Promise<RemediationResult> {
    return request<RemediationResult>("/api/v1/remediation/execute", {
        method: "POST",
        body: JSON.stringify(payload),
    });
}

export async function getRemediationHistory(): Promise<RemediationHistoryResponse> {
    return request<RemediationHistoryResponse>("/api/v1/remediation/history");
}

// ===== Reports =====

export async function getReports(): Promise<ReportsResponse> {
    return request<ReportsResponse>("/api/v1/reports");
}

// ===== Autoscaling / Cost / Chaos =====

export async function getAutoscaling(): Promise<AutoscalingSummary> {
    return request<AutoscalingSummary>("/api/v1/autoscaling");
}

export async function getCostSummary(): Promise<CostSummary> {
    return request<CostSummary>("/api/v1/cost/summary");
}

export async function getChaosExperiments(): Promise<ChaosExperimentsResponse> {
    return request<ChaosExperimentsResponse>("/api/v1/chaos/experiments");
}

export async function runChaosExperiment(id: string): Promise<ChaosRun> {
    return request<ChaosRun>(`/api/v1/chaos/experiments/${encodeURIComponent(id)}/run`, {
        method: "POST",
        body: JSON.stringify({}),
    });
}

// ===== Night Guardian =====

export async function getNightGuardianStatus(): Promise<NightGuardianStatus> {
    return request<NightGuardianStatus>("/api/v1/night-guardian/status");
}

export async function updateNightGuardianConfig(config: NightGuardianConfig): Promise<NightGuardianConfig> {
    return request<NightGuardianConfig>("/api/v1/night-guardian/config", {
        method: "PUT",
        body: JSON.stringify(config),
    });
}

export async function runNightGuardianNow(): Promise<NightGuardianRun> {
    return request<NightGuardianRun>("/api/v1/night-guardian/run", {
        method: "POST",
        body: JSON.stringify({}),
    });
}

export async function getNightGuardianReports(): Promise<NightGuardianReportsResponse> {
    return request<NightGuardianReportsResponse>("/api/v1/night-guardian/reports");
}

// ===== AI Chat =====

export interface ChatResponse {
    response: string;
    model: string;
    context_source: string;
}

export interface ChatModelChoice { provider: string; model: string; account?: string }

export async function sendChat(message: string, choice?: ChatModelChoice | null): Promise<ChatResponse> {
    return request<ChatResponse>("/api/v1/ai/chat", {
        method: "POST",
        body: JSON.stringify(choice ? { message, provider: choice.provider, model: choice.model, account: choice.account ?? "" } : { message }),
    });
}

// ===== Health =====

export interface HealthResponse {
    status: string;
    service: string;
    version: string;
}

export async function getHealth(): Promise<HealthResponse> {
    return request<HealthResponse>("/api/v1/health");
}

// ===== Integrations =====

export type IntegrationStatus = "not_configured" | "configured" | "healthy" | "error";
export type IntegrationHealth = "unknown" | "healthy" | "unhealthy";

export interface IntegrationInfo {
    id: string;
    name: string;
    status: IntegrationStatus;
    setup_type: string;
    category?: "chat" | "email" | "paging" | "phone" | "webhook" | "ticketing";
    capabilities?: string[];
    health: IntegrationHealth;
    configured: boolean;
    last_test_at?: string;
    last_delivery_at?: string;
    last_delivery_status?: string;
    last_error?: string;
}

export interface IntegrationsListResponse {
    integrations: IntegrationInfo[];
    total: number;
    connected: number;
}

export interface IntegrationHealthResponse {
    total_integrations: number;
    healthy: number;
    unhealthy: number;
    overall_health: number;
}

export interface IntegrationTestResponse {
    id: string;
    status: string;
    message: string;
    health: string;
}

export async function getIntegrations(): Promise<IntegrationsListResponse> {
    return request<IntegrationsListResponse>("/api/v1/integrations");
}

export async function getIntegration(id: string): Promise<IntegrationInfo> {
    return request<IntegrationInfo>(`/api/v1/integrations/${encodeURIComponent(id)}`);
}

export async function getIntegrationsHealth(): Promise<IntegrationHealthResponse> {
    return request<IntegrationHealthResponse>("/api/v1/integrations/health");
}

export async function testIntegration(id: string): Promise<IntegrationTestResponse> {
    return request<IntegrationTestResponse>(`/api/v1/integrations/${encodeURIComponent(id)}/test`, {
        method: "POST",
        body: JSON.stringify({}),
    });
}

// ===== Integration Configuration (K8s Secrets) =====

export interface IntegrationFieldDef {
    key: string;
    label: string;
    placeholder: string;
    required: boolean;
    secret: boolean;
}

export interface IntegrationConfigDef {
    id: string;
    name: string;
    setup_type: string;
    fields: IntegrationFieldDef[];
}

export interface IntegrationFieldState {
    has_value: boolean;
    value?: string;
}

export interface IntegrationConfigResponse {
    integration: IntegrationConfigDef;
    fields: Record<string, IntegrationFieldState>;
    configured: boolean;
    storage_available: boolean;
}

export async function getIntegrationConfig(id: string): Promise<IntegrationConfigResponse> {
    return request<IntegrationConfigResponse>(`/api/v1/integrations/config/${encodeURIComponent(id)}`);
}

export async function saveIntegrationConfig(id: string, credentials: Record<string, string>): Promise<{ status: string; message: string }> {
    return request<{ status: string; message: string }>(`/api/v1/integrations/config/${encodeURIComponent(id)}`, {
        method: "POST",
        body: JSON.stringify(credentials),
    });
}

export async function deleteIntegrationConfig(id: string): Promise<{ status: string }> {
    return request<{ status: string }>(`/api/v1/integrations/config/${encodeURIComponent(id)}`, {
        method: "DELETE",
    });
}

// ===== Auth & User Management =====

export interface AdminInfo {
    id: string;
    name: string;
    email: string;
    phone: string;
    company: string;
    role: string;
    cluster_name: string;
}

export interface UserInfo {
    id: string;
    name: string;
    email: string;
    phone: string;
    role: string;
    permissions: string[];
    is_admin: boolean;
    activated: boolean;
    /** Self sign-up waiting for admin approval. */
    pending?: boolean;
    /** Free-text job title from sign-up. Not a permission. */
    job_title?: string;
    company?: string;
    created_at: string;
    last_login: string | null;
}

export interface UsersListResponse {
    users: UserInfo[];
    total: number;
}

export interface AuthSession {
    token: string;
    expires_in: number;
    account: SessionAccount;
}

export async function getAuthStatus(): Promise<{ setup_complete: boolean; store?: string }> {
    return request<{ setup_complete: boolean; store?: string }>("/api/v1/auth/status");
}

export async function getAdminInfo(): Promise<AdminInfo> {
    return request<AdminInfo>("/api/v1/auth/admin");
}

export async function getMe(): Promise<SessionAccount> {
    return request<SessionAccount>("/api/v1/auth/me");
}

export async function setupAdmin(data: { name: string; email: string; phone: string; company: string; role: string; cluster_name: string; password: string }): Promise<AuthSession> {
    return request<AuthSession>("/api/v1/auth/setup", {
        method: "POST",
        body: JSON.stringify(data),
    });
}

export async function login(email: string, password: string): Promise<AuthSession> {
    return request<AuthSession>("/api/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
    });
}

export async function activateAccount(token: string, password: string): Promise<AuthSession> {
    return request<AuthSession>("/api/v1/auth/activate", {
        method: "POST",
        body: JSON.stringify({ token, password }),
    });
}

/** Self sign-up. Creates a pending Viewer account; an admin must approve it. */
export async function signup(data: { name: string; email: string; company: string; job_title: string; password: string }): Promise<{ status: string; message: string }> {
    return request<{ status: string; message: string }>("/api/v1/auth/signup", {
        method: "POST",
        body: JSON.stringify(data),
    });
}

export async function approveUser(id: string, role: "Viewer" | "Operator" | "Manager"): Promise<{ status: string; user: UserInfo }> {
    return request<{ status: string; user: UserInfo }>(`/api/v1/users/${encodeURIComponent(id)}/approve`, {
        method: "POST",
        body: JSON.stringify({ role }),
    });
}

export async function getUsers(): Promise<UsersListResponse> {
    return request<UsersListResponse>("/api/v1/users");
}

export async function createUser(data: { name: string; email: string; phone: string; role: string; permissions: string[] }): Promise<{ status: string; user: UserInfo; token: string; access_link: string }> {
    return request<{ status: string; user: UserInfo; token: string; access_link: string }>("/api/v1/users", {
        method: "POST",
        body: JSON.stringify(data),
    });
}

export async function regenerateAccessLink(id: string): Promise<{ token: string; access_link: string }> {
    return request<{ token: string; access_link: string }>(`/api/v1/users/${encodeURIComponent(id)}/access-link`, {
        method: "POST",
    });
}

export async function deleteUser(id: string): Promise<{ status: string }> {
    return request<{ status: string }>(`/api/v1/users/${encodeURIComponent(id)}`, {
        method: "DELETE",
    });
}

export async function verifyUserToken(token: string): Promise<{ valid: boolean; user: { id: string; name: string; email: string; role: string }; company: string }> {
    return request<{ valid: boolean; user: { id: string; name: string; email: string; role: string }; company: string }>(`/api/v1/auth/verify/${encodeURIComponent(token)}`);
}

// ===== Extended Kubernetes resources (discovery /workloads) =====

export type WorkloadKind =
    | "namespaces" | "replicasets" | "statefulsets" | "daemonsets" | "jobs" | "cronjobs"
    | "ingresses" | "networkpolicies" | "configmaps"
    // Extended (discovery extended.go)
    | "events" | "resourcequotas" | "limitranges" | "controlplane" | "clusterhealth"
    | "pdbs" | "containers" | "history"
    | "endpoints" | "endpointslices" | "loadbalancers"
    | "serviceaccounts" | "roles" | "rolebindings" | "clusterroles" | "clusterrolebindings" | "admissionwebhooks" | "podsecurity"
    | "persistentvolumes" | "persistentvolumeclaims" | "storageclasses" | "volumeattachments" | "csidrivers"
    | "problempods" | "nodepools";

export type GatewayKind = "gateways" | "httproutes" | "grpcroutes" | "tcproutes";

/** Any endpoint that returns { items: WorkloadItem[] } (optionally with installed/message). */
export interface ResourceListResponse {
    kind?: string;
    items: WorkloadItem[];
    total: number;
    installed?: boolean;
    message?: string;
}

export async function getResourceList(path: string): Promise<ResourceListResponse> {
    return request<ResourceListResponse>(path);
}

export async function getClusterVersion(): Promise<{ git_version: string; major: string; minor: string; platform: string; go_version: string; build_date: string }> {
    return request("/api/v1/cluster/version");
}

export interface WorkloadItem {
    kind: string;
    name: string;
    namespace: string;
    status: string;
    ready?: number;
    desired?: number;
    detail: string;
    age: string;
    created_at: string;
    labels?: Record<string, string>;
}

export async function getWorkloads(kind: WorkloadKind, namespace?: string): Promise<{ kind: string; items: WorkloadItem[]; total: number }> {
    const q = namespace ? `?namespace=${encodeURIComponent(namespace)}` : "";
    return request<{ kind: string; items: WorkloadItem[]; total: number }>(`/api/v1/workloads/${kind}${q}`);
}

export async function getWorkloadCounts(): Promise<Partial<Record<WorkloadKind, number>>> {
    return request<Partial<Record<WorkloadKind, number>>>("/api/v1/workloads/counts");
}

// ===== Investigation (AI engine: RCA + correlation) =====

export interface RcaRequest {
    incident_id: string;
    title?: string;
    service?: string;
    namespace?: string;
}

export interface RcaResponse {
    incident_id: string;
    root_cause: string;
    confidence: number; // 0..1
    evidence: string[];
    recommendations: string[];
    blast_radius?: string[] | null;
    severity?: string | null;
    model: string;
}

export interface CorrelationResponse {
    incident_id: string;
    severity: string;
    summary: string;
    correlated_events: Array<{ type: string; resource: string; detail: string }>;
    blast_radius: { affected_services?: string[]; affected_pods?: number; affected_namespaces?: string[]; user_impact?: string };
    timeline?: Array<{ time: string; event: string }> | null;
    model: string;
}

export async function runRootCauseAnalysis(payload: RcaRequest): Promise<RcaResponse> {
    return request<RcaResponse>("/api/v1/ai/rca", { method: "POST", body: JSON.stringify(payload) });
}

export async function runCorrelationAnalysis(payload: RcaRequest): Promise<CorrelationResponse> {
    return request<CorrelationResponse>("/api/v1/ai/analyze", { method: "POST", body: JSON.stringify(payload) });
}

// ===== Knowledge Base =====

export interface KnowledgeEntry {
    id: string;
    title: string;
    category: string;
    description: string;
    root_cause: string;
    fix_action: string;
    severity: string;
    service: string;
    namespace: string;
    occurrence_count: number;
    success_rate: number;
    last_seen_at: string;
    first_seen_at: string;
    tags: string[];
    metadata: Record<string, any>;
    similarity?: number;
}

export interface KnowledgeListResponse {
    entries: KnowledgeEntry[];
    total: number;
}

export interface KnowledgeSearchResponse {
    results: KnowledgeEntry[];
    query: string;
    model: string;
}

export interface KnowledgeStatsResponse {
    total_entries: number;
    categories: Record<string, number>;
    top_services: Array<{ service: string; entries: number; total_occurrences: number }>;
}

export interface KnowledgeRecommendation {
    action: string;
    target: string;
    confidence: number;
    reasoning: string;
    risk: string;
    similar_incidents?: number;
    knowledge_base_match?: string | null;
}

export interface KnowledgeRecommendResponse {
    recommendations: KnowledgeRecommendation[];
    query: string;
    model: string;
}

export async function getKnowledgeEntries(category?: string): Promise<KnowledgeListResponse> {
    const path = category
        ? `/api/v1/knowledge/entries?category=${encodeURIComponent(category)}`
        : "/api/v1/knowledge/entries";
    return request<KnowledgeListResponse>(path);
}

export async function getKnowledgeStats(): Promise<KnowledgeStatsResponse> {
    return request<KnowledgeStatsResponse>("/api/v1/knowledge/stats");
}

export async function searchKnowledge(query: string, limit?: number): Promise<KnowledgeSearchResponse> {
    return request<KnowledgeSearchResponse>("/api/v1/knowledge/search", {
        method: "POST",
        body: JSON.stringify({ query, limit: limit || 5, threshold: 0.4 }),
    });
}

export async function ingestKnowledge(entry: {
    title: string;
    category: string;
    description: string;
    root_cause: string;
    fix_action: string;
    severity: string;
    service: string;
    namespace: string;
    tags?: string[];
}): Promise<{ status: string; id: string }> {
    return request<{ status: string; id: string }>("/api/v1/knowledge/ingest", {
        method: "POST",
        body: JSON.stringify(entry),
    });
}

export async function autoIngestKnowledge(): Promise<{ status: string; ingested: number; errors: string[] }> {
    return request<{ status: string; ingested: number; errors: string[] }>("/api/v1/knowledge/auto-ingest", {
        method: "POST",
        body: JSON.stringify({}),
    });
}

export async function getKnowledgeRecommendations(query: string, service?: string, namespace?: string): Promise<KnowledgeRecommendResponse> {
    return request<KnowledgeRecommendResponse>("/api/v1/knowledge/recommend", {
        method: "POST",
        body: JSON.stringify({ query, service, namespace }),
    });
}

export async function submitKnowledgeFeedback(entryId: string, success: boolean): Promise<{ status: string }> {
    return request<{ status: string }>("/api/v1/knowledge/feedback", {
        method: "PUT",
        body: JSON.stringify({ entry_id: entryId, success }),
    });
}

// ===== Risk Scoring =====

export interface ServiceRisk {
    service: string;
    namespace: string;
    risk_score: number;
    risk_level: string;
    factors: Array<{ type: string; detail: string; weight: number }>;
    prediction: string;
    recommended_action: string;
}

export interface RiskScoresResponse {
    services: ServiceRisk[];
    total: number;
    calculated_at: string;
}

export interface RiskSummaryResponse {
    overall_score: number;
    overall_level: string;
    total_services_at_risk: number;
    critical_count: number;
    high_count: number;
    medium_count: number;
    low_count: number;
    prevented_incidents: number;
    ai_confidence: number;
    categories: Record<string, number>;
    top_risks: Array<{ service: string; namespace: string; score: number; level: string; top_factor: string }>;
    trend: string;
}

export interface RiskPrediction {
    service: string;
    namespace: string;
    predicted_issue: string;
    probability: number;
    time_horizon: string;
    evidence: string[];
    preventive_action: string;
}

export interface RiskPredictionsResponse {
    predictions: RiskPrediction[];
    total: number;
}

export interface RiskAnalysisResponse {
    service: string;
    analysis: {
        risk_score: number;
        risk_level: string;
        summary: string;
        factors: Array<{ category: string; detail: string; weight: number }>;
        prediction: string;
        time_to_failure?: string;
        recommended_actions: Array<{ action: string; priority: string; impact: string }>;
        dependencies_at_risk?: string[];
    };
    model: string;
}

export async function getRiskScores(): Promise<RiskScoresResponse> {
    return request<RiskScoresResponse>("/api/v1/risks/scores");
}

export async function getRiskSummary(): Promise<RiskSummaryResponse> {
    return request<RiskSummaryResponse>("/api/v1/risks/summary");
}

export async function getRiskPredictions(): Promise<RiskPredictionsResponse> {
    return request<RiskPredictionsResponse>("/api/v1/risks/predictions");
}

export async function analyzeServiceRisk(service: string, namespace?: string): Promise<RiskAnalysisResponse> {
    return request<RiskAnalysisResponse>("/api/v1/risks/analyze", {
        method: "POST",
        body: JSON.stringify({ service, namespace }),
    });
}

// ===== Escalation Chain =====

export interface EscalationConfig {
    enabled: boolean;
    primary_phone: string;
    primary_email: string;
    primary_slack_user: string;
    secondary_phone: string;
    secondary_email: string;
    phone_delay_min: number;
    auto_fix_delay_min: number;
    quiet_start: string;
    quiet_end: string;
    min_severity: string;
}

export interface EscalationStep {
    level: number;
    stage_id?: string;
    provider_id?: string;
    channel: string;
    status: string;
    target: string;
    sent_at: string;
    message: string;
    error_msg?: string;
}

export interface ActiveEscalation {
    id: string;
    incident_id: string;
    incident_title: string;
    severity: string;
    status: string;
    started_at: string;
    acknowledged_at?: string;
    acknowledged_by?: string;
    steps: EscalationStep[];
    current_level: number;
    planned_stage_count: number;
    workflow_resource_version?: string;
    plan: EscalationStageDefinition[];
}

export interface EscalationActiveResponse {
    escalations: ActiveEscalation[];
    total: number;
}

export interface EscalationHistoryResponse {
    escalations: ActiveEscalation[];
    total: number;
}

export async function getEscalationConfig(): Promise<EscalationConfig> {
    return request<EscalationConfig>("/api/v1/escalation/config");
}

export async function updateEscalationConfig(config: Partial<EscalationConfig>): Promise<{ status: string; config: EscalationConfig }> {
    return request<{ status: string; config: EscalationConfig }>("/api/v1/escalation/config", {
        method: "PUT",
        body: JSON.stringify(config),
    });
}

export async function triggerEscalation(incidentId: string, title: string, severity: string): Promise<{ status: string; escalation?: ActiveEscalation }> {
    return request<{ status: string; escalation?: ActiveEscalation }>("/api/v1/escalation/trigger", {
        method: "POST",
        body: JSON.stringify({ incident_id: incidentId, title, severity }),
    });
}

export async function acknowledgeEscalation(incidentId: string, by: string): Promise<{ status: string }> {
    return request<{ status: string }>("/api/v1/escalation/acknowledge", {
        method: "POST",
        body: JSON.stringify({ incident_id: incidentId, by }),
    });
}

export async function getActiveEscalations(): Promise<EscalationActiveResponse> {
    return request<EscalationActiveResponse>("/api/v1/escalation/active");
}

export async function getEscalationHistory(): Promise<EscalationHistoryResponse> {
    return request<EscalationHistoryResponse>("/api/v1/escalation/history");
}

// ===== Event Stream (Kafka) =====

export interface StreamEvent {
    type: string;
    source: string;
    title: string;
    detail: string;
    severity: string;
    timestamp: string;
}

export interface EventsResponse {
    events: StreamEvent[];
    total: number;
}

export async function getRecentEvents(): Promise<EventsResponse> {
    return request<EventsResponse>("/api/v1/events/recent");
}

// ===== Cache (Redis) =====

export interface CacheStats {
    connected: boolean;
    total_keys?: number;
    active_sessions?: number;
    memory_used?: string;
    memory_peak?: string;
}

export async function getCacheStats(): Promise<CacheStats> {
    return request<CacheStats>("/api/v1/cache/stats");
}

// ===== Multi-Cluster Fleet =====

export interface ClusterRegistration {
    id: string;
    name: string;
    environment: string;
    region: string;
    provider: string;
    kubernetes_service?: string;
    container_registry?: string;
    status: string;
    health_score: number;
    workloads: number;
    nodes: number;
    pods: number;
    cpu_percent: number;
    memory_percent: number;
    active_incidents: number;
    last_scan_at: string;
    created_at: string;
    discovery_url?: string;
    monitoring_url?: string;
}

export interface FleetClustersResponse {
    clusters: ClusterRegistration[];
    total: number;
}

export interface FleetSummaryResponse {
    total_clusters: number;
    healthy_clusters: number;
    warning_clusters: number;
    critical_clusters: number;
    fleet_health_score: number;
    total_workloads: number;
    total_nodes: number;
    total_pods: number;
    total_incidents: number;
    ai_confidence: number;
    autonomous_actions: number;
}

export async function getFleetClusters(): Promise<FleetClustersResponse> {
    return request<FleetClustersResponse>("/api/v1/fleet/clusters");
}

export async function getFleetSummary(): Promise<FleetSummaryResponse> {
    return request<FleetSummaryResponse>("/api/v1/fleet/summary");
}

export async function registerCluster(data: {
    name: string;
    environment: string;
    region: string;
    provider: string;
    discovery_url: string;
    monitoring_url: string;
}): Promise<{ status: string; id: string }> {
    return request<{ status: string; id: string }>("/api/v1/fleet/clusters", {
        method: "POST",
        body: JSON.stringify(data),
    });
}

export async function removeCluster(id: string): Promise<{ status: string }> {
    return request<{ status: string }>(`/api/v1/fleet/clusters/${encodeURIComponent(id)}`, {
        method: "DELETE",
    });
}

// ===== Predictive Detection =====

export interface PredictiveResult {
    resource: string;
    predicted_issue: string;
    probability: number;
    time_to_failure: string;
    evidence: string[];
    preventive_action: string;
    trend_direction: string;
    confidence: number;
}

export interface PredictiveModelStats {
    data_points: number;
    tracked_resources: number;
    active_predictions: number;
    collection_interval: string;
    history_window: string;
    algorithms: string[];
}

export interface PredictivePredictionsResponse {
    predictions: PredictiveResult[];
    total: number;
    model_stats: PredictiveModelStats;
}

export interface PredictiveExplainResponse {
    resource: string;
    explanation: string;
    root_cause_hypothesis: string;
    recommended_actions: string[];
    confidence: number;
    model: string;
}

export async function getPredictivePredictions(): Promise<PredictivePredictionsResponse> {
    return request<PredictivePredictionsResponse>("/api/v1/predictive/predictions");
}

export async function getPredictiveStats(): Promise<PredictiveModelStats> {
    return request<PredictiveModelStats>("/api/v1/predictive/stats");
}

export async function explainPrediction(resource: string, predictedIssue: string, evidence: string[]): Promise<PredictiveExplainResponse> {
    return request<PredictiveExplainResponse>("/api/v1/predictive/explain", {
        method: "POST",
        body: JSON.stringify({ resource, predicted_issue: predictedIssue, evidence }),
    });
}

export async function triggerPredictiveCollection(): Promise<{ status: string; data_points: number }> {
    return request<{ status: string; data_points: number }>("/api/v1/predictive/collect", {
        method: "POST",
        body: JSON.stringify({}),
    });
}

// ===== Plugin SDK =====

export interface PluginInfo {
    name: string;
    version: string;
    type: string;
    description: string;
    author: string;
    enabled: boolean;
    detection_count: number;
    last_run: number | null;
    error: string | null;
}

export interface PluginDetection {
    plugin: string;
    title: string;
    severity: string;
    service: string;
    namespace: string;
    evidence: string[];
    recommendation: string;
    detected_at: number;
}

export interface PluginsListResponse {
    plugins: PluginInfo[];
    total: number;
    detectors: number;
    analyzers: number;
    actions: number;
}

export interface PluginDetectionsResponse {
    detections: PluginDetection[];
    total: number;
}

export async function getPlugins(): Promise<PluginsListResponse> {
    return request<PluginsListResponse>("/api/v1/plugins");
}

export async function getPluginDetections(): Promise<PluginDetectionsResponse> {
    return request<PluginDetectionsResponse>("/api/v1/plugins/detections");
}

export async function runPluginDetectors(): Promise<{ status: string; detections: PluginDetection[]; total: number }> {
    return request<{ status: string; detections: PluginDetection[]; total: number }>("/api/v1/plugins/run-detectors", {
        method: "POST",
        body: JSON.stringify({}),
    });
}

export async function installPlugin(code: string, filename: string): Promise<{ status: string; plugins?: string[] }> {
    return request<{ status: string; plugins?: string[] }>("/api/v1/plugins/install", {
        method: "POST",
        body: JSON.stringify({ code, filename }),
    });
}

export async function enablePlugin(name: string): Promise<{ status: string }> {
    return request<{ status: string }>(`/api/v1/plugins/enable/${encodeURIComponent(name)}`, {
        method: "POST",
        body: JSON.stringify({}),
    });
}

export async function disablePlugin(name: string): Promise<{ status: string }> {
    return request<{ status: string }>(`/api/v1/plugins/disable/${encodeURIComponent(name)}`, {
        method: "POST",
        body: JSON.stringify({}),
    });
}

export async function unloadPlugin(name: string): Promise<{ status: string }> {
    return request<{ status: string }>(`/api/v1/plugins/${encodeURIComponent(name)}`, {
        method: "DELETE",
    });
}

// ===== Incident Reports (Auto-Generated) =====

export interface GeneratedReport {
    id: string;
    incident_id: string;
    title: string;
    severity: string;
    duration: string;
    generated_at: string;
    resolved_at: string;
    status: string;
    content?: string;
    sections?: {
        summary: string;
        root_cause: string;
        impact: string;
        actions_taken: number;
        recommendations: string[];
    };
}

export interface ReportsListResponse {
    reports: GeneratedReport[];
    total: number;
}

export async function getGeneratedReports(): Promise<ReportsListResponse> {
    return request<ReportsListResponse>("/api/v1/reports");
}

export async function getReportDetail(id: string): Promise<GeneratedReport> {
    return request<GeneratedReport>(`/api/v1/reports/${encodeURIComponent(id)}`);
}

export async function getReportPdfUrl(id: string): Promise<string> {
    if (getPlatformMode() === "demo") return (await import("./demo/api")).demoReportUrl(id);
    return `/api/proxy/reports/${encodeURIComponent(id)}/pdf`;
}

export async function generateReport(incidentId: string): Promise<{ status: string; report_id: string; title: string }> {
    return request<{ status: string; report_id: string; title: string }>("/api/v1/reports/generate", {
        method: "POST",
        body: JSON.stringify({ incident_id: incidentId }),
    });
}

export async function generateAllReports(): Promise<{ status: string; generated: Array<{ report_id: string; incident_id: string; title: string }>; total: number }> {
    return request<{ status: string; generated: Array<{ report_id: string; incident_id: string; title: string }>; total: number }>("/api/v1/reports/generate-all", {
        method: "POST",
        body: JSON.stringify({}),
    });
}

// ===== Morning Briefing =====

export interface BriefingIncident {
    id: string;
    title: string;
    severity: string;
    status: string;
    service: string;
    root_cause: string;
}

export interface BriefingRemediation {
    action: string;
    target: string;
    status: string;
    message: string;
    dry_run: boolean;
}

export interface BriefingResponse {
    id: string;
    generated_at: string;
    period: string;
    greeting: string;
    summary: string;
    sections: {
        incidents: BriefingIncident[];
        remediations: BriefingRemediation[];
        cluster_health: Record<string, string>;
        guardian: { enabled: boolean; mode: string; runs: number; reports: number; confidence: number };
        recommendations: string[];
    };
    stats: {
        total_incidents: number;
        critical_incidents: number;
        high_incidents: number;
        remediations_executed: number;
        successful_remediations: number;
        failed_remediations: number;
        guardian_active: boolean;
        guardian_runs: number;
    };
    model: string;
}

export interface BriefingHistoryResponse {
    briefings: BriefingResponse[];
    total: number;
}

export async function getLatestBriefing(): Promise<BriefingResponse> {
    return request<BriefingResponse>("/api/v1/briefing/latest");
}

export async function generateBriefing(): Promise<BriefingResponse> {
    return request<BriefingResponse>("/api/v1/briefing/generate", {
        method: "POST",
        body: JSON.stringify({}),
    });
}

export async function getBriefingHistory(): Promise<BriefingHistoryResponse> {
    return request<BriefingHistoryResponse>("/api/v1/briefing/history");
}

// ===== AI Model Management =====

export interface LocalModelInfo {
    id: string;
    name: string;
    size: string;
    category: "small" | "medium" | "large" | "embedding";
    description: string;
    provider: string;
    default?: boolean;
}

export interface CloudProviderInfo {
    id: string;
    name: string;
    models: string[];
    default_model: string;
}

export interface ModelCatalogResponse {
    local_models: LocalModelInfo[];
    cloud_providers: CloudProviderInfo[];
}

export interface InstalledModel {
    id: string;
    size: number;
    size_human: string;
    modified_at: string;
    family: string;
    parameter_size: string;
    quantization: string;
    model_type: "chat" | "embedding";
}

export interface InstalledModelsResponse {
    models: InstalledModel[];
    total: number;
}

export interface ActiveModelResponse {
    chat_provider: string;
    chat_model: string;
    embedding_model: string;
    version: number;
    persistence: { configured: boolean; backend: string; name?: string; path?: string | null };
}

export interface ModelRuntimeResponse {
    available: boolean;
    provider: string;
    loaded_models: Array<{ id: string; size: number; expires_at: string }>;
    pull_state: "process_local";
    error?: string;
}

export interface ModelTestResponse {
    status: "passed";
    provider_id: string;
    model_id: string;
    model_type: "chat" | "embedding";
    latency_ms: number;
    dimensions?: number;
    response_received?: boolean;
}

export interface PullStatusResponse {
    model_id: string;
    status: "pulling" | "ready" | "error" | "unknown";
    progress: number;
    error: string | null;
}

export interface CloudKeyStatus {
    id: string;
    name: string;
    has_key: boolean;
    active: boolean;
    inference_supported: boolean;
    models: string[];
    default_model: string;
}

export interface CloudKeysResponse {
    providers: CloudKeyStatus[];
    storage: { available: boolean; namespace: string; error: string | null };
}

export async function getModelCatalog(): Promise<ModelCatalogResponse> {
    return request<ModelCatalogResponse>("/api/v1/models/catalog");
}

export async function getInstalledModels(): Promise<InstalledModelsResponse> {
    return request<InstalledModelsResponse>("/api/v1/models/installed");
}

export async function getActiveModel(): Promise<ActiveModelResponse> {
    return request<ActiveModelResponse>("/api/v1/models/active");
}

export async function getModelRuntime(): Promise<ModelRuntimeResponse> {
    return request<ModelRuntimeResponse>("/api/v1/models/runtime");
}

export async function pullModel(modelId: string): Promise<{ status: string; model_id: string; message?: string }> {
    return request<{ status: string; model_id: string; message?: string }>("/api/v1/models/pull", {
        method: "POST",
        body: JSON.stringify({ model_id: modelId }),
    });
}

export async function getPullStatus(modelId: string): Promise<PullStatusResponse> {
    return request<PullStatusResponse>(`/api/v1/models/pull/status/${encodeURIComponent(modelId)}`);
}

export async function switchModel(modelId: string, modelType: "chat" | "embedding", providerId: string = "ollama"): Promise<{ status: string; model_id: string; provider_id: string }> {
    return request<{ status: string; model_id: string; provider_id: string }>("/api/v1/models/switch", {
        method: "POST",
        body: JSON.stringify({ model_id: modelId, model_type: modelType, provider_id: providerId }),
    });
}

export async function testModel(modelType: "chat" | "embedding", providerId?: string, modelId?: string): Promise<ModelTestResponse> {
    return request<ModelTestResponse>("/api/v1/models/test", {
        method: "POST",
        body: JSON.stringify({ model_type: modelType, provider_id: providerId, model_id: modelId }),
    });
}

export async function deleteModel(modelId: string): Promise<{ status: string; model_id: string }> {
    return request<{ status: string; model_id: string }>("/api/v1/models/delete", {
        method: "DELETE",
        body: JSON.stringify({ model_id: modelId }),
    });
}

export async function storeCloudKey(providerId: string, apiKey: string): Promise<{ status: string; message: string }> {
    return request<{ status: string; message: string }>("/api/v1/models/cloud/key", {
        method: "POST",
        body: JSON.stringify({ provider_id: providerId, api_key: apiKey }),
    });
}

export async function getCloudKeys(): Promise<CloudKeysResponse> {
    return request<CloudKeysResponse>("/api/v1/models/cloud/keys");
}

export async function deleteCloudKey(providerId: string): Promise<{ status: string }> {
    return request<{ status: string }>(`/api/v1/models/cloud/key/${encodeURIComponent(providerId)}`, {
        method: "DELETE",
    });
}
// ===== Cluster Info (auto-detected) =====

export interface ClusterInfo {
    cluster_name: string;
    environment: string;
    nodes: number;
    pods: number;
    provider: string;
    region: string;
}

export async function getClusterInfo(): Promise<ClusterInfo> {
    return request<ClusterInfo>("/api/v1/cluster-info");
}

// ===== Node Detail =====

export interface NodeCondition {
    type: string;
    status: string;
    reason: string;
    message: string;
    last_heartbeat?: string;
    last_transition?: string;
}

export interface NodePodDetail {
    name: string;
    namespace: string;
    status: string;
    cpu: string;
    memory: string;
    restarts: number;
    age: string;
    containers: number;
    owner?: string;
    pod_ip?: string;
    qos?: string;
}

export interface NodeTaint {
    key: string;
    value: string;
    effect: string;
}

export interface NodeEvent {
    type: string;
    reason: string;
    message: string;
    count: number;
    first: string;
    last: string;
    component: string;
}

export interface NodeDetail {
    name: string;
    status: string;
    role: string;
    kubernetes_version: string;
    container_runtime: string;
    os: string;
    os_type: string;
    architecture: string;
    kernel: string;
    internal_ip: string;
    external_ip: string;
    pod_cidr: string;
    provider_id: string;
    instance_type: string;
    availability_zone: string;
    region: string;
    created_at: string;
    age: string;
    cpu_capacity: string;
    memory_capacity: string;
    pod_capacity: string;
    ephemeral_storage: string;
    cpu_used: string;
    cpu_percent: number;
    memory_used: string;
    memory_percent: number;
    pod_count: number;
    pods: NodePodDetail[];
    conditions: NodeCondition[];
    labels: Record<string, string>;
    annotations: Record<string, string>;
    taints: NodeTaint[];
    images: string[];
    image_count: number;
    events: NodeEvent[];
    // Newer discovery builds; optional so older builds still render.
    allocatable?: { cpu: string; memory: string; pods: string; ephemeral_storage: string };
    allocated?: {
        cpu_requests: string; cpu_limits: string; memory_requests: string; memory_limits: string;
        cpu_requests_percent: number; cpu_limits_percent: number; memory_requests_percent: number; memory_limits_percent: number;
    };
    kubelet?: { version: string; kube_proxy: string; port: number; machine_id: string; system_uuid: string; boot_id: string };
    unschedulable?: boolean;
    addresses?: { type: string; address: string }[];
    pod_cidrs?: string[];
    yaml?: string;
}

export interface CloudSecurityGroup { id: string; name: string; }
export interface CloudVolume { id: string; device: string; size_gb: number; type: string; encrypted: boolean; state: string; iops: number; }
export interface CloudNetworkInterface { id: string; private_ip: string; public_ip: string; subnet_id: string; vpc_id: string; mac_address: string; status: string; }
export interface CloudStatusChecks { system: string; instance: string; }

export interface EC2InstanceDetail {
    instance_id: string; instance_type: string; ami_id: string; ami_name: string; ami_location: string; platform: string;
    launch_time: string; state: string; lifecycle: string; vpc_id: string; vpc_name: string; subnet_id: string;
    availability_zone: string; az_id: string; public_ip: string; private_ip: string; public_dns: string; private_dns: string;
    security_groups: CloudSecurityGroup[]; key_pair: string; iam_role: string; monitoring: string; ebs_optimized: boolean;
    root_device_name: string; root_device_type: string; root_volume_size: number; volumes: CloudVolume[];
    network_interfaces: CloudNetworkInterface[]; tags: Record<string, string>; status_checks: CloudStatusChecks;
    vcpus: number; architecture: string; hypervisor: string; virtualization_type: string; tenancy: string;
    reservation: string; owner: string; region: string; boot_mode: string; termination_protection: boolean;
    stop_protection: boolean; credit_specification: string; usage_operation: string;
}

export interface NodeCloudResponse {
    available: boolean;
    message?: string;
    instance_id?: string;
    instance?: EC2InstanceDetail;
}

export interface MetricsDataPoint { timestamp: string; value: number; }

export interface NodeMetricsHistory {
    node: string;
    range: string;
    cpu_utilization: MetricsDataPoint[];
    memory_utilization: MetricsDataPoint[];
    network_in_bytes: MetricsDataPoint[];
    network_out_bytes: MetricsDataPoint[];
    network_packets_in: MetricsDataPoint[];
    network_packets_out: MetricsDataPoint[];
    disk_read_iops: MetricsDataPoint[];
    disk_write_iops: MetricsDataPoint[];
    disk_usage_percent: MetricsDataPoint[];
    metadata_no_token: MetricsDataPoint[];
    cpu_credit_usage: MetricsDataPoint[];
    cpu_credit_balance: MetricsDataPoint[];
}

export async function getNodeDetail(name: string): Promise<NodeDetail> {
    return request<NodeDetail>(`/api/v1/nodes/${encodeURIComponent(name)}`);
}

export async function getNodeCloudInfo(name: string): Promise<NodeCloudResponse> {
    return request<NodeCloudResponse>(`/api/v1/nodes/${encodeURIComponent(name)}/cloud`);
}

export async function getNodeMetrics(name: string, range: string = "1h"): Promise<NodeMetricsHistory> {
    return request<NodeMetricsHistory>(`/api/v1/metrics/node/${encodeURIComponent(name)}?range=${range}`);
}

// ===== RBAC analyzer (discovery SubjectAccessReview) =====
export interface RbacCheckResult {
    label?: string;
    verb: string;
    group?: string;
    resource: string;
    subresource?: string;
    allowed: boolean;
    denied?: boolean;
    reason?: string;
    error?: string;
}

export async function rbacCanI(subject: { kind: string; name: string; namespace?: string }): Promise<{ results: RbacCheckResult[] }> {
    return request("/api/v1/rbac/can-i", { method: "POST", body: JSON.stringify({ subject }) });
}

// ===== Notification workspace (backend-generated snapshot) =====
export interface NotificationWorkflowStage {
    level: number;
    key: string;
    label: string;
    kind: "notify" | "manual_review";
    provider_id?: string;
    wait_seconds: number;
    delay_seconds: number;
    target_mode: string;
    target_kind: string;
    target_configured: boolean;
    provider_configured: boolean;
    enabled: boolean;
}

export interface NotificationActivity {
    id: string;
    operation: "test" | "delivery";
    provider_id: string;
    status: string;
    source: string;
    incident_id?: string;
    title?: string;
    external_id?: string;
    delivered_count?: number;
    error?: string;
    created_at: string;
}

export interface EscalationStageDefinition {
    id: string;
    label: string;
    kind: "notify" | "manual_review";
    provider_id?: string;
    wait_seconds: number;
    target_mode: "provider_default" | "primary_email" | "secondary_email" | "primary_phone" | "secondary_phone";
    enabled: boolean;
}

export interface EscalationWorkflowDocument {
    schema_version: number;
    resource_version?: string;
    policy: EscalationConfig;
    stages: EscalationStageDefinition[];
    storage_available: boolean;
    updated_at: string;
}

export interface NotificationOverview {
    as_of: string;
    paused: boolean;
    policy: EscalationConfig;
    workflow_document: EscalationWorkflowDocument;
    workflow: NotificationWorkflowStage[];
    summary: {
        providers_total: number;
        configured: number;
        healthy: number;
        untested: number;
        error: number;
        active_escalations: number;
        history_total: number;
        activity_24h: number;
        success_24h: number;
        failed_24h: number;
        warning_24h: number;
    };
    providers: IntegrationInfo[];
    active: ActiveEscalation[];
    history: ActiveEscalation[];
    activity: NotificationActivity[];
}

export async function getNotificationOverview(): Promise<NotificationOverview> {
    return request<NotificationOverview>("/api/v1/notification/overview");
}

export async function updateEscalationWorkflow(workflow: EscalationWorkflowDocument): Promise<EscalationWorkflowDocument> {
    return request<EscalationWorkflowDocument>("/api/v1/escalation/workflow", {
        method: "PUT",
        body: JSON.stringify(workflow),
    });
}

export async function setEscalationPaused(paused: boolean): Promise<{ status: string }> {
    return request<{ status: string }>(paused ? "/api/v1/escalation/pause" : "/api/v1/escalation/resume", {
        method: "POST",
        body: JSON.stringify({}),
    });
}

// ===== Workspace Settings (MongoDB, admin-only) =====
export interface WorkspaceSettings {
    workspace_id: string;
    name: string;
    company: string;
    custom_domain: string;
    primary_contact_email: string;
    timezone: string;
    locale: string;
    version: number;
    created_at: string;
    updated_at: string;
    updated_by: string;
}
export type WorkspaceSettingsPatch = Pick<WorkspaceSettings, "version" | "name" | "company" | "custom_domain" | "primary_contact_email" | "timezone" | "locale">;
export async function getWorkspaceSettings(): Promise<WorkspaceSettings> { return request<WorkspaceSettings>("/api/v1/settings/workspace"); }
export async function updateWorkspaceSettings(value: WorkspaceSettingsPatch): Promise<WorkspaceSettings> { return request<WorkspaceSettings>("/api/v1/settings/workspace", { method: "PATCH", body: JSON.stringify(value) }); }
export async function resetWorkspaceSettings(version: number): Promise<WorkspaceSettings> { return request<WorkspaceSettings>("/api/v1/settings/workspace/reset", { method: "POST", body: JSON.stringify({ version }) }); }

// ===== Cloud accounts (AWS via assumed IAM role) =====

export interface AwsBootstrap {
    external_id: string;
    principal_arn: string;
    connector_template: string;
    /** CloudFormation quick-create link; empty when no hosted template is configured. */
    launch_url: string;
    same_account: boolean;
}

export interface AwsAccount {
    name: string;
    account_id: string;
    role_arn: string;
    region: string;
    created_at: string;
}

export interface CloudStack {
    name: string;
    status: string;
    reason?: string;
    outputs?: Record<string, string>;
}

/** The cloud this cluster runs in, detected from node providerID and verified with the pod's identity. */
export interface CloudHost {
    provider: "aws" | "azure" | "gcp" | "kind" | "other";
    provider_name: string;
    service: string;
    account_id: string;
    account_label: string;
    account_name?: string;
    region: string;
    zones: string[];
    cluster?: string;
    resource_group?: string;
    nodes: number;
    detected_from: string;
    identity: { verified: boolean; source: "pod_identity" | "node_identity" | "none"; principal: string; error?: string; hint?: string };
    checked_at: string;
}

export async function getCloudHost(refresh = false): Promise<CloudHost> {
    return request<CloudHost>(`/api/v1/cloud/host${refresh ? "?refresh=1" : ""}`);
}

export async function awsBootstrap(region = "us-east-1"): Promise<AwsBootstrap> {
    return request<AwsBootstrap>(`/api/v1/cloud/aws/bootstrap?region=${encodeURIComponent(region)}`, { method: "POST", body: "{}" });
}

export async function getAwsAccounts(): Promise<{ accounts: AwsAccount[]; total: number }> {
    return request<{ accounts: AwsAccount[]; total: number }>("/api/v1/cloud/aws/accounts");
}

export async function connectAwsAccount(data: { name: string; role_arn: string; external_id: string; region: string }): Promise<{ status: string; name: string; account_id: string }> {
    return request("/api/v1/cloud/aws/accounts", { method: "POST", body: JSON.stringify(data) });
}

export async function disconnectAwsAccount(name: string): Promise<{ status: string }> {
    return request(`/api/v1/cloud/aws/accounts/${encodeURIComponent(name)}`, { method: "DELETE" });
}

export async function getAwsStacks(name: string): Promise<{ stacks: CloudStack[]; total: number }> {
    return request(`/api/v1/cloud/aws/accounts/${encodeURIComponent(name)}/stacks`);
}

export async function createAwsStack(name: string, kind: "bedrock-access"): Promise<CloudStack> {
    return request(`/api/v1/cloud/aws/accounts/${encodeURIComponent(name)}/stacks`, { method: "POST", body: JSON.stringify({ kind }) });
}

export async function deleteAwsStack(name: string, stack: string): Promise<{ status: string }> {
    return request(`/api/v1/cloud/aws/accounts/${encodeURIComponent(name)}/stacks/${encodeURIComponent(stack)}`, { method: "DELETE" });
}

// ===== AI provider choice (local / direct API / cloud platform) =====

export type AiSource = "local" | "direct_api" | "cloud_platform";

export interface DirectProviderStatus {
    id: string;
    name: string;
    default_model: string;
    models: string[];
    console: string;
    has_key: boolean;
    active: boolean;
}

export interface CloudPlatformStatus {
    id: string;
    name: string;
    cloud: string;
    available: boolean;
    default_model: string;
    models: string[];
    accounts: string[];
    active: boolean;
}

export interface LocalRuntimeStatus {
    id: "ollama" | "vllm";
    name: string;
    available: boolean;
    active: boolean;
}

export interface ProvidersResponse {
    active: { chat_provider: string; chat_model: string; embedding_model: string; cloud_account: string; source: AiSource; version: number };
    local: LocalRuntimeStatus[];
    direct: DirectProviderStatus[];
    platforms: CloudPlatformStatus[];
    storage: { available: boolean; namespace: string; error: string | null };
}

export interface GpuNode { name: string; resource: string; capacity: number; allocatable: number; model: string; ready: boolean }
export interface GpuResponse { nodes: GpuNode[]; gpu_nodes: number; total_gpus: number }

export async function getProviders(): Promise<ProvidersResponse> {
    return request<ProvidersResponse>("/api/v1/models/providers");
}

export async function getProviderModels(providerId: string, account = ""): Promise<{ provider_id: string; models: string[]; source: string }> {
    const q = account ? `?account=${encodeURIComponent(account)}` : "";
    return request(`/api/v1/models/providers/${encodeURIComponent(providerId)}/models${q}`);
}

export async function activateProvider(providerId: string, modelId: string, account = ""): Promise<{ status: string; source: AiSource }> {
    return request("/api/v1/models/switch", { method: "POST", body: JSON.stringify({ provider_id: providerId, model_id: modelId, model_type: "chat", account }) });
}

export async function testProvider(providerId: string, modelId: string, account = ""): Promise<ModelTestResponse> {
    return request<ModelTestResponse>("/api/v1/models/test", { method: "POST", body: JSON.stringify({ model_type: "chat", provider_id: providerId, model_id: modelId, account }) });
}

export async function getGpus(): Promise<GpuResponse> {
    return request<GpuResponse>("/api/v1/gpus");
}

export async function connectAwsSameAccount(name: string, region: string): Promise<{ status: string; name: string; account_id: string }> {
    return request("/api/v1/cloud/aws/accounts/self", { method: "POST", body: JSON.stringify({ name, region }) });
}

// ===== Cloud platform connections (no keys: cloud identity) =====

export interface AzureConnection { name: string; endpoint: string; deployment: string; resource_group: string; subscription: string }
export interface GcpConnection { name: string; project: string; location: string; model: string; models: string[] }

export interface CatalogModel {
    id: string; name: string; version: string; publisher: string; lifecycle: string;
    state: "available" | "enabled" | "deployed"; invoke_id: string; installable: boolean; notes: string;
}

export async function getProviderCatalog(providerId: string, account: string): Promise<{ models: CatalogModel[] }> {
    return request(`/api/v1/models/providers/${encodeURIComponent(providerId)}/catalog?account=${encodeURIComponent(account)}`);
}
export async function installAzureModel(name: string, model: string, version: string): Promise<{ deployment: string; note: string }> {
    return request(`/api/v1/models/azure/connections/${encodeURIComponent(name)}/deployments`, { method: "POST", body: JSON.stringify({ model, version }) });
}
export async function removeAzureModel(name: string, deployment: string): Promise<{ status: string }> {
    return request(`/api/v1/models/azure/connections/${encodeURIComponent(name)}/deployments/${encodeURIComponent(deployment)}`, { method: "DELETE" });
}
export async function enableGcpModel(name: string, model: string): Promise<{ status: string }> {
    return request(`/api/v1/models/gcp/connections/${encodeURIComponent(name)}/models`, { method: "POST", body: JSON.stringify({ model }) });
}
export async function disableGcpModel(name: string, model: string): Promise<{ status: string }> {
    return request(`/api/v1/models/gcp/connections/${encodeURIComponent(name)}/models/${encodeURIComponent(model)}`, { method: "DELETE" });
}

export async function getAzureConnections(): Promise<{ connections: AzureConnection[] }> {
    return request("/api/v1/models/azure/connections");
}
export async function connectAzure(data: { name: string; endpoint: string; deployment: string; resource_group?: string; subscription?: string }): Promise<{ status: string; latency_ms: number }> {
    return request("/api/v1/models/azure/connections", { method: "POST", body: JSON.stringify(data) });
}
export async function disconnectAzure(name: string, deleteResources: boolean): Promise<{ status: string; azure_resources: string }> {
    return request(`/api/v1/models/azure/connections/${encodeURIComponent(name)}${deleteResources ? "?delete_resources=true" : ""}`, { method: "DELETE" });
}

export async function getGcpConnections(): Promise<{ connections: GcpConnection[] }> {
    return request("/api/v1/models/gcp/connections");
}
export async function connectGcp(data: { name: string; project: string; location: string; model: string }): Promise<{ status: string; latency_ms: number }> {
    return request("/api/v1/models/gcp/connections", { method: "POST", body: JSON.stringify(data) });
}
export async function disconnectGcp(name: string): Promise<{ status: string }> {
    return request(`/api/v1/models/gcp/connections/${encodeURIComponent(name)}`, { method: "DELETE" });
}
