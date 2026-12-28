import type { DemoState } from "./data";
import { iso, demoIncidents, demoPods, demoNodes, demoServices, demoDeployments, demoSummary, demoResources, resourceKinds } from "./data";

export class DemoApiError extends Error {
    constructor(message: string, public status = 400) { super(message); }
}
export interface DemoRequest {
    state: DemoState; route: string; parts: string[]; url: URL;
    method: string; body: Record<string, unknown>; now: number;
}
export function list<T>(key: string, items: T[]) { return { [key]: items, total: items.length }; }
export function text(body: Record<string, unknown>, key: string, fallback = "") { return String(body[key] ?? fallback); }
export function requireItem<T>(item: T | undefined, noun: string): T {
    if (!item) throw new DemoApiError("Demo " + noun + " was not found.", 404);
    return item;
}
export function snapshot(state: DemoState, now: number) {
    return { scanned_at: iso(0, now), nodes: demoNodes(state, now), pods: demoPods(state), deployments: demoDeployments(state),
        services: demoServices(), namespaces: ["production", "staging", "data", "observability", "tagent", "kube-system"], summary: demoSummary(state) };
}
export function metrics(state: DemoState, now: number) {
    const wave = Math.sin(now / 60000) * 3;
    return {
        cluster_cpu_percent: 43.2 + wave, cluster_memory_percent: 58.4 + wave / 2,
        control_plane: {
            api_server: { requests_per_sec: 1240 + wave * 10, latency_ms: 14.2, error_rate: 0.01 },
            etcd: { db_mib: 184, write_latency_ms: 2.1, leader: "demo-worker-1" },
            dns: { qps: 3400 + wave * 20, latency_ms: 1.2, error_rate: 0.02 },
            series: Array.from({ length: 24 }, (_, index) => ({
                timestamp: iso((23 - index) * 7.5, now), requests: 1100 + Math.sin(index / 2) * 100 + index * 6,
                api_latency_ms: 12 + Math.sin(index / 4) * 2, etcd_mib: 184,
                etcd_latency_ms: 2.1 + Math.sin(index / 2) * 0.04, dns_qps: 3400 + Math.sin(index) * 340,
                dns_latency_ms: 1.2 + Math.sin(index / 4) * 0.1,
            })),
        },
        pod_metrics: [...demoPods(state).map((pod, index) => ({ pod: pod.name, namespace: pod.namespace, cpu_cores: (90 + index * 4) / 1000, memory_bytes: (120 + index * 7) * 1048576 })), ...demoResources("controlplane", state, now).map((item, index) => ({ pod: item.name, namespace: item.namespace, cpu_cores: 0.15 + index * 0.015, memory_bytes: (100 + index * 15) * 1048576 }))],
        node_metrics: demoNodes(state, now).map((node, index) => ({ node: node.name, cpu_percent: 39 + index * 5 + wave, memory_percent: 52 + index * 6 + wave, disk_percent: 32 + index * 4 })),
        alerts: demoIncidents(state, now).filter(item => item.status !== "resolved").map(item => ({ name: item.title, severity: item.severity, message: item.rootCause, since: item.startedAt })),
    };
}
function logs(state: DemoState, now: number) {
    return demoPods(state).map((pod, index) => ({
        id: "log-" + index, timestamp: iso(index / 3, now), pod: pod.name, namespace: pod.namespace,
        message: pod.status === "CrashLoopBackOff" ? "ERROR Memory exceeded container limit 512Mi" : pod.status === "Pending" ? "WARN FailedScheduling: insufficient CPU" : "INFO Request completed status=200 duration_ms=" + (18 + index * 3),
        level: pod.status === "Running" ? "info" : pod.status === "Pending" ? "warn" : "error",
    }));
}
function traces(now: number) {
    return ["checkout-api", "payment-api", "catalog-api"].map((service, index) => {
        const traceID = "demo-trace-" + index;
        const startTime = (now - index * 12000) * 1000;
        return { traceID, services: ["storefront-web", service, "postgres"], duration: 180000 + index * 85000, startTime, spanCount: 3,
            spans: ["storefront-web", service, "postgres"].map((name, span) => ({ traceID, spanID: traceID + "-" + span, serviceName: name, operationName: span === 2 ? "SELECT orders" : "GET /checkout", duration: 50000 + span * 20000, startTime: startTime + span * 2000, tags: { "http.status_code": "200", demo: "true" } })) };
    });
}
function nodeDetail(name: string, state: DemoState, now: number) {
    const node = requireItem(demoNodes(state, now).find(item => item.name === name), "node");
    return { ...node, kubernetes_version: node.kubelet_version, os: node.os_image, os_type: "linux", kernel: "6.8.0", pod_cidr: "10.0.2.0/24",
        provider_id: "aws:///us-east-1a/i-demo0001", availability_zone: node.zone, ephemeral_storage: "100Gi", cpu_percent: 42.5, memory_percent: 57.2,
        pods: demoPods(state).filter(pod => pod.node === name).map(pod => ({ ...pod, cpu: pod.cpu_used, memory: pod.memory_used, owner: pod.name.split("-7f")[0], pod_ip: "10.0.2.10", qos: "Burstable" })),
        conditions: [{ type: "Ready", status: node.status === "Ready" ? "True" : "False", reason: "KubeletReady", message: "Kubelet is posting ready status.", last_heartbeat: iso(0, now), last_transition: iso(240, now) },
            ...["MemoryPressure", "DiskPressure", "PIDPressure", "NetworkUnavailable"].map(type => ({
                type, status: node.pressure?.includes(type) ? "True" : "False",
                reason: node.pressure?.includes(type) ? type : "ConditionNormal",
                message: node.pressure?.includes(type) ? type === "DiskPressure" ? "Container image filesystem is approaching its eviction threshold. Review unused images and disk capacity." : "Network plugin reports connectivity degradation. Check CNI pod health and node routes." : "Kubelet reports normal " + type + " status.",
                last_heartbeat: iso(0, now), last_transition: iso(node.pressure?.includes(type) ? 12 : 240, now),
            }))],
        labels: { "kubernetes.io/hostname": name, "node.kubernetes.io/instance-type": node.instance_type!, "topology.kubernetes.io/zone": node.zone! },
        annotations: { "tagent.io/environment": "demo" }, taints: [], images: ["commerce:v42", "node-exporter:v1"], image_count: 2,
        events: [{ type: "Normal", reason: "NodeReady", message: "Node is ready", count: 1, first: iso(240, now), last: iso(1, now), component: "kubelet" }],
        allocatable: { cpu: "7900m", memory: "30Gi", pods: "110", ephemeral_storage: "90Gi" },
        allocated: { cpu_requests: "3200m", cpu_limits: "6000m", memory_requests: "10Gi", memory_limits: "20Gi", cpu_requests_percent: 40.5, cpu_limits_percent: 76, memory_requests_percent: 33, memory_limits_percent: 66 },
        addresses: [{ type: "InternalIP", address: node.internal_ip }], pod_cidrs: ["10.0.2.0/24"],
        kubelet: { version: node.kubelet_version, kube_proxy: "v1.32.4", port: 10250, machine_id: "demo-machine", system_uuid: "demo-system", boot_id: "demo-boot" },
        yaml: "apiVersion: v1\nkind: Node\nmetadata:\n  name: " + name + "\n  labels:\n    tagent.io/environment: demo\n",
    };
}

