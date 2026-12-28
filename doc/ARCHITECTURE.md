# Tagent — Software & Enterprise Architectures

> **Incidents happen. Tagent handles them.**

**Status:** Proposed architecture for the new Tagent product vision  
**Product:** Open-source autonomous AI SRE with native observability and a future managed SaaS edition  
**Related documents:** [Product vision](vision.md) · [Technology stack](technology-stack.md) · [Roadmap](roadmap.md)

## Table of contents

1. [Architecture objectives](#1-architecture-objectives)
2. [Master enterprise architecture](#2-master-enterprise-architecture)
3. [MVP microservices architecture](#3-mvp-microservices-architecture)
4. [Enterprise microservices architecture](#4-enterprise-microservices-architecture)
5. [Kubernetes installation architecture](#5-kubernetes-installation-architecture)
6. [Multi-cloud and hybrid fleet architecture](#6-multi-cloud-and-hybrid-fleet-architecture)
7. [Native observability architecture](#7-native-observability-architecture)
8. [Data and event architecture](#8-data-and-event-architecture)
9. [Service topology and blast radius](#9-service-topology-and-blast-radius)
10. [Multi-agent investigation architecture](#10-multi-agent-investigation-architecture)
11. [AI model gateway](#11-ai-model-gateway)
12. [Incident and remediation architecture](#12-incident-and-remediation-architecture)
13. [Night Guardian and escalation architecture](#13-night-guardian-and-escalation-architecture)
14. [Incident memory and AI meetings](#14-incident-memory-and-ai-meetings)
15. [Security and data protection](#15-security-and-data-protection)
16. [Managed SaaS architecture](#16-managed-saas-architecture)
17. [High availability and disaster recovery](#17-high-availability-and-disaster-recovery)
18. [API and event contracts](#18-api-and-event-contracts)
19. [Deployment and release architecture](#19-deployment-and-release-architecture)
20. [Architecture validation](#20-architecture-validation)

## 1. Architecture objectives

Tagent is designed to take over eligible routine SRE operations, from monitoring to verified incident resolution. It should adapt to single-cluster startups, large multinational companies, multiple clouds and on-premises infrastructure.

The architecture is divided into three planes:

- **Observation plane:** Native collectors, resource discovery, telemetry ingestion, query, monitoring rules, service topology and incident detection.
- **Intelligence plane:** Incident correlation, specialist AI investigation agents, principal AI SRE, model gateway, knowledge and action planning.
- **Execution plane:** Deterministic policy evaluation, authenticated approvals, durable action workflows, local agents, verification and on-call escalation.

Tagent includes its own monitoring and observability capabilities. It must not require Prometheus, Grafana, Datadog, EFK, Loki or Jaeger to be installed. Internal storage engines, reusable libraries and standard telemetry protocols are permitted.

All diagrams, components, API names and deployment examples are proposed designs. They do not represent verified deployed features.

## 2. Master enterprise architecture

A customer's application infrastructure remains independent of Tagent. Tagent observes application and infrastructure signals and sends signed authorised actions over management connections. Customer traffic does not pass through Tagent.

```mermaid
flowchart TB
    USERS[Customers: mobile and web] --> EDGE[Global DNS, CDN, WAF and traffic management]
    EDGE --> EA[Regional ingress]
    EDGE --> EB[Regional ingress]
    EDGE --> EC[Regional ingress]
    EDGE --> ED[Private ingress]
    subgraph AWS[AWS]
        EA --> EKS[Amazon EKS]
        EKS --> AS[Microservices and VMs]
        AS --> AD[Databases, cache and messaging]
        TA[Tagent Agent]
    end
    subgraph AZURE[Azure]
        EB --> AKS[Azure AKS]
        AKS --> BS[Microservices and VMs]
        BS --> BD[Databases, cache and messaging]
        TB[Tagent Agent]
    end
    subgraph GCP[Google Cloud]
        EC --> GKE[Google GKE]
        GKE --> CS[Microservices and VMs]
        CS --> CD[Databases, cache and messaging]
        TC[Tagent Agent]
    end
    subgraph PRIVATE[On-premises]
        ED --> PK[Private Kubernetes or OpenShift]
        PK --> PS[Applications and legacy hosts]
        TD[Tagent Agent and host connector]
    end
    AS <-->|Authorised private service traffic| BS
    BS <-->|Authorised private service traffic| CS
    AS -. telemetry .-> TA
    AD -. health .-> TA
    BS -. telemetry .-> TB
    BD -. health .-> TB
    CS -. telemetry .-> TC
    CD -. health .-> TC
    PS -. telemetry .-> TD
    TA <-->|Outbound authenticated connection| CP[Tagent Central Control Plane]
    TB <--> CP
    TC <--> CP
    TD <--> CP
    CP --> O[Native observability]
    CP --> AI[AI SRE intelligence]
    CP --> R[Remediation and verification]
    CP --> U[Dashboard, CLI and AI meetings]
    CP --> N[Slack, email, phone and on-call]
```

This is a reference design for multi-cloud organisations, not a verified internal architecture of Flipkart or Amazon.

## 3. MVP microservices architecture

The initial architecture comprises **7 backend microservices, 1 frontend and 1 cluster agent**, totalling nine application component types. Supporting infrastructure such as databases, queues and workflow engines is not included in this count.

| Component | Technology | Ownership |
|---|---|---|
| api-gateway | Go | Public API, authentication, fleet registration and administration |
| telemetry-ingestion | Go | Native signal reception, validation, normalisation, buffering and storage |
| observability-engine | Go | Native query, rules, SLOs, synthetics and operational health |
| incident-engine | Go | Alert correlation, incidents, service graph, blast radius |
| ai-engine | Python / FastAPI / LangGraph | Specialist investigations, principal agent, model gateway and knowledge |
| remediation-engine | Go | Policies, approvals, runbooks, execution and verification |
| notification-engine | Go | On-call schedules, telephone, Slack, email and escalation |
| web | Next.js / TypeScript | Native dashboard, AI workspace, configuration |
| tagent-agent | Go / client-go | Cluster discovery, local telemetry, diagnostics and authorised execution |

```mermaid
flowchart TD
    WEB[Web UI] --> API[API Gateway]
    CLI[CLI] --> API
    API --> OBS[Observability Engine]
    API --> INC[Incident Engine]
    API --> AI[AI Engine]
    API --> REM[Remediation Engine]
    API --> NOTIF[Notification Engine]
    AG[Tagent Agent] --> ING[Telemetry Ingestion]
    ING --> CH[(ClickHouse)]
    ING --> EVENTS[NATS JetStream]
    OBS --> CH
    OBS --> EVENTS
    EVENTS --> INC
    INC --> PG[(PostgreSQL)]
    INC --> AI
    AI --> PG
    AI -->|Structured remediation proposal| REM
    REM --> POL[OPA policy evaluation]
    REM --> WF[Temporal workflows]
    REM -->|Signed bounded action| AG
    INC --> NOTIF
    NOTIF --> CHANNELS[Communication channels]
    API --> CACHE[(Optional Redis cache)]
```

AI investigators are independent workers within the AI Engine initially. The API gateway is not the sole security boundary; downstream services enforce tenant scope and permissions. Components can be replicated independently as load increases.

## 4. Enterprise microservices architecture

The proposed target is **19 backend services, 1 web frontend and 2 agent types**. Split only where independent scaling, fault isolation, security or team ownership justifies it. This is not a count of pods.

| Group | Independently deployable components |
|---|---|
| Access and fleet | api-gateway, identity-service, fleet-management, infrastructure-discovery |
| Native observability | telemetry-ingestion, metrics-service, logs-service, traces-service, alerting-service |
| Intelligence | topology-engine, incident-engine, ai-orchestrator, model-gateway, knowledge-engine |
| Execution | policy-approval-service, remediation-engine |
| Communication and SaaS | notification-oncall, voice-meeting-service, tenant-billing-service |
| User interface and agents | web, cluster-agent, host-collector |

```mermaid
flowchart TD
    UI[Web and CLI] --> API[API Gateway]
    API --> ID[Identity and tenancy]
    API --> FLEET[Fleet and discovery]
    API --> OBS[Native metrics, logs, traces and alerting]
    API --> INC[Topology and incidents]
    API --> AP[Policy and approvals]
    API --> VOICE[Voice meeting]
    API --> BILL[Tenant and billing]
    AG[Cluster Agent and Host Collector] --> ING[Telemetry Ingestion]
    ING --> OBS
    OBS --> INC
    FLEET --> INC
    INC --> ORCH[AI Orchestrator]
    ORCH --> MG[Model Gateway]
    ORCH --> KNOW[Knowledge Engine]
    ORCH --> AP
    AP --> EXEC[Remediation Engine]
    EXEC --> AG
    EXEC --> INC
    INC --> NOTIF[Notification and On-Call]
    VOICE --> KNOW
```

## 5. Kubernetes installation architecture

### 5.1 Single-cluster open-source installation

The customer's workload namespaces remain separate from the Tagent namespace. The proposed all-in-one Helm chart deploys the control plane, native telemetry infrastructure and local agent. An optional node DaemonSet enables host-level collection when the cluster permits it.

```mermaid
flowchart TB
    subgraph K8S[Customer Kubernetes cluster]
        subgraph APP[Application namespaces]
            FRONT[Frontend]
            APIAPP[Backend microservices]
            DATA[Application data services]
            FRONT --> APIAPP --> DATA
        end
        subgraph SYS[tagent-system namespace]
            AG[Tagent connector Deployment]
            DS[Optional node collector DaemonSet]
            CP[Tagent control-plane services]
            DB[(ClickHouse and PostgreSQL)]
            BUS[NATS JetStream and Temporal]
            MODEL[Optional local model endpoint]
            AG --> CP
            DS --> AG
            CP --> DB
            CP --> BUS
            CP --> MODEL
        end
        KAPI[Kubernetes API server]
        AG <-->|Scoped resource access| KAPI
        APP -. telemetry .-> AG
    end
    OP[Engineer] -->|Authenticated access| CP
```

### 5.2 Proposed installation interface

These are proposed chart names, not a published installation guarantee.

```bash
helm upgrade --install tagent tagent/control-plane \
  --namespace tagent-system --create-namespace

helm upgrade --install tagent-agent tagent/agent \
  --namespace tagent-system --create-namespace
```

The all-in-one profile can include the agent as a chart dependency or compose both charts. Enrollment credentials must be passed securely, not through exposed command-line secrets.

Use Deployment resources for stateless control-plane services, StatefulSets or suitable managed equivalents for persistent infrastructure, PVCs for retained data, and per-component service accounts. Scope node collectors, host access and optional eBPF capabilities separately.

### 5.3 Multi-cluster registration

```mermaid
sequenceDiagram
    participant Admin as Customer administrator
    participant CP as Tagent Control Plane
    participant A as Cluster Agent
    participant K as Kubernetes API
    Admin->>CP: Create scoped enrollment token
    Admin->>A: Install Helm chart with secure enrollment secret
    A->>CP: Exchange short-lived enrollment proof
    CP-->>A: Issued renewable agent identity
    A->>K: Discover authorised resources
    K-->>A: Inventory and watch events
    A->>CP: Inventory snapshot and heartbeat
    CP-->>Admin: Cluster registered and coverage displayed
```

Each connector has its own identity, cluster ID, permission scope, capabilities and version. Disconnected means unavailable telemetry, not proof that the application is down. Re-enrollment, revocation, certificate renewal and upgrade must be supported.

## 6. Multi-cloud and hybrid fleet architecture

A company may run one application in a single cluster, repeat the same microservices across multiple clouds, split workloads across cloud providers, or maintain a standby region for disaster recovery. Tagent supports every authorised placement pattern.

| Environment | Kubernetes / runtime | Additional connectors |
|---|---|---|
| AWS | EKS, ECS, EC2 | VPC, load balancer, RDS, cache, queues, authorised cloud health APIs |
| Azure | AKS, VMs, Container Apps | VNet, SQL, storage, messaging and resource APIs |
| GCP | GKE, Compute Engine, Cloud Run | VPC, Cloud SQL, Pub/Sub and resource APIs |
| Private infrastructure | OpenShift, kubeadm, RKE2, bare metal | Host agent, private network and approved services |
| Hybrid / multi-region | Any combination | Cross-cluster service dependencies and connectivity probes |

Three networking paths must be distinguished:

1. **Customer traffic:** Global DNS/CDN/WAF and regional load balancers route requests to applications.
2. **Service traffic:** Authorised private routes, DNS, API gateways, service mesh or asynchronous event streams connect cloud workloads.
3. **Tagent management:** Encrypted outbound connector sessions carry operational signals, queries and signed scoped actions.

Customers may use IPsec VPN, dedicated interconnect connectivity or approved private transit infrastructure for service traffic. Tagent does not require a full mesh of networks merely to register separate clusters; outbound agent connectivity is sufficient for central management. Cloud resources outside the cluster require explicit cloud or host permissions.

```mermaid
flowchart LR
    CP[One Tagent Control Plane]
    CP <-->|mTLS| A[Tagent Agent: EKS]
    CP <-->|mTLS| B[Tagent Agent: AKS]
    CP <-->|mTLS| C[Tagent Agent: GKE]
    CP <-->|mTLS| D[Tagent Agent: private cluster]
    CP <-->|Secure connector| E[Host collector: VMs]
    CP <-->|Scoped cloud identity| F[Cloud resource connectors]
    A --> AW[AWS workloads]
    B --> AZ[Azure workloads]
    C --> GC[GCP workloads]
    D --> PR[Private workloads]
    AW <-->|Existing private service traffic| AZ
    AZ <-->|Existing private service traffic| GC
```

Tagent's hierarchy includes tenant, cloud account, region, environment, cluster, namespace, resource UID and logical service. A single logical service can map to several deployments across regions and clouds. Track ownership, criticality and access separately.

## 7. Native observability architecture

Native observability is a central product subsystem, not an external integration layer.

```mermaid
flowchart TD
    K[Kubernetes discovery and events] --> COL[Native Tagent Collectors]
    H[Node and host counters] --> COL
    L[Container logs] --> COL
    A[Application SDK metrics and traces] --> COL
    S[Native synthetic probes] --> COL
    C[Authorised cloud resource API signals] --> COL
    COL --> NORM[Redaction, batching and local buffering]
    NORM --> ING[Authenticated ingestion]
    ING --> BUS[Durable signal processing]
    BUS --> M[(Metrics tables)]
    BUS --> LG[(Log tables)]
    BUS --> TR[(Trace tables)]
    BUS --> EV[(Event tables)]
    M --> Q[Native query engine]
    LG --> Q
    TR --> Q
    EV --> Q
    Q --> DASH[Native dashboards and explorers]
    Q --> RULE[Rules, anomalies and SLO evaluation]
    RULE --> COR[Incident correlation]
```

### Collection

| Signal | Proposed native collection |
|---|---|
| Kubernetes inventory and events | Kubernetes list/watch APIs with scoped identities |
| Node and container metrics | Supported kubelet/cAdvisor endpoints, host counters and resource interfaces |
| Container logs | Authorised CRI log collection or Kubernetes log streams |
| Application metrics | Tagent instrumentation SDK or compatible ingestion protocol |
| Distributed traces | Application instrumentation and trace-context propagation |
| Network signals | Synthetic probes, resource APIs and optional eBPF on supported hosts |
| Cloud services | Authenticated resource, metric, audit and health APIs where exposed |

No separate Prometheus server or OpenTelemetry Collector is required by the design. A compatible telemetry protocol is not an external monitoring dependency. Some business metrics, request-level traces and managed-service internals need explicit instrumentation or provider permissions. The dashboard reports missing, stale, restricted or unsupported coverage.

### Native processing and query

- Validate schemas, timestamps, signal type and tenant scope.
- Attach resource, service, cluster, cloud, region and release identities.
- Redact secrets and unnecessary personal data before transmission or model use.
- Batch, compress, deduplicate and manage local buffering with backpressure.
- Prevent excessive metric-label cardinality and bound log/trace query scans.
- Support rate, count, aggregation, histogram percentiles, time buckets and filtering.
- Detect missing data separately from normal zero values.
- Show metrics, logs, traces, topology, synthetic probes, timelines, changes and incident evidence in Tagent's own UI.

Deterministic rules, maintenance windows, deduplication and SLO burn alerts operate without an LLM.

## 8. Data and event architecture

The recommended internal storage design uses ClickHouse for high-volume telemetry, PostgreSQL for transactional state and pgvector for reviewed incident knowledge. NATS JetStream distributes durable asynchronous events. Temporal manages long-running incident, escalation and remediation workflows. Redis is optional for caching and ephemeral state.

```mermaid
flowchart TD
    A[Collectors and connectors] --> B[Secure ingestion and validation]
    B --> N[NATS JetStream]
    N --> W[Ingest workers]
    W --> CH[(ClickHouse: metrics, logs, traces, events)]
    N --> DET[Detection and correlation]
    DET --> PG[(PostgreSQL: incidents, fleet, policy and audits)]
    PG --> V[(pgvector: incident knowledge)]
    CH --> Q[Native query API]
    PG --> Q
    V --> AI[Authorised evidence retrieval]
    DET --> T[Temporal: durable workflows]
    T --> EX[Execution and verification]
    CH --> O[(Optional archive object storage)]
    Q --> UI[Dashboard]
```

| Data domain | Owner / storage |
|---|---|
| Telemetry samples, spans, logs and events | ClickHouse partitions and retention policies |
| Fleet, inventory, service links, users and tenants | PostgreSQL |
| Incident state, proposals, approvals and execution receipts | PostgreSQL |
| Validated knowledge and embeddings | PostgreSQL + pgvector |
| Transient caches | Redis, optional |
| Messages and workflow delivery | NATS JetStream |
| Durable workflow state | Temporal with supported persistent backing |
| Archive and large artifacts | S3-compatible object storage, if configured |

Use separate tenant keys and enforce authorisation at every query. Partition telemetry appropriately, benchmark workloads, and define explicit retention, deletion and aggregation policies. No unlimited collection or retention. Workflow messages use stable event IDs, idempotent consumers, retry/backoff and bounded queues rather than pretending delivery is exactly once.

## 9. Service topology and blast radius

Tagent maintains a time-aware graph of logical services, deployed workloads and dependencies.

```mermaid
flowchart LR
    FRONT[Frontend: EKS] --> ORDER[Checkout: EKS]
    FRONT --> SEARCH[Search: GKE]
    ORDER --> PAYMENT[Payment: AKS]
    ORDER --> DB[(Orders DB)]
    PAYMENT --> PAYDB[(Payment DB)]
    ORDER --> MQ[Event broker]
    MQ --> INVENTORY[Inventory]
    MQ --> NOTIFY[Notifications]
    classDef fail fill:#fee2e2,stroke:#dc2626
    classDef impacted fill:#fef3c7,stroke:#d97706
    class DB fail
    class FRONT,ORDER impacted
```

Each graph edge records origin, observation time, last seen, confidence and direction. Sources include Kubernetes owner relationships, Service selectors, EndpointSlices, gateway routes, traces, network observations, cloud metadata and customer declarations.

The incident engine examines upstream/downstream service health, timing and recent changes. A database failure may impact several services or clusters. The blast-radius report distinguishes actual observed impact from estimated downstream risk. Graph relationships support investigation; they do not establish causality by themselves.

## 10. Multi-agent investigation architecture

Each of the four investigation agents receives a scoped incident snapshot and authorised diagnostic tools. They run independently, produce evidence-linked reports, and never mutate infrastructure.

```mermaid
flowchart TD
    INC[Incident engine] --> ORCH[Durable AI investigation orchestrator]
    ORCH --> K[Kubernetes SRE Agent]
    ORCH --> APP[Application SRE Agent]
    ORCH --> CL[Cloud and Network SRE Agent]
    ORCH --> DEP[Deployment SRE Agent]
    K --> R1[Kubernetes report]
    APP --> R2[Application report]
    CL --> R3[Cloud report]
    DEP --> R4[Deployment report]
    R1 --> P[Principal AI SRE]
    R2 --> P
    R3 --> P
    R4 --> P
    P --> E{Enough evidence?}
    E -->|No| D[Additional scoped diagnostics or escalate]
    D --> P
    E -->|Yes| RCA[Evidence-backed probable root cause]
    RCA --> PLAN[Candidate remediation plan]
    PLAN --> POLICY[Deterministic policy engine]
```

| Investigator | Primary tools |
|---|---|
| Kubernetes | Events, conditions, pod status, scheduling, resources, controller reconciliation |
| Application | Native log search, metrics, spans, synthetic checks, dependency impact |
| Cloud/network | Scoped resource and health queries, DNS, gateway, database and route diagnostics |
| Deployment | Release revisions, GitOps, CI/CD, configuration and recent change evidence |

Each report contains observed facts, evidence IDs and timestamps, hypotheses, alternative causes, uncertainty, missing evidence and candidate actions. The Principal AI SRE reconciles conflicts, verifies hypotheses where possible, and abstains when evidence is insufficient. Agreement among agents is not a substitute for actual evidence.

## 11. AI model gateway

```mermaid
flowchart TD
    A[Four agents and principal SRE] --> R[Scoped retrieval and redaction]
    R --> G[Model Gateway]
    G --> P{Customer model policy}
    P -->|Local| L[Ollama or vLLM]
    P -->|Approved cloud| C[Configured cloud model]
    P -->|Hybrid| H[Explicit routing policy]
    H --> L
    H --> C
    L --> V[Structured output validation]
    C --> V
    V --> A
```

The gateway controls provider endpoints, credentials, model versions, token budgets, context windows, timeouts, retries and permitted data destinations. Local-only mode blocks external inference; hybrid mode cannot silently send sensitive evidence to a cloud model. Store credentials outside prompts and apply tenant-specific redaction and access rules.

Deterministic alerting continues if models are unavailable. Use bounded tool calls and report investigation timeouts to incident management.

## 12. Incident and remediation architecture

### 12.1 Incident state machine

```mermaid
stateDiagram-v2
    [*] --> Detected
    Detected --> Investigating
    Investigating --> Proposed
    Investigating --> Escalated: insufficient evidence
    Proposed --> AwaitingApproval: approval required
    Proposed --> Authorised: conditional automatic
    Proposed --> Escalated: action forbidden
    AwaitingApproval --> Authorised: authenticated approval
    AwaitingApproval --> Escalated: rejected or expired
    Authorised --> Executing
    Executing --> Verifying
    Executing --> Escalated: failed or uncertain
    Verifying --> Resolved: recovery criteria met
    Verifying --> Escalated: recovery failed
    Escalated --> Investigating: new evidence
    Resolved --> [*]
```

### 12.2 Authorisation and execution

```mermaid
sequenceDiagram
    participant AI as Principal AI SRE
    participant R as Remediation Engine
    participant P as Policy Engine
    participant H as Authorised engineer
    participant A as Local Agent
    participant V as Native Observability
    AI->>R: Typed proposal with evidence
    R->>P: Evaluate target, mode, risk and scope
    alt Blocked
        P-->>R: Deny and escalate
    else Approval required
        P-->>R: Approval policy and expiry
        R->>H: Review exact action and risks
        H-->>R: Authenticated approval
    else Pre-authorised action
        P-->>R: Conditional permit
    end
    Note over R,A: Only authorised branch proceeds
    R->>A: Signed, expiring action request
    A->>P: Check scoped policy and action preconditions
    A-->>R: Idempotent execution receipt
    R->>V: Verify application recovery criteria
    V-->>R: Evidence of recovery or failure
```

Three modes: observer (read-only), approval (authorised review), autonomous (eligible pre-approved runbooks only). Automatic actions may include bounded stateless restarts, known compatible rollbacks and permitted scaling. Database promotion, node drains, network policy changes and data operations require elevated safeguards.

An action request includes tenant, target UID and version, action type, parameters, evidence references, policy version, expiry, idempotency key, preconditions, rollback or escalation steps, and a verification contract. Use action locks, rate limits, dry-run, attempt limits, circuit breakers, and emergency disable. Verify actual service/customer health, not just command success. Never permit unrestricted arbitrary shell actions or destructive data deletion by default.

## 13. Night Guardian and escalation architecture

The notification engine is independent of AI model availability. For critical events, initial notifications and investigation begin concurrently.

```mermaid
flowchart TD
    I[Critical incident] --> O[Find on-call owner and policy]
    I --> AI[Parallel investigation]
    O --> N[Slack, email and incident notification]
    O --> C[Call primary engineer]
    C --> A{Explicit acknowledgement?}
    A -->|Yes| U[Update incident owner]
    A -->|No before timeout| S[Call secondary engineer]
    S --> B{Acknowledged?}
    B -->|Yes| U
    B -->|No| M[Next escalation level]
    AI --> R[Evidence-backed RCA]
    R --> N
    R --> P{Remediation authorised?}
    P -->|Yes| E[Execute and verify]
    P -->|No| H[Secure human approval or escalate]
    E --> F[Resolution notification and audit]
    U --> H
```

Persist on-call schedules, time zones, overrides, contact permissions, severity, delivery attempts, acknowledgement state, retries and escalation timers. Twilio or Exotel can serve as configurable telephony adapters. A connected call alone is not an acknowledgement; high-risk approvals need authenticated approval. Suppress unnecessary repeated pages after acknowledgement or verified recovery according to policy. AI must not conceal overnight failures.

## 14. Incident memory and AI meetings

### 14.1 Knowledge engine

```mermaid
flowchart LR
    I[Verified incident report] --> R[Review and redact]
    R --> K[(Knowledge records and pgvector)]
    K --> S[Similar incident retrieval]
    S --> E[Validate against current evidence]
    E --> A[Investigator or runbook proposal]
    A --> P[Policy, execution and verification]
    P --> I
```

Store incident timeline, evidence links, affected services, likely cause and certainty, applied actions, verified outcomes, preventable factors and follow-up tasks. Keep provenance, tenant boundaries, retention and review history. Retrieval suggests prior solutions; it does not automatically retrain models or bypass current authorisation.

### 14.2 Morning AI SRE meeting

```mermaid
sequenceDiagram
    participant E as Engineer
    participant M as Voice and Meeting Service
    participant S as Speech to text
    participant K as Incident and knowledge APIs
    participant A as Model Gateway
    participant T as Text to speech and avatar
    E->>M: Join authenticated SRE meeting
    M->>K: Retrieve overnight incident briefing
    E->>S: Ask a question
    S->>M: Transcribed question
    M->>K: Fetch authorised evidence
    M->>A: Request grounded explanation
    A-->>M: Answer and evidence references
    M->>T: Stream response
    T-->>E: Voice, optional avatar and captions
```

Use WebRTC or equivalent real-time interaction with text-only access. Provide a clear AI identity, recording consent, retention, source references and accessibility. The avatar is optional; voice and meetings are not prerequisites for reliability operations.

## 15. Security and data protection

```mermaid
flowchart TD
    U[Users and teams] --> AUTH[OIDC / authenticated sessions]
    AUTH --> RBAC[Authorisation and tenant scope]
    RBAC --> API[Tagent APIs]
    API --> AUDIT[(Audit records)]
    API --> Q[Scoped query and evidence retrieval]
    Q --> REDACT[Redaction and tenant filtering]
    REDACT --> AI[Approved model]
    AI --> PROP[Typed action proposal]
    PROP --> POLICY[Deterministic policy and approval]
    POLICY --> SIGN[Signed expiring action]
    SIGN --> EXEC[Least-privilege local executor]
    EXEC --> AUDIT
```

- Separate observer, investigator, approver, executor and administrator identities.
- Use narrowly scoped Kubernetes RBAC and cloud workload identities; never require cluster-admin by default.
- Bind agent identity to the enrolled cluster and rotate/revoke credentials.
- Authenticate and encrypt agent transport, service communication and stored sensitive data.
- Enforce tenant isolation in every query and action, not only the gateway.
- Treat logs, application responses, tickets and configuration text as untrusted data; prevent prompt injection from changing policy.
- Scope model providers, redact secrets and enforce approved data residency.
- Sign images, track SBOMs, vulnerability scanning and dependency updates.
- Maintain audit trail for read access where appropriate, proposals, approvals, actions, verification and notifications.

No security or compliance certification is claimed until independently validated.

## 16. Managed SaaS architecture

The commercial edition uses the same native observability and AI core. The customer installs the connector; Tagent operates a managed tenant-isolated control plane. Offer self-hosted and dedicated environments for customers with strict confidentiality requirements.

```mermaid
flowchart TB
    subgraph T1[Customer A]
        A1[EKS connector]
        A2[AKS connector]
    end
    subgraph T2[Customer B]
        B1[GKE connector]
        B2[Private connector]
    end
    subgraph SAAS[Tagent SaaS]
        REG[Regional agent gateways and enrollment]
        IAM[Identity and tenant authorisation]
        IN[Native telemetry ingestion]
        OR[Incident and AI orchestration]
        POL[Policy and action service]
        TA[(Tenant A logical data boundary)]
        TB[(Tenant B logical data boundary)]
        BILL[Usage metering and billing]
        WEB[Managed Web Dashboard]
        REG --> IAM --> IN
        IN --> TA
        IN --> TB
        OR --> TA
        OR --> TB
        IAM --> WEB
        IAM --> POL
        IN --> BILL
    end
    A1 <-->|Tenant A scoped identity| REG
    A2 <--> REG
    B1 <-->|Tenant B scoped identity| REG
    B2 <--> REG
    POL --> REG
    WEB --> OR
```

Data boundaries may be logical or dedicated depending on customer isolation requirements. Each tenant has isolated identity, resource identifiers, query policies, quotas, credential storage, knowledge retrieval and action scope. Regional deployment, retention and managed inference terms must be explicit. Usage metering, subscription and billing are commercial modules, not requirements for the open-source edition.

## 17. High availability and disaster recovery

A production SRE platform cannot rely on a single fragile process. Define independent deployment profiles for local development and enterprise service guarantees.

```mermaid
flowchart TD
    AG[Agents with bounded disk buffer] --> LB[Health-checked control-plane ingress]
    LB --> A[Gateway and ingest replicas: zone A]
    LB --> B[Gateway and ingest replicas: zone B]
    A --> Q[(Replicated durable event stream)]
    B --> Q
    Q --> W[Scaled stateless incident workers]
    W --> T[Durable workflows]
    W --> DB[(Replicated operational data)]
    Q --> CH[(Replicated native telemetry storage)]
    DB --> BK[Verified backups]
    CH --> BK
    BK --> DR[Documented disaster recovery]
```

- Deploy critical services across suitable failure domains with resource requests, health probes, disruption budgets and anti-affinity.
- Use durable queues, workflow state, fencing, idempotency and execution receipts. After a timeout, query authoritative action state rather than blindly retrying.
- Maintain bounded local buffers during control-plane failure. Display backlog, dropped data and stale status.
- Prevent unattended mutations during disconnection unless explicitly pre-authorised and protected by safe leases/fencing.
- Continue native detection and notifications during model outages when dependencies remain healthy.
- Monitor Tagent's own availability, ingestion lag, queue depth, agent heartbeats, model errors, notification delivery and storage capacity.
- Use an independent health check for failure of the entire Tagent control plane.
- Test backup restore, failover, rolling upgrades, version compatibility and disaster-recovery procedures. State RTO/RPO only after validation.

## 18. API and event contracts

The following is a proposed API surface, not a published or final contract.

| Method | Endpoint | Purpose |
|---|---|---|
| POST | /v1/agents/enroll | Exchange approved enrollment proof |
| POST | /v1/telemetry/batch | Authenticated batch ingestion |
| GET | /v1/fleet/clusters | Authorised fleet inventory |
| GET | /v1/services/{id}/topology | Dependency graph and evidence |
| POST | /v1/query/metrics | Bounded native metric query |
| POST | /v1/query/logs | Bounded native log query |
| GET | /v1/traces/{id} | Authorised span tree |
| GET | /v1/incidents/{id} | Incident, reports, evidence and status |
| POST | /v1/incidents/{id}/proposals | Submit structured action proposal |
| POST | /v1/proposals/{id}/approve | Secure approval bound to exact action |
| POST | /v1/actions/{id}/receipts | Idempotent execution outcome |
| POST | /v1/oncall/acknowledge | Authenticated incident acknowledgement |

### Common event envelope (illustrative)

```json
{
  "event_id": "evt_example",
  "schema_version": 1,
  "event_type": "incident.detected",
  "tenant_id": "tenant_example",
  "cluster_id": "cluster_example",
  "resource_uid": "resource_example",
  "occurred_at": "2026-01-01T03:00:00Z",
  "correlation_id": "inc_example",
  "source": "incident-engine",
  "evidence_ids": ["evidence_example"]
}
```

Proposed event families include resource.discovered, telemetry.accepted, alert.firing, incident.detected, investigation.completed, remediation.proposed, action.authorised, action.executed, recovery.verified and notification.delivered. Consumers must enforce identity, tenant scope, schema version, idempotency and ordering requirements. Timestamps and example IDs are illustrative.

Separate read-only evidence APIs from mutable action APIs. Protect raw data with query windows, rate limits, pagination, resource limits and access logs.

## 19. Deployment and release architecture

```mermaid
flowchart LR
    DEV[Developer commit] --> CI[GitHub Actions]
    CI --> TEST[Tests, lint and security scans]
    TEST --> BUILD[Build and sign images and Helm artifacts]
    BUILD --> REG[Container and Helm registry]
    REG --> STAGE[Staging installation]
    STAGE --> GATE[Functional, safety and upgrade validation]
    GATE --> REL[Versioned release]
    REL --> CAN[Canary upgrade cohort]
    CAN --> PROD[Customer fleet or SaaS production]
```

Recommended repository organisation:

```text
tagent/
├── services/                  # Seven initial backend services
├── agents/
│   ├── cluster-agent/
│   └── host-agent/            # Later infrastructure expansion
├── web/
├── sdk/
├── protocols/
├── policies/
├── runbooks/
├── charts/
│   ├── control-plane/
│   └── agent/
├── tests/
├── docs/
│   ├── vision.md
│   ├── architecture.md
│   ├── roadmap.md
│   └── technology-stack.md
└── .github/workflows/
```

A GitOps deployment workflow can be optional for customer environments. The default open-source installation is Helm; no external monitoring chart is required. Use immutable image digests, signed artifacts, release compatibility, controlled migrations and tested rollback. Stage agent updates across representative providers.

## 20. Architecture validation

Before declaring a release ready:

- [ ] Verify native collection, query, dashboards and incident detection without installing a separate observability product.
- [ ] Verify single-cluster installation, multi-cluster enrollment, credential rotation and disconnected-agent behaviour.
- [ ] Verify native signal coverage and resource budgets on supported Kubernetes and host environments.
- [ ] Test metrics/log/trace accuracy, redaction, retention, query limits and backpressure.
- [ ] Test independently scoped investigations, evidence accuracy, conflicting hypotheses and incomplete data.
- [ ] Test read-only mode, policy denials, expiring approvals and idempotent critical actions.
- [ ] Verify that recovery relies on business/service health, not just successful commands.
- [ ] Test telephone escalation, authenticated acknowledgement and notification failure handling.
- [ ] Test cross-cloud application dependencies, change correlation and safe failover proposals.
- [ ] Test local-only inference, prompt-injection defences and tenant isolation.
- [ ] Test backup/restore, control-plane outages, workflow recovery and upgrade compatibility.
- [ ] Test evidence-grounded AI SRE meetings and the retention policy for voice data.
- [ ] Measure collector overhead, ingest/query performance, false alerts, diagnosis accuracy, recovery time and remediation-induced incidents.

**Architecture principle:** Build a dependable native observability foundation first, then extend intelligence and automation. The approved design should be verified through implementation and tests rather than treating a diagram as evidence that the system already exists.
