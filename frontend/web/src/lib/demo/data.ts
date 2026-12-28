import type {
    Incident, NodeInfo, PodInfo, DeploymentInfo, ServiceInfo, WorkloadItem,
    RemediationResult, KnowledgeEntry, GeneratedReport, UserInfo, NightGuardianConfig,
    WorkspaceSettings, EscalationConfig, EscalationStageDefinition, ActiveEscalation, NightGuardianReport, NightGuardianRun, SafetyPolicy,
    AzureConnection, GcpConnection, AwsAccount, InstalledModel, PluginInfo, ClusterRegistration,
} from "../api";
import { DEMO_ACCOUNT } from "../platform-mode";

export const DEMO_STATE_KEY = "tagent_demo_state_v1";
export const DEMO_CHANGE_EVENT = "tagent-demo-change";
export const iso = (minutesAgo = 0, now = Date.now()) => new Date(now - minutesAgo * 60000).toISOString();
export const dayKey = (now = Date.now()) => new Date(now).toLocaleDateString("en-CA");

export interface DemoState {
    version: 1;
    day: string;
    resolved: string[];
    history: RemediationResult[];
    reports: GeneratedReport[];
    knowledge: KnowledgeEntry[];
    users: UserInfo[];
    guardian: NightGuardianConfig;
    guardianRuns: number;
    guardianReports: NightGuardianReport[];
    latestGuardianRun: NightGuardianRun | null;
    workspace: WorkspaceSettings;
    policy: EscalationConfig;
    safetyPolicy: SafetyPolicy;
    stages: EscalationStageDefinition[];
    escalations: ActiveEscalation[];
    paused: boolean;
    integrations: string[];
    disabledPlugins: string[];
    plugins: PluginInfo[];
    activeModel: { chat_provider: string; chat_model: string; embedding_model: string; cloud_account: string; version: number };
    installed: InstalledModel[];
    keys: string[];
    azure: AzureConnection[];
    gcp: GcpConnection[];
    aws: AwsAccount[];
    extraClusters: ClusterRegistration[];
    removedClusters: string[];
    cordoned: string[];
    scales: Record<string, number>;
    simulatedEvents: { title: string; timestamp: string }[];
}

export const modelCatalog = [
    { id: "llama3.2:3b", name: "Llama 3.2", size: "2.0 GB", category: "small", description: "General cluster investigation", provider: "ollama", default: true },
    { id: "qwen2.5:7b", name: "Qwen 2.5", size: "4.7 GB", category: "medium", description: "Operational reasoning and runbooks", provider: "ollama" },
    { id: "nomic-embed-text", name: "Nomic Embed", size: "274 MB", category: "embedding", description: "Incident knowledge retrieval", provider: "ollama" },
];

export function installedModel(id: string, now = Date.now()): InstalledModel {
    return { id, size: id.includes("embed") ? 274000000 : 2000000000, size_human: id.includes("embed") ? "274 MB" : "2.0 GB",
        modified_at: iso(45, now), family: id.split(":")[0], parameter_size: "3B", quantization: "Q4_K_M", model_type: id.includes("embed") ? "embedding" : "chat" };
}