export function infrastructure(request: DemoRequest): unknown {
    const { state, route, parts, url, body, now } = request;
    if (route === "health") return { status: "healthy", service: "demo-simulator", version: "1" };
    if (route === "cluster-info") return { cluster_name: "Tagent e-commerce · multi-cloud", environment: "Demo", nodes: demoSummary(state).total_nodes, pods: demoSummary(state).total_pods, provider: "multi-cloud", region: "6 environments" };
    if (route === "resources") return snapshot(state, now);
    if (route === "clusters") return demoSummary(state);
    if (route === "pods") return demoPods(state).filter(pod => !url.searchParams.get("namespace") || pod.namespace === url.searchParams.get("namespace"));
    if (route === "nodes") return demoNodes(state, now);
    if (parts[0] === "nodes" && parts[1] && !parts[2]) return nodeDetail(parts[1], state, now);
    if (parts[0] === "nodes" && parts[2] === "cloud") {
        const node = nodeDetail(parts[1], state, now);
        return { available: true, instance_id: "i-demo0001", instance: {
            instance_id: "i-demo0001", instance_type: node.instance_type, ami_id: "ami-demo2404", ami_name: "Ubuntu 24.04 sample", ami_location: "demo/ubuntu", platform: "Linux",
            launch_time: iso(240, now), state: "running", lifecycle: "on-demand", vpc_id: "vpc-demo", vpc_name: "commerce-demo", subnet_id: "subnet-demo",
            availability_zone: node.availability_zone, az_id: "use1-az1", public_ip: "", private_ip: node.internal_ip, public_dns: "", private_dns: node.name + ".demo.internal",
            security_groups: [{ id: "sg-demo", name: "sample-worker-group" }], key_pair: "", iam_role: "demo-worker-role", monitoring: "enabled", ebs_optimized: true,
            root_device_name: "/dev/xvda", root_device_type: "ebs", root_volume_size: 100,
            volumes: [{ id: "vol-demo", device: "/dev/xvda", size_gb: 100, type: "gp3", encrypted: true, state: "in-use", iops: 3000 }],
            network_interfaces: [{ id: "eni-demo", private_ip: node.internal_ip, public_ip: "", subnet_id: "subnet-demo", vpc_id: "vpc-demo", mac_address: "02:00:00:00:00:01", status: "in-use" }],
            tags: { Environment: "demo", Name: node.name }, status_checks: { system: "ok", instance: "ok" }, vcpus: 8, architecture: "x86_64",
            hypervisor: "nitro", virtualization_type: "hvm", tenancy: "default", reservation: "r-demo", owner: "123456789012", region: "us-east-1",
            boot_mode: "uefi", termination_protection: false, stop_protection: false, credit_specification: "standard", usage_operation: "RunInstances",
        } };
    }
    if (route === "deployments") return demoDeployments(state);
    if (route === "services") return demoServices();
    if (route === "cluster/version") return { git_version: "v1.32.4", major: "1", minor: "32", platform: "linux/amd64", go_version: "go1.23", build_date: iso(240, now) };
    if (route === "workloads/counts") return Object.fromEntries(resourceKinds.map(kind => [kind, demoResources(kind, state, now).length]));
    if (parts[0] === "workloads" || parts[0] === "gateway" || route === "cluster/crds" || route === "secrets" || route === "helm/releases") {
        const kind = route === "cluster/crds" ? "crds" : route === "secrets" ? "secrets" : route === "helm/releases" ? "helm" : parts[1];
        const items = demoResources(kind, state, now).filter(item => !url.searchParams.get("namespace") || item.namespace === url.searchParams.get("namespace"));
        return { kind, ...list("items", items), installed: true };
    }
    if (route === "rbac/can-i") return { results: ["pods", "deployments", "services", "secrets"].map(resource => ({ verb: "get", resource, allowed: resource !== "secrets", denied: resource === "secrets", reason: resource === "secrets" ? "Sample role cannot read secrets" : "Allowed by workload-reader" })) };
    if (route === "scan") return { status: "completed", ...snapshot(state, now) };
    if (route === "metrics/summary") return metrics(state, now);
    if (parts[0] === "metrics" && parts[1] === "node") {
        nodeDetail(parts[2], state, now);
        const points = (base: number) => Array.from({ length: 24 }, (_, index) => ({ timestamp: iso((23 - index) * 2.5, now), value: base + Math.sin(index / 3 + now / 60000) * base * 0.12 }));
        return { node: parts[2], range: url.searchParams.get("range") || "1h", cpu_utilization: points(43), memory_utilization: points(58), network_in_bytes: points(2400000), network_out_bytes: points(1800000), network_packets_in: points(820), network_packets_out: points(650), disk_read_iops: points(120), disk_write_iops: points(80), disk_usage_percent: points(35), metadata_no_token: points(0), cpu_credit_usage: points(0), cpu_credit_balance: points(0) };
    }
    if (route === "metrics/network") return { total_bandwidth: "4.2 Mbps", receive_bytes_per_sec: 2400000, transmit_bytes_per_sec: 1800000, receive_packets_per_sec: 820, transmit_packets_per_sec: 650, receive_errors_per_sec: 0, transmit_errors_per_sec: 0, receive_dropped_per_sec: 0, transmit_dropped_per_sec: 0, node_receive: demoNodes(state, now).map(node => ({ node: node.name, bytes_per_sec: 800000, formatted: "800 Kbps" })), node_transmit: demoNodes(state, now).map(node => ({ node: node.name, bytes_per_sec: 600000, formatted: "600 Kbps" })) };
    if (route === "metrics/traffic") return { requests_per_sec: 428, errors_per_sec: state.resolved.includes("DEMO-1042") ? 0 : 4, error_rate_percent: state.resolved.includes("DEMO-1042") ? 0 : 0.93, p50_latency_ms: 43, p95_latency_ms: 180, p99_latency_ms: 390, success_rate: state.resolved.includes("DEMO-1042") ? 100 : 99.07, throughput_bytes: 4200000, throughput: "4.2 Mbps", service_traffic: demoServices().map(service => ({ node: service.name, bytes_per_sec: 350000, formatted: "350 Kbps" })) };
    if (route === "logs") return list("logs", logs(state, now));
    if (route === "logs/search") {
        const query = text(body, "query").toLowerCase();
        const entries = logs(state, now).filter(entry => (!text(body, "namespace") || entry.namespace === text(body, "namespace")) && (!query || (entry.message + entry.pod).toLowerCase().includes(query))).slice(0, Number(body.limit) || 100).map(entry => ({ timestamp: entry.timestamp, line: entry.message, labels: { pod: entry.pod, namespace: entry.namespace, level: entry.level } }));
        return { ...list("entries", entries), query: body.query, source: "demo" };
    }
    if (route === "traces/services") return { services: ["storefront-web", "checkout-api", "payment-api", "catalog-api", "postgres"], source: "demo" };
    if (route === "traces") return { ...list("traces", traces(now).filter(trace => !url.searchParams.get("service") || trace.services.includes(url.searchParams.get("service")!))), source: "demo" };
    if (parts[0] === "traces" && parts[1]) return requireItem(traces(now).find(trace => trace.traceID === parts[1]), "trace");
    if (parts[0] === "prometheus") {
        if (parts[1] === "alerts") return list("items", metrics(state, now).alerts.map((alert, index) => ({ ...demoResources("events", state, now)[index], detail: alert.message })));
        return { installed: true, ...list("items", [{ kind: parts[1], name: parts[1] === "targets" ? "node-exporter" : "PodRestartRate", namespace: "observability", status: "Ready", detail: parts[1] === "targets" ? "http://demo-node-exporter:9100/metrics · scrape 15s" : "increase(kube_pod_container_status_restarts_total[5m]) > 5", age: "4h", created_at: iso(240, now) }]) };
    }
    if (route === "autoscaling") return { hpas: demoDeployments(state).slice(0, 6).map(item => ({ name: item.name + "-hpa", namespace: item.namespace, current: item.replicas, desired: item.replicas, min: 2, max: 8, status: "Active", age: item.age })), vpas: [{ name: "payment-vpa", namespace: "production", mode: "Off", recommendation: "CPU 500m · Memory 768Mi" }], events: [{ name: "checkout-api", reason: "SuccessfulRescale", message: "Scaled to 3 replicas", timestamp: iso(25, now) }] };
    if (route === "cost/summary") return { monthly_spend: "$1,284.50", potential_savings: "$246.00", items: demoDeployments(state).map((item, index) => ({ name: item.name, kind: "Deployment", namespace: item.namespace, estimate: "$" + (48 + index * 12).toFixed(2), basis: "Sample CPU and memory allocation" })), recommendations: [{ title: "Right-size staging workloads", saving: "$146.00", detail: "Lower staging replica count outside business hours." }, { title: "Review idle worker capacity", saving: "$100.00", detail: "Consolidate low utilization workloads after load testing." }] };
    if (route === "cache/stats") return { connected: true, total_keys: 48, active_sessions: 3, memory_used: "2.4 MB", memory_peak: "3.1 MB" };
    return undefined;
}
