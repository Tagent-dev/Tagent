import {
    Activity, AlertTriangle, ArrowLeftRight, BellRing, BookOpen, Boxes, Clock, ClipboardList, Container, Copy, Cpu, Database,
    DollarSign, FileCode, FileText, Folder, Gauge, GitBranch, Globe, HardDrive, HeartPulse, History, KeyRound, Layers,
    LayoutDashboard, ListChecks, MessageSquare, Microscope, Moon, Network, Play, PlugZap, Puzzle, Radar, Route, Scaling,
    ScrollText, Server, ServerCog, Settings, Shield, ShieldAlert, ShieldCheck, Siren, Split, Stethoscope, Terminal, User,
    UserCog, Video, Waypoints, Wrench, Zap, Cable, Disc, Plug, TrendingUp, Lock, Ship,
    type LucideIcon,
} from "lucide-react";

// Navigation follows the incident lifecycle in doc/Tagent.md
// (Understand → Investigate → Remediate → Learn), with the Kubernetes
// resource browser split into Infrastructure, Network, Config & Security and
// Storage like Lens. Icon rail (sections) + context panel (pages).
// Every route appears exactly once.

/** Live count shown next to a page. Values come from useNavCounts(). */
export type CountKey =
    | "nodes" | "pods" | "deployments" | "services" | "incidents" | "risks"
    | "namespaces" | "replicasets" | "statefulsets" | "daemonsets" | "jobs" | "cronjobs"
    | "ingresses" | "networkpolicies" | "configmaps"
    | "resourcequotas" | "limitranges" | "pdbs" | "endpoints" | "loadbalancers" | "serviceaccounts"
    | "persistentvolumes" | "persistentvolumeclaims" | "storageclasses" | "problempods";

export interface NavPage {
    href: string;
    label: string;
    icon: LucideIcon;
    count?: CountKey;
    /** Highlight the count in red (something needs attention). */
    alert?: boolean;
    adminOnly?: boolean;
}

export interface NavGroup {
    title: string;
    pages: NavPage[];
}

export interface NavSection {
    id: string;
    label: string;
    icon: LucideIcon;
    groups: NavGroup[];
}