export function initialDemoState(now = Date.now()): DemoState {
    return {
        version: 1, day: dayKey(now), resolved: [], history: [], reports: [], knowledge: [],
        users: [
            { ...DEMO_ACCOUNT, phone: "", activated: true, permissions: DEMO_ACCOUNT.permissions!, created_at: iso(180, now), last_login: iso(3, now) },
            { id: "demo-operator", name: "Maya Chen", email: "maya@example.test", phone: "", role: "Operator", is_admin: false, activated: true, permissions: ["view", "execute-remediation"], created_at: iso(130, now), last_login: iso(12, now) },
        ],
        guardian: { enabled: true, auto_fix: false, confidence: 85, interval_seconds: 30, min_restarts: 5, protected_namespace: "kube-system" },
        guardianRuns: 6, guardianReports: [], latestGuardianRun: null,
        workspace: { workspace_id: "demo-workspace", name: "Commerce SRE", company: "Acme Commerce · Demo", custom_domain: "", primary_contact_email: "sre@example.test", timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, locale: "en-US", version: 1, created_at: iso(180, now), updated_at: iso(5, now), updated_by: "Demo SRE" },
        policy: { enabled: true, primary_phone: "", primary_email: "oncall@example.test", primary_slack_user: "@demo-oncall", secondary_phone: "", secondary_email: "platform@example.test", phone_delay_min: 3, auto_fix_delay_min: 10, quiet_start: "22:00", quiet_end: "07:00", min_severity: "high" },
        safetyPolicy: { mode: "observer", kill_switch: false, confidence_threshold: 85, max_actions_per_incident: 2, protected_namespaces: ["kube-system", "production-data"], maintenance_window: { enabled: false, start: "22:00", end: "06:00", timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }, auto_rollback: true, action_rules: { "read-pod-logs": "allowed", "investigate-incidents": "allowed", "restart-pod": "allowed", "scale-deployment": "bounded", "rollback-deployment": "approval-required", "modify-network-policy": "approval-required", "delete-database": "blocked", "delete-production-namespace": "blocked", "access-secrets": "blocked" } },
        stages: [
            { id: "slack", label: "Slack notification", kind: "notify", provider_id: "slack", wait_seconds: 0, target_mode: "provider_default", enabled: true },
            { id: "email", label: "Email on-call", kind: "notify", provider_id: "email", wait_seconds: 120, target_mode: "primary_email", enabled: true },
            { id: "review", label: "Operator review", kind: "manual_review", wait_seconds: 180, target_mode: "provider_default", enabled: true },
        ],
        escalations: [], paused: false, integrations: ["slack", "email", "jira"], disabledPlugins: [], plugins: [],
        activeModel: { chat_provider: "ollama", chat_model: "llama3.2:3b", embedding_model: "nomic-embed-text", cloud_account: "", version: 1 },
        installed: [installedModel("llama3.2:3b", now), installedModel("nomic-embed-text", now)],
        keys: [], azure: [], gcp: [],
        aws: [{ name: "demo-aws", account_id: "123456789012", role_arn: "arn:aws:iam::123456789012:role/demo-tagent", region: "us-east-1", created_at: iso(120, now) }],
        extraClusters: [], removedClusters: [], cordoned: [], scales: {}, simulatedEvents: [],
    };
}

let memory: DemoState | null = null;

/** Reset the scenario each local day so stored actions never freeze the sample calendar. */
export function readDemoState(now = Date.now()): DemoState {
    try {
        const raw = typeof window !== "undefined" ? localStorage.getItem(DEMO_STATE_KEY) : null;
        const saved = raw ? JSON.parse(raw) as DemoState : typeof window === "undefined" ? memory : null;
        if (saved?.version === 1 && saved.day === dayKey(now)) return { ...initialDemoState(now), ...saved };
    } catch { if (memory?.day === dayKey(now)) return memory; }
    return initialDemoState(now);
}

export function saveDemoState(state: DemoState) {
    memory = state;
    if (typeof window !== "undefined") {
        try { localStorage.setItem(DEMO_STATE_KEY, JSON.stringify(state)); } catch { /* Keep the current in-memory scenario. */ }
        window.dispatchEvent(new Event(DEMO_CHANGE_EVENT));
    }
}

export function resetDemo() {
    saveDemoState(initialDemoState());
}

const coreWorkloads = [
    ["checkout-api", "production", 3], ["payment-api", "production", 3],
    ["orders-api", "production", 3], ["storefront-web", "production", 2],
    ["catalog-api", "production", 2], ["inventory-worker", "production", 2],
    ["auth-api", "production", 2], ["notification-worker", "staging", 2],
    ["postgres", "data", 2], ["redis", "data", 2],
    ["prometheus", "observability", 1], ["tagent-ai-engine", "tagent", 1],
] as const;

const generatedServices = Array.from({ length: 88 }, (_, index) => {
    const families = ["cart", "search", "media", "shipping", "identity", "fulfillment", "recommendation", "pricing", "inventory", "orders", "catalog"];
    const namespaces = ["production", "production", "production", "staging", "data", "observability", "tagent"];
    const suffix = String(index + 1).padStart(2, "0");
    return [`${families[index % families.length]}-service-${suffix}`, namespaces[index % namespaces.length], index < 51 ? 4 : 3] as const;
});

const workloads = [...coreWorkloads, ...generatedServices];

