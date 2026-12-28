# Tagent — Recommended Technology Stack and Microservices

> **Incidents happen. Tagent handles them.**

**Status:** Proposed engineering architecture  
**Product:** Open-source autonomous AI SRE with native observability and a future managed SaaS edition

## 1. Architecture recommendation

Start with **7 backend microservices, 1 frontend and 1 cluster agent**, for a total of **9 application component types**. Introduce more independently deployable services only when scaling, fault isolation, security boundaries or team ownership justify them.

The enterprise target described below has 19 backend services, 1 frontend and 2 agent types: 22 application component types. Databases, queues, workflow infrastructure, supporting services and replicas are additional deployments; this is not a count of Kubernetes pods.

Tagent must provide integrated native monitoring. No customer needs to install Prometheus, Grafana, EFK, Datadog, Loki or Jaeger separately. Tagent can use embedded libraries, compatible protocols and internal data stores without depending on a standalone observability product.

## 2. Recommended technology stack

| Layer | Technology | Purpose |
|---|---|---|
| Backend | Go | Efficient services, connectors and concurrent workflows |
| AI backend | Python, FastAPI | Model abstraction and AI orchestration |
| Frontend | Next.js, React, TypeScript | Unified native dashboard |
| UI | Tailwind CSS, shadcn/ui | Accessible, consistent interface |
| Multi-agent orchestration | LangGraph | Structured, scoped specialist investigations |
| Kubernetes integration | client-go, controller-runtime | Resource discovery and controlled actions |
| Telemetry collectors | Go | Native metrics, logs, traces and events |
| Network observation | eBPF, optional | Supported and authorised host-level network visibility |
| Application telemetry | Tagent SDK, OpenTelemetry-compatible protocols | Custom metrics and instrumented traces; no external collector required |
| Telemetry storage | ClickHouse | Native metrics, log, trace and event analytics |
| Operational database | PostgreSQL | Fleet, incident, policy and audit metadata |
| Semantic retrieval | pgvector | Validated historical incident retrieval |
| Cache | Redis, optional initially | Caching and short-lived application state |
| Event streaming | NATS JetStream | Durable asynchronous signals |
| Workflow engine | Temporal | Durable investigations, escalation timers and actions |
| Internal communication | gRPC | Typed service and agent communication |
| Public API | REST | UI and CLI access |
| Live UI updates | WebSocket | Fleet and incident state updates |
| Policy evaluation | Open Policy Agent (OPA) | Deterministic authorisation of actions |
| Local inference | Ollama, vLLM | Customer-controlled AI models |
| Cloud inference | OpenAI, Claude, Gemini, Amazon Bedrock | Optional approved cloud model endpoints |
| Phone calls | Twilio or Exotel | On-call voice escalation |
| Voice meetings | STT, TTS, WebRTC | Real-time AI SRE conversations and optional avatar |
| Identity | OIDC, JWT, Kubernetes RBAC | Authentication and scoped permissions |
| Packaging | Docker, Helm | Versioned installations |
| Deployment | Kubernetes | Self-hosted and managed control planes |
| CI/CD | GitHub Actions | Build, test, scan, sign and publish releases |
| Infrastructure provisioning | Terraform, optional | Infrastructure-as-code where needed |
| Secrets | Encrypted Kubernetes Secrets or Vault | Scoped credentials and rotation |
| Archives | S3-compatible object storage | Optional long-term telemetry and incident archives |
| Testing | Go testing, Pytest, Vitest, Playwright | Functional, integration and UI validation |

Final engine selection, versions and licences require implementation and workload benchmarks. The orchestration and storage dependencies should be bundled or managed by Tagent; do not require customers to install separate observability stacks. Local model serving may be deployed separately by a customer, and cloud inference and telephony are configurable integrations.

## 3. Initial architecture: nine application components

| No. | Component | Language | Responsibility |
|---|---|---|---|
| 1 | api-gateway | Go | Authentication, API routing, registration, fleet and administrative APIs |
| 2 | telemetry-ingestion | Go | Batch reception, validation, redaction, normalisation, storage |
| 3 | observability-engine | Go | Metrics/log/trace queries, native dashboards, health rules, SLOs, synthetics |
| 4 | incident-engine | Go | Alert correlation, incident lifecycle, dependency graph, blast-radius calculation |
| 5 | ai-engine | Python | Four investigators, principal agent, model gateway and operational knowledge |
| 6 | remediation-engine | Go | Deterministic policy, approvals, bounded runbooks, verification and audit |
| 7 | notification-engine | Go | Delivery, on-call schedules, phone calls and escalation |
| 8 | web | TypeScript | Next.js dashboard, native explorers, incident workspace and AI meeting UI |
| 9 | tagent-agent | Go | Cluster discovery, telemetry collection, diagnostics and authorised local execution |