export const NAV_SECTIONS: NavSection[] = [
    {
        id: "fleet",
        label: "Fleet",
        icon: LayoutDashboard,
        groups: [
            {
                title: "Workspace",
                pages: [
                    { href: "/", label: "Operations overview", icon: LayoutDashboard },
                    { href: "/clusters", label: "Cluster fleet", icon: Server },
                    { href: "/topology", label: "Fleet topology", icon: Waypoints },
                    { href: "/cloud-accounts", label: "Cloud accounts", icon: Globe },
                    { href: "/nodes", label: "VMs & hosts", icon: HardDrive, count: "nodes" },
                    { href: "/prometheus-targets", label: "Signal coverage", icon: Radar },
                ],
            },
        ],
    },
    {
        id: "kubernetes",
        label: "Kubernetes",
        icon: Boxes,
        groups: [
            {
                title: "Cluster",
                pages: [
                    { href: "/cluster-health", label: "Cluster Health", icon: HeartPulse },
                    { href: "/control-plane", label: "Control Plane", icon: ServerCog },
                    { href: "/node-pools", label: "Node Pools", icon: Layers },
                    { href: "/namespaces", label: "Namespaces", icon: Folder, count: "namespaces" },
                    { href: "/events", label: "Events", icon: BellRing },
                    { href: "/resource-quotas", label: "Resource Quotas", icon: Gauge, count: "resourcequotas" },
                    { href: "/limit-ranges", label: "Limit Ranges", icon: Split, count: "limitranges" },
                    { href: "/crds", label: "Custom Resources", icon: Puzzle },
                ],
            },
            {
                title: "Workloads",
                pages: [
                    { href: "/pods", label: "Pods", icon: Boxes, count: "pods" },
                    { href: "/deployments", label: "Deployments", icon: GitBranch, count: "deployments" },
                    { href: "/statefulsets", label: "StatefulSets", icon: Database, count: "statefulsets" },
                    { href: "/daemonsets", label: "DaemonSets", icon: Layers, count: "daemonsets" },
                    { href: "/replicasets", label: "ReplicaSets", icon: Copy, count: "replicasets" },
                    { href: "/jobs", label: "Jobs", icon: Play, count: "jobs" },
                    { href: "/cronjobs", label: "CronJobs", icon: Clock, count: "cronjobs" },
                    { href: "/containers", label: "Containers", icon: Container },
                    { href: "/pdbs", label: "Disruption Budgets", icon: ShieldCheck, count: "pdbs" },
                    { href: "/workload-history", label: "Rollout History", icon: History },
                    { href: "/autoscaling", label: "Autoscaling", icon: Scaling },
                ],
            },
            {
                title: "Config",
                pages: [
                    { href: "/configmaps", label: "ConfigMaps", icon: FileCode, count: "configmaps" },
                    { href: "/secrets", label: "Secrets", icon: Lock },
                    { href: "/service-accounts", label: "Service Accounts", icon: UserCog, count: "serviceaccounts" },
                ],
            },
            {
                title: "Access & Policy",
                pages: [
                    { href: "/rbac", label: "RBAC", icon: KeyRound },
                    { href: "/admission", label: "Admission Webhooks", icon: ListChecks },
                    { href: "/pod-security", label: "Pod Security", icon: ShieldCheck },
                ],
            },
        ],
    },
    {
        id: "network",
        label: "Networking",
        icon: Network,
        groups: [
            {
                title: "Traffic",
                pages: [
                    { href: "/services", label: "Services", icon: Globe, count: "services" },
                    { href: "/ingresses", label: "Ingresses", icon: ArrowLeftRight, count: "ingresses" },
                    { href: "/gateway-api", label: "Gateway API", icon: Waypoints },
                    { href: "/load-balancers", label: "Load Balancers", icon: Cable, count: "loadbalancers" },
                ],
            },
            {
                title: "Endpoints & Policy",
                pages: [
                    { href: "/endpoints", label: "Endpoints", icon: Plug, count: "endpoints" },
                    { href: "/endpoint-slices", label: "EndpointSlices", icon: Layers },
                    { href: "/network-policies", label: "Network Policies", icon: Shield, count: "networkpolicies" },
                ],
            },
        ],
    },
    {
        id: "storage",
        label: "Storage",
        icon: Disc,
        groups: [
            {
                title: "Volumes",
                pages: [
                    { href: "/persistent-volume-claims", label: "Volume Claims", icon: Disc, count: "persistentvolumeclaims" },
                    { href: "/persistent-volumes", label: "Persistent Volumes", icon: HardDrive, count: "persistentvolumes" },
                    { href: "/volume-attachments", label: "Volume Attachments", icon: Cable },
                ],
            },
            {
                title: "Classes & Drivers",
                pages: [
                    { href: "/storage-classes", label: "Storage Classes", icon: Layers, count: "storageclasses" },
                    { href: "/csi-drivers", label: "CSI Drivers", icon: Puzzle },
                ],
            },
        ],
    },
    {
        id: "operations",
        label: "Operations",
        icon: Siren,
        groups: [
            {
                title: "Incidents",
                pages: [
                    { href: "/incidents", label: "Incidents", icon: AlertTriangle, count: "incidents", alert: true },
                    { href: "/timeline", label: "Incident Timeline", icon: History },
                    { href: "/investigations", label: "Investigations", icon: Microscope },
                    { href: "/troubleshooting", label: "Troubleshooting", icon: Stethoscope, count: "problempods", alert: true },
                    { href: "/risks", label: "Risk Scanner", icon: ShieldAlert, count: "risks" },
                    { href: "/anomalies", label: "Anomaly Detection", icon: TrendingUp },
                ],
            },
            {
                title: "Recovery",
                pages: [
                    { href: "/policies", label: "Safety Policies", icon: ShieldCheck },
                    { href: "/remediation", label: "Remediation", icon: Wrench },
                    { href: "/night-guardian", label: "Night Guardian", icon: Moon },
                    { href: "/chaos", label: "Chaos Testing", icon: Zap },
                ],
            },
            {
                title: "On-call",
                pages: [
                    { href: "/briefing", label: "Morning Briefing", icon: Video },
                    { href: "/integrations", label: "Escalation & Integrations", icon: PlugZap },
                ],
            },
        ],
    },
    {
        id: "observability",
        label: "Observability",
        icon: Activity,
        groups: [
            {
                title: "Telemetry",
                pages: [
                    { href: "/metrics", label: "Metrics", icon: Activity },
                    { href: "/logs", label: "Logs & Events", icon: ScrollText },
                    { href: "/traces", label: "Traces", icon: Route },
                ],
            },
            {
                title: "Alerting",
                pages: [
                    { href: "/alert-rules", label: "Alert Rules", icon: BellRing },
                ],
            },
        ],
    },
    {
        id: "intelligence",
        label: "Intelligence",
        icon: MessageSquare,
        groups: [
            {
                title: "AI",
                pages: [
                    { href: "/ai", label: "AI SRE Chat", icon: MessageSquare },
                ],
            },
            {
                title: "Knowledge",
                pages: [
                    { href: "/reports", label: "Postmortems", icon: FileText },
                    { href: "/knowledge", label: "Knowledge Base", icon: BookOpen },
                ],
            },
        ],
    },
    {
        id: "delivery",
        label: "Delivery",
        icon: Ship,
        groups: [
            {
                title: "Helm & GitOps",
                pages: [
                    { href: "/helm", label: "Helm Releases", icon: Ship },
                ],
            },
        ],
    },
    {
        id: "optimization",
        label: "Optimization",
        icon: DollarSign,
        groups: [
            {
                title: "Cost & Capacity",
                pages: [
                    { href: "/cost", label: "Cost", icon: DollarSign },
                ],
            },
        ],
    },
    {
        id: "platform",
        label: "Platform",
        icon: Settings,
        groups: [
            {
                title: "Platform",
                pages: [
                    { href: "/models", label: "AI Models", icon: Cpu },
                    { href: "/settings", label: "General Settings", icon: Settings },
                    { href: "/cli", label: "CLI", icon: Terminal },
                ],
            },
            {
                title: "Access",
                pages: [
                    { href: "/admin/users", label: "Users", icon: User, adminOnly: true },
                    { href: "/audit", label: "Audit Log", icon: ClipboardList },
                ],
            },
        ],
    },
];

/** Bottom of the rail. Kept empty so no page is linked twice. */
export const RAIL_FOOTER: { href: string; label: string; icon: LucideIcon }[] = [];

/** Which section owns a pathname (longest matching href wins). */
export function sectionFor(pathname: string): NavSection {
    let best: { section: NavSection; len: number } | null = null;
    for (const section of NAV_SECTIONS) {
        for (const group of section.groups) {
            for (const page of group.pages) {
                const hit = page.href === "/" ? pathname === "/" : pathname === page.href || pathname.startsWith(page.href + "/");
                if (hit && (!best || page.href.length > best.len || (page.href.length === best.len && section.id === "fleet"))) best = { section, len: page.href.length };
            }
        }
    }
    return best?.section ?? NAV_SECTIONS[0];
}

export function isActive(pathname: string, href: string): boolean {
    return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/");
}

/** All pages, flattened (used for titles and checks). */
export const ALL_PAGES: NavPage[] = NAV_SECTIONS.flatMap(s => s.groups.flatMap(g => g.pages));