export function demoIncidents(state: DemoState, now = Date.now()): Incident[] {
    const core: Incident[] = [
        { id: "DEMO-1042", title: "Payment API memory limit exceeded", severity: "critical", status: "active", service: "payment-api", namespace: "production", startedAt: iso(8, now), rootCause: "A new deployment increased the connection pool. The container exceeded its 512Mi memory limit.", confidence: 94, blastRadius: ["checkout-api", "orders-api"], evidence: ["Container terminated with OOMKilled", "Memory reached 512Mi", "Revision 42 deployed before the restart spike"] },
        { id: "DEMO-1041", title: "Inventory worker cannot be scheduled", severity: "high", status: "investigating", service: "inventory-worker", namespace: "production", startedAt: iso(19, now), rootCause: "Requested CPU exceeds available capacity on the selected node pool.", confidence: 89, blastRadius: ["catalog-api"], evidence: ["FailedScheduling: insufficient CPU", "Pending pod requests 2 CPU", "Node pool has 1.4 CPU allocatable"] },
        { id: "DEMO-1040", title: "Checkout latency recovered after rollback", severity: "medium", status: "resolved", service: "checkout-api", namespace: "production", startedAt: iso(95, now), rootCause: "An incorrect upstream timeout in the latest revision caused elevated request latency.", confidence: 96, blastRadius: ["storefront-web"], evidence: ["p95 latency returned to 180ms", "Rollback verification passed", "Error rate below 0.1%"] },
    ];
    const generated = Array.from({ length: 27 }, (_, index): Incident => {
        const [service, namespace] = workloads[(index + 5) % workloads.length];
        const causes = [
            "A rollout changed resource requests and the scheduler could not place every replica.",
            "A downstream dependency slowed, increasing request latency through the service chain.",
            "A consumer backlog grew while the worker replica count remained below demand.",
            "A container approached its memory limit after a recent traffic increase.",
        ];
        const titles = ["Workload readiness dropped after rollout", "Service latency exceeded its SLO", "Queue consumer lag is increasing", "Container memory pressure detected"];
        const active = index < 8;
        return {
            id: `DEMO-${1039 - index}`, title: `${service}: ${titles[index % titles.length]}`,
            severity: (["high", "medium", "high", "critical"] as const)[index % 4],
            status: active ? index % 2 ? "investigating" : "active" : "resolved",
            service, namespace, startedAt: iso(28 + index * 24, now), rootCause: causes[index % causes.length], confidence: 82 + index % 16,
            blastRadius: [workloads[(index + 9) % workloads.length][0]],
            evidence: ["Workload condition changed in the incident window", "Related telemetry crossed the configured threshold", "Recent deployment and dependency signals reviewed"],
        };
    });
    return [...core, ...generated].map(incident => ({ ...incident, status: state.resolved.includes(incident.id) ? "resolved" : incident.status })) as Incident[];
}

export function demoDeployments(state: DemoState): DeploymentInfo[] {
    return workloads.map(([name, namespace, replicas]) => {
        const count = state.scales[name] ?? replicas;
        const unhealthy = demoIncidents(state).some(incident => incident.service === name && incident.status !== "resolved");
        return { name, namespace, replicas: count, ready: Math.max(0, count - (unhealthy ? 1 : 0)), available: Math.max(0, count - (unhealthy ? 1 : 0)), age: "4h" };
    });
}

export function demoPods(state: DemoState): PodInfo[] {
    return demoDeployments(state).flatMap((deployment, index) => Array.from({ length: deployment.replicas }, (_, replica) => {
        const unhealthy = replica >= deployment.ready;
        const nodeNumber = 1 + (index * 7 + replica) % 41;
        return {
            name: deployment.name + "-7f8c6d-" + (replica + 1), namespace: deployment.namespace,
            status: unhealthy ? deployment.name === "payment-api" ? "CrashLoopBackOff" : "Pending" : "Running",
            restarts: unhealthy && deployment.name === "payment-api" ? 9 : replica % 2,
            cpu_request: "250m", memory_request: "256Mi", cpu_used: (80 + (index * 17 + replica * 7) % 220) + "m",
            memory_used: (128 + index * 9) + "Mi", node: nodeNumber <= 3 ? "demo-worker-" + nodeNumber : `commerce-node-${String(nodeNumber).padStart(2, "0")}`, age: unhealthy ? "8m" : "4h", containers: 1,
        };
    }));
}