### Recommended data and control flow

```mermaid
flowchart TD
    UI[Tagent Web Dashboard] <--> API[API Gateway]
    API <--> OBS[Observability Engine]
    API <--> INC[Incident Engine]
    API <--> AI[AI Engine]
    API <--> REM[Remediation Engine]
    API <--> NTF[Notification Engine]
    AG[Tagent Agent] -->|Authenticated telemetry| ING[Telemetry Ingestion]
    ING --> CH[(ClickHouse)]
    ING --> BUS[NATS JetStream]
    OBS --> CH
    OBS -->|Alert and health events| BUS
    BUS --> INC
    INC --> PG[(PostgreSQL)]
    INC --> AI
    AI --> PG
    AI -->|Evidence-backed proposal| REM
    REM -->|Signed authorised action| AG
    REM --> WF[Temporal workflows]
    INC --> NTF
    NTF --> COMM[Slack, email, phone and Teams]
    AG --> K8S[Authorised Kubernetes resources]
    AG --> CLOUD[Authorised cloud and infrastructure connectors]
    API --> CACHE[(Optional Redis cache)]
```

### Component boundaries

- The API gateway validates identity and tenant scope; it must not be the only authorisation layer.
- Ingestion handles data collection, not AI reasoning.
- Observability can evaluate deterministic health rules with AI inference unavailable.
- Incident workflows are durable and preserve source evidence and action receipts.
- AI agents propose diagnostics and fixes; a deterministic policy engine decides whether execution is permitted.
- The local agent validates target identity, policy and authorisation before performing actions.
- Notification and escalation are independent of model response time.

## 4. Native observability

Tagent owns its native collecting, processing, storage, query, dashboard and alerting pipeline. A single-cluster installation includes these capabilities.

```mermaid
flowchart TD
    K[Kubernetes discovery and node metrics] --> COL[Native Tagent collectors]
    L[Container logs and events] --> COL
    A[Tagent SDK and application traces] --> COL
    C[Approved cloud APIs and synthetic probes] --> COL
    COL --> ING[Tagent secure ingestion]
    ING --> BUS[Durable telemetry and event stream]
    BUS --> M[Metrics storage]
    BUS --> LOG[Log storage]
    BUS --> T[Trace storage]
    BUS --> EV[Event storage]
    M --> Q[Native Tagent query and rule engine]
    LOG --> Q
    T --> Q
    EV --> Q
    Q --> DASH[Unified native dashboard]
    Q --> I[Incident detection and correlation]
```

ClickHouse is the proposed common starting engine for high-volume telemetry. Partition data by tenant and time, use suitable ordering keys, retention policies and quotas, benchmark latency, and avoid collecting high-cardinality or sensitive fields indiscriminately. Full distributed traces and application-specific measurements require instrumentation or another supported source; automatic resource discovery does not guarantee every signal is available. Host-level eBPF is optional and restricted to suitable platforms.

## 5. AI engine and internal agents

Keep the specialist investigation agents as independent workers or modules inside the AI Engine initially. They do not need separate deployed microservices just because the system is multi-agent.

| Agent | Investigation scope |
|---|---|
| Kubernetes SRE | Workloads, nodes, scheduling, events and resource health |
| Application SRE | Logs, metrics, traces, application dependencies and user impact |
| Cloud and Network SRE | Cloud inventory, connectivity, DNS, databases and other approved dependencies |
| Deployment SRE | Kubernetes revisions, release changes, GitOps, CI/CD and configuration |
| Principal AI SRE | Compare evidence, assess uncertainty, select a remediation proposal or escalate |

```mermaid
flowchart TD
    A[AI Orchestrator] --> B[Kubernetes SRE Agent]
    A --> C[Application SRE Agent]
    A --> D[Cloud and Network SRE Agent]
    A --> E[Deployment SRE Agent]
    B --> F[Principal AI SRE]
    C --> F
    D --> F
    E --> F
    F --> G{Deterministic policy}
    G -->|Allowed| H[Bounded remediation]
    G -->|Approval required| I[Authenticated approval]
    G -->|Blocked or uncertain| J[Escalation]
    I --> H
    H --> K[Recovery verification]
    K --> L[Incident documentation and knowledge]
```

Read-only diagnostic tools should be scoped to each incident. No model receives unrestricted cluster-admin, shell, cloud credentials or direct execution permission.

## 6. Enterprise target: 22 application components

Split the core components into smaller services when independent scaling, security isolation or ownership makes that beneficial.