export function demoNodes(state: DemoState, now = Date.now()): NodeInfo[] {
    const nodes = demoPods(state);
    const regions = ["ap-south-1", "centralindia", "asia-south1", "pune-dc", "ap-south-1", "developer-lab"];
    const zones = [["ap-south-1a", "ap-south-1b", "ap-south-1c"], ["centralindia-1", "centralindia-2"], ["asia-south1-a", "asia-south1-b"], ["pune-rack-a", "pune-rack-b"], ["ap-south-1a", "ap-south-1b"], ["local"]];
    const counts = [8, 8, 7, 8, 6, 4];
    const owners: number[] = [];
    counts.forEach((count, cluster) => { for (let index = 0; index < count; index++) owners.push(cluster); });
    return Array.from({ length: 41 }, (_, index) => {
        const number = index + 1;
        const cluster = owners[index];
        const name = number <= 3 ? "demo-worker-" + number : `commerce-node-${String(number).padStart(2, "0")}`;
        const clusterNodes = nodes.filter(pod => pod.node === name);
        const zoneList = zones[cluster];
        const pressure = number === 3 && !state.resolved.includes("DEMO-1041") ? ["DiskPressure"] : [];
        return {
            name, status: "Ready", role: number % 10 === 0 ? "control-plane" : "worker", cpu_capacity: "8", memory_capacity: "32Gi",
            pod_capacity: "110", cpu_used: (1900 + index * 83 % 3900) + "m", memory_used: (11 + index * 3 % 17) + "Gi",
            pod_count: clusterNodes.length, internal_ip: `10.${cluster + 10}.${Math.floor(index / 250)}.${10 + index % 240}`, external_ip: "", age: "4h", created_at: iso(240, now),
            zone: zoneList[index % zoneList.length], region: regions[cluster], instance_type: cluster === 3 ? "bare-metal-32c" : cluster === 5 ? "kind-worker" : "m6i.2xlarge",
            kubelet_version: "v1.32.4", os_image: cluster === 3 ? "Ubuntu 24.04 LTS" : "Ubuntu 24.04", architecture: "amd64", container_runtime: "containerd://1.7.27",
            unschedulable: state.cordoned.includes(name), taint_count: 0, pressure, cpu_allocatable: "7900m", memory_allocatable: "30Gi", cpu_requests: "3200m", memory_requests: "10Gi",
        };
    });
}

export function demoServices(): ServiceInfo[] {
    return workloads.map(([name, namespace], index) => ({ name, namespace, type: name === "storefront-web" ? "LoadBalancer" : "ClusterIP", cluster_ip: "10.96.0." + (20 + index), ports: name === "postgres" ? "5432/TCP" : name === "redis" ? "6379/TCP" : "80/TCP" }));
}

export function demoSummary(state: DemoState) {
    const pods = demoPods(state);
    return { total_nodes: 41, ready_nodes: 41, total_pods: pods.length, running_pods: pods.filter(pod => pod.status === "Running").length,
        failed_pods: pods.filter(pod => pod.status !== "Running").length, total_deployments: workloads.length, total_services: workloads.length };
}

export function demoHistory(state: DemoState, now = Date.now()): RemediationResult[] {
    return [...state.history, { action: "rollback-deployment", target: "checkout-api", status: "success",
        message: "Demo rollback verified. Checkout latency recovered.", timestamp: iso(82, now), dry_run: false }];
}

export function demoKnowledge(state: DemoState, now = Date.now()): KnowledgeEntry[] {
    return [...state.knowledge, ...demoIncidents(state, now).map((incident, index) => ({
        id: "KB-" + incident.id, title: incident.title, category: ["resource", "scheduling", "deployment"][index % 3],
        description: incident.rootCause!, root_cause: incident.rootCause!, fix_action: index === 1 ? "scale-deployment" : "rollback-deployment",
        severity: incident.severity, service: incident.service, namespace: incident.namespace, occurrence_count: 3 + index,
        success_rate: 96, last_seen_at: iso(10 + index * 20, now), first_seen_at: iso(150, now),
        tags: ["kubernetes", "demo", incident.service], metadata: {}, similarity: 0.92,
    })).filter(entry => !state.knowledge.some(saved => saved.id === entry.id))];
}

export function demoReport(incident: Incident, now = Date.now()): GeneratedReport {
    return { id: "REPORT-" + incident.id, incident_id: incident.id, title: incident.title, severity: incident.severity, duration: "13m",
        generated_at: iso(0, now), resolved_at: incident.status === "resolved" ? iso(2, now) : "", status: incident.status,
        sections: { summary: "Sample incident investigation for " + incident.service, root_cause: incident.rootCause || "", impact: (incident.blastRadius || []).join(", "), actions_taken: incident.status === "resolved" ? 1 : 0, recommendations: ["Review resource requests", "Validate configuration during rollout", "Keep recovery verification enabled"] },
        content: "# " + incident.title + "\n\nDemo report generated " + new Date(now).toLocaleString() + "\n\n## Root cause\n" + incident.rootCause +
            "\n\n## Evidence\n" + (incident.evidence || []).map(item => "- " + item).join("\n") +
            "\n\n## Remediation and verification\n" + (incident.status === "resolved" ? "Recovery verified against sample readiness and error-rate checks." : "Review the investigation and request an approved remediation.") +
            "\n\n## Prevention\nValidate memory requests and deployment configuration before the next rollout.",
    };
}

export function demoResources(kind: string, state: DemoState, now = Date.now()): WorkloadItem[] {
    const row = (name: string, namespace: string, detail: string, status = "Ready"): WorkloadItem => ({ kind, name, namespace, detail, status, age: "4h", created_at: iso(240, now), labels: { "app.kubernetes.io/part-of": "demo-commerce" } });
    const deployments = demoDeployments(state);
    const pods = demoPods(state);
    const namespaces = ["production", "staging", "data", "observability", "tagent", "kube-system"];
    if (kind === "namespaces" || kind === "podsecurity") return namespaces.map(name => row(name, "", kind === "podsecurity" ? "restricted · warn=restricted" : "Sample namespace", kind === "podsecurity" ? "Enforced" : "Active"));
    if (kind === "clusterhealth" || kind === "nodepools") return demoNodes(state, now).map(node => row(node.name, "", kind === "nodepools" ? "m6i.2xlarge · " + node.zone : "Ready=True · MemoryPressure=False"));
    if (kind === "containers" || kind === "problempods") return pods.filter(pod => kind !== "problempods" || pod.status !== "Running").map(pod => ({ ...row(pod.name, pod.namespace, "app · commerce:v42 · restarts=" + pod.restarts, pod.status), ready: pod.status === "Running" ? 1 : 0, desired: 1 }));
    if (kind === "controlplane") return [
        ["kube-apiserver", 3], ["etcd", 3], ["kube-scheduler", 2], ["kube-controller-manager", 2], ["coredns", 4], ["kube-proxy", 3],
    ].flatMap(([name, replicas]) => Array.from({ length: Number(replicas) }, (_, index) => ({
        ...row(String(name) + "-demo-" + (index + 1), "kube-system", name + " · node demo-worker-" + (index % 3 + 1)),
        ready: 1, desired: 1,
    })));
    if (["replicasets", "statefulsets", "daemonsets", "history"].includes(kind)) {
        const subset = kind === "statefulsets" ? deployments.filter(item => ["postgres", "redis"].includes(item.name)) : kind === "daemonsets" || kind === "controlplane" ? [{ name: kind === "controlplane" ? "kube-apiserver" : "node-exporter", namespace: "kube-system", ready: 3, replicas: 3 }] : deployments;
        return subset.map(item => ({ ...row(item.name + (kind === "history" ? "-rev42" : ""), item.namespace, "Revision 42 · commerce:v42", item.ready === item.replicas ? "Ready" : "Progressing"), ready: item.ready, desired: item.replicas }));
    }
    if (kind === "events") return demoIncidents(state, now).map(incident => row(incident.id, incident.namespace, incident.title, incident.status === "resolved" ? "Normal" : "Warning"));
    const definitions: Record<string, [string, string, string, string?][]> = {
        jobs: [["catalog-sync", "production", "Completed catalog synchronization", "Complete"]],
        cronjobs: [["nightly-backup", "data", "0 2 * * * · next run tomorrow"]],
        ingresses: [["storefront", "production", "shop.demo.example.test · nginx"]],
        networkpolicies: [["allow-app-to-data", "production", "Ingress and egress restricted", "Enforced"]],
        configmaps: [["payment-config", "production", "DB_POOL_SIZE=40 · LOG_LEVEL=info"]],
        secrets: [["database-credentials", "data", "Opaque · values hidden"]],
        resourcequotas: [["production-quota", "production", "CPU 12/24 · Memory 32Gi/96Gi"]],
        limitranges: [["default-limits", "production", "CPU default 500m · Memory 512Mi"]],
        pdbs: [["payment-budget", "production", "minAvailable=2"]],
        endpoints: [["checkout-api", "production", "10.0.2.10:8080"]],
        endpointslices: [["checkout-api-7f8c", "production", "IPv4 · checkout-api"]],
        loadbalancers: [["storefront-web", "production", "demo-lb.example.test:443"]],
        serviceaccounts: [["commerce-app", "production", "Bound service account token"]],
        roles: [["workload-reader", "production", "get, list, watch pods"]],
        rolebindings: [["oncall-read", "production", "workload-reader → oncall"]],
        clusterroles: [["view", "", "Read-only cluster resource access"]],
        clusterrolebindings: [["tagent-reader", "", "view → tagent service account"]],
        admissionwebhooks: [["policy-validator", "", "validation.demo.example.test"]],
        persistentvolumes: [["pv-postgres", "", "100Gi · gp3 · Bound", "Bound"]],
        persistentvolumeclaims: [["data-postgres-0", "data", "100Gi · gp3 · pv-postgres", "Bound"]],
        storageclasses: [["gp3", "", "ebs.csi.aws.com · Delete · expandable"]],
        volumeattachments: [["postgres-volume", "", "pv-postgres → demo-worker-1"]],
        csidrivers: [["ebs.csi.aws.com", "", "Persistent · attach required"]],
        helm: [["commerce", "production", "chart commerce-2.4.0 · deployed"]],
        crds: [["certificates.cert-manager.io", "", "v1 · Certificate"]],
        gateways: [["public-gateway", "production", "HTTP/HTTPS · accepted"]],
        httproutes: [["storefront-route", "production", "/ → storefront-web"]],
        grpcroutes: [["payments-grpc", "production", "payment.v1.PaymentService"]],
        tcproutes: [["postgres-tcp", "data", "5432 → postgres"]],
    };
    return (definitions[kind] || []).map(([name, namespace, detail, status]) => row(name, namespace, detail, status));
}