| No. | Service | Language | Responsibility |
|---|---|---|---|
| 1 | api-gateway | Go | API entry point and routing |
| 2 | identity-service | Go | Identity, sessions, access control |
| 3 | fleet-management | Go | Cluster registration and fleet management |
| 4 | infrastructure-discovery | Go | Cloud and cluster resource inventory |
| 5 | telemetry-ingestion | Go | Collect, validate and route signals |
| 6 | metrics-service | Go | Metrics queries and aggregation |
| 7 | logs-service | Go | Log indexing and search API |
| 8 | traces-service | Go | Distributed trace exploration |
| 9 | alerting-service | Go | Deterministic rules, firing and recovery |
| 10 | topology-engine | Go | Logical services, dependencies and impact |
| 11 | incident-engine | Go | Correlation, severity and incident state |
| 12 | ai-orchestrator | Python | Multi-agent investigation and principal SRE |
| 13 | model-gateway | Python | Local/cloud model routing and inference policy |
| 14 | knowledge-engine | Python | Validated incident history and retrieval |
| 15 | policy-approval-service | Go | Policy, approval and action authorisation |
| 16 | remediation-engine | Go | Safe execution and recovery verification |
| 17 | notification-oncall | Go | Communication, scheduling and escalation |
| 18 | voice-meeting-service | Python | Voice interaction, AI meeting and optional avatar |
| 19 | tenant-billing-service | Go | Managed SaaS tenants, metering and billing |
| 20 | web | TypeScript | Unified dashboard and administration |
| 21 | cluster-agent | Go | Kubernetes-local telemetry, discovery and executor |
| 22 | host-collector | Go, with platform-specific adapters | VM and supported on-prem host telemetry |

Total: **19 backend microservices + 1 frontend + 2 agent types = 22 application component types.** Agent replicas are installed in the required customer environments, not once globally.

## 7. Data storage responsibilities

| Data | Primary storage |
|---|---|
| Metrics samples and distributions | ClickHouse |
| Log records | ClickHouse |
| Distributed spans | ClickHouse |
| Kubernetes events and telemetry change history | ClickHouse |
| Inventory and logical service relationships | PostgreSQL |
| Incidents, investigations and runbook records | PostgreSQL |
| Users, tenants, policies, approvals | PostgreSQL |
| Historical incident embeddings | pgvector |
| Short-lived cache | Redis (optional) |
| Durable events | NATS JetStream |
| Durable workflow state | Temporal with its supported persistent backend |
| Archived telemetry and report artifacts | Object storage |

PostgreSQL stores service relationships in the initial version; a dedicated graph database can be evaluated later. Telemetry retention, indexing and resource quotas must be configurable and tenant-scoped. Durability and backup requirements vary by installation profile.

## 8. Deployment profiles

| Profile | Deployment |
|---|---|
| Local development | Small single-cluster installation, minimal retention and model endpoint chosen by the developer |
| Self-hosted fleet | Central Tagent control plane plus remote Kubernetes and infrastructure agents |
| Private enterprise | Restricted connectivity, customer-controlled storage, inference, RBAC and retention |
| Managed SaaS | Tenant-isolated managed control plane with authenticated outbound connectors |

The Helm installation should package the essential components and support external customer-managed storage only as an optional advanced configuration. Use measured resource requirements for each profile. Agent deployments on private clusters must not require exposing Kubernetes APIs publicly.

## 9. Repository structure

```text
backend
├── services/
│   ├── api-gateway/
│   ├── telemetry-ingestion/
│   ├── observability-engine/
│   ├── incident-engine/
│   ├── ai-engine/
│   │   ├── agents/
│   │   │   ├── kubernetes/
│   │   │   ├── application/
│   │   │   ├── cloud-network/
│   │   │   ├── deployment/
│   │   │   └── principal/
│   │   ├── models/
│   │   └── knowledge/
│   ├── remediation-engine/
│   └── notification-engine/
├── agents/
│   ├── cluster-agent/
│   └── host-agent/
├── web/
├── sdk/
├── protocols/
├── policies/
├── runbooks/
├── charts/
│   ├── tagent/
│   └── tagent-agent/
├── tests/
├── docs/
│   ├── vision.md
│   ├── architecture.md
│   ├── roadmap.md
│   └── technology-stack.md
└── .github/
    └── workflows/
```

## 10. Engineering priorities

1. Build a native monitoring system that can operate independently of AI and external observability products.
2. Deliver a small, understandable, self-contained installation before splitting into more services.
3. Verify data quality, query performance, and collection overhead with a synthetic application.
4. Implement evidence-backed multi-agent investigations.
5. Authorise actions through deterministic policies and validate recovery against real service indicators.
6. Add reliable on-call escalation and multi-cluster registration.
7. Expand to enterprise SaaS and additional independently deployable services only after their need is demonstrated.

The service counts, storage technology and technology choices are design recommendations, not confirmed implementation history. Validate security, licensing, resource usage and reliability before production release.