export const resourceKinds = ["namespaces", "podsecurity", "clusterhealth", "nodepools", "containers", "problempods", "replicasets", "statefulsets", "daemonsets", "history", "controlplane", "events", "jobs", "cronjobs", "ingresses", "networkpolicies", "configmaps", "resourcequotas", "limitranges", "pdbs", "endpoints", "endpointslices", "loadbalancers", "serviceaccounts", "roles", "rolebindings", "clusterroles", "clusterrolebindings", "admissionwebhooks", "persistentvolumes", "persistentvolumeclaims", "storageclasses", "volumeattachments", "csidrivers"];

export const directProviders = [
    ["openai", "OpenAI", "gpt-4o-mini"], ["anthropic", "Anthropic", "claude-sonnet-4-20250514"],
    ["google", "Google AI Studio", "gemini-2.5-flash"], ["groq", "Groq", "llama-3.3-70b-versatile"],
    ["mistral", "Mistral AI", "mistral-small-latest"], ["deepseek", "DeepSeek", "deepseek-chat"],
    ["xai", "xAI", "grok-3-mini"], ["cohere", "Cohere", "command-r-plus"],
    ["ai21", "AI21 Labs", "jamba-mini"], ["together", "Together AI", "meta-llama/Llama-3.3-70B-Instruct-Turbo"],
];

export function demoIntegrations(state: DemoState, now = Date.now()) {
    return [["slack", "Slack", "chat"], ["teams", "Microsoft Teams", "chat"], ["email", "Email", "email"], ["pagerduty", "PagerDuty", "paging"], ["opsgenie", "Opsgenie", "paging"], ["twilio", "Twilio", "phone"], ["webhook", "Webhook", "webhook"], ["jira", "Jira", "ticketing"], ["github", "GitHub", "ticketing"], ["gitlab", "GitLab", "ticketing"]].map(([id, name, category]) => ({
        id, name, category, status: state.integrations.includes(id) ? "healthy" : "not_configured",
        setup_type: id === "email" ? "smtp" : "webhook", capabilities: ["notify", "test"],
        health: state.integrations.includes(id) ? "healthy" : "unknown", configured: state.integrations.includes(id),
        last_test_at: state.integrations.includes(id) ? iso(4, now) : "", last_delivery_at: state.integrations.includes(id) ? iso(8, now) : "",
        last_delivery_status: state.integrations.includes(id) ? "success" : "", last_error: "",
    }));
}
