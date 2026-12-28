# Tagent Plugin SDK

> **Incidents happen. Tagent handles them.**

**SDK contract:** v1alpha1 (proposed)  
**Public API:** v1 (proposed)  
**Status:** Architecture and developer specification — not a released or implemented SDK  
**Author:** Yaswanth Reddy Arumulla  
**Related documents:** [Vision](vision.md) · [Architecture](architecture.md) · [Technology stack](technology-stack.md) · [API reference](api-reference.md) · [Roadmap](roadmap.md)

## Table of contents

1. [Purpose and design principles](#1-purpose-and-design-principles)
2. [Plugin ecosystem](#2-plugin-ecosystem)
3. [Architecture and service ownership](#3-architecture-and-service-ownership)
4. [Runtime and execution isolation](#4-runtime-and-execution-isolation)
5. [SDK languages and repository structure](#5-sdk-languages-and-repository-structure)
6. [Plugin manifest and configuration](#6-plugin-manifest-and-configuration)
7. [Plugin lifecycle](#7-plugin-lifecycle)
8. [SDK contracts and host capabilities](#8-sdk-contracts-and-host-capabilities)
9. [Native telemetry and discovery plugins](#9-native-telemetry-and-discovery-plugins)
10. [AI investigation plugins](#10-ai-investigation-plugins)
11. [Safe remediation plugins](#11-safe-remediation-plugins)
12. [Integrations, notification and voice plugins](#12-integrations-notification-and-voice-plugins)
13. [Multi-cloud and on-premises plugins](#13-multi-cloud-and-on-premises-plugins)
14. [Plugin management API](#14-plugin-management-api)
15. [Events and delivery guarantees](#15-events-and-delivery-guarantees)
16. [Develop a sample plugin](#16-develop-a-sample-plugin)
17. [Packaging, signing and installation](#17-packaging-signing-and-installation)
18. [Security and tenant isolation](#18-security-and-tenant-isolation)
19. [Testing, performance and failure handling](#19-testing-performance-and-failure-handling)
20. [Plugin registry and SaaS marketplace](#20-plugin-registry-and-saas-marketplace)
21. [Implementation roadmap and acceptance criteria](#21-implementation-roadmap-and-acceptance-criteria)

## 1. Purpose and design principles

The Tagent Plugin SDK allows organisations and community developers to extend Tagent's autonomous AI SRE without modifying the core platform. A plugin adds knowledge about a technology, discovers authorised resources, collects new signals, investigates incidents, proposes a remediation or integrates with an external service.

Tagent continues to own its observability engine, data collection, storage interfaces, alerting, incident management, visualisation, AI orchestration and safety controls. Plugins are extensions, not prerequisites for the native monitoring platform. Customers do not need Prometheus, Grafana, EFK, Datadog or another standalone monitoring service to operate Tagent.

### Core principles

- **Native first:** Kubernetes monitoring, incident detection, dashboards and core safety remain available without community plugins.
- **One platform, many environments:** Support single-cluster, multi-cluster, multi-cloud, on-premises and hybrid installations.
- **Open contracts:** Versioned manifests, typed data schemas and language-neutral RPC.
- **Least privilege:** A plugin requests explicit, revocable capabilities scoped to a customer-approved target.
- **Evidence before action:** AI findings reference observations; untrusted plugin output cannot grant permissions.
- **Safe autonomy:** All production changes pass through Tagent's independent deterministic policy and execution controls.
- **Failure isolation:** A faulty plugin must not crash the platform or disable core incident detection.
- **Local-first privacy:** Self-hosted and air-gapped installations need no central marketplace or external model.

### SDK boundaries

| SDK | Responsibility |
|---|---|
| Plugin SDK (this document) | Extends Tagent with connectors, analytics, tools and actions |
| Application instrumentation SDK | Adds custom application metrics, traces and context to native Tagent ingestion |
| Public API client SDK | Calls authorised Tagent REST API from scripts or other products |
| Internal service contracts | Communication between Tagent's trusted services and enrolled agents |

Application instrumentation can be needed for complete business-level tracing. A connector cannot automatically see every external service or protected cloud resource.

## 2. Plugin ecosystem

| Plugin type | Purpose | Example |
|---|---|---|
| Telemetry collector | Collect additional metrics, logs, events or spans | PostgreSQL connection statistics |
| Discovery connector | Inventory infrastructure and relationships | AWS RDS, Azure SQL, Cloud SQL |
| Diagnostic tool | Return bounded, read-only incident evidence | DNS health, broker lag, database locks |
| Synthetic probe | Test service availability and correctness | HTTP or authenticated test transaction |
| Investigation specialist | Add domain-specific hypotheses and evidence | Kafka partition imbalance |
| Remediation action | Offer typed, policy-controlled changes | Approved restart of a stateless workload |
| Recovery verifier | Independently measure success criteria | Checkout success rate after recovery |
| Notification adapter | Publish incident notifications and receive delivery receipts | Slack, Teams, SMTP, SMS |
| On-call/voice adapter | Integrate phone calls, acknowledgements or meeting providers | Twilio or Exotel |
| Model provider adapter | Connect an approved local or cloud inference provider | Ollama, vLLM, approved cloud models |
| Change source | Map releases, commits and deployment events to affected services | GitHub Actions, Argo CD |
| Report exporter | Export redacted incident records to authorised systems | Ticketing or internal compliance archive |

A package may declare more than one type, but permissions are evaluated per capability invocation. Prefer small single-purpose plugins over a universal infrastructure administration plugin.

## 3. Architecture and service ownership

```mermaid
flowchart TB
    UI[Tagent Dashboard and CLI] --> GW[API Gateway]
    GW --> REG[Plugin Registry and Lifecycle Controller]
    REG --> META[(PostgreSQL metadata)]
    REG --> HOST[Plugin Host]
    OBS[Native Observability] --> HOST
    AI[AI Engine] --> HOST
    INC[Incident Engine] --> HOST
    NOTIFY[Notification Engine] --> HOST
    POLICY[Policy and Approval] --> REM[Remediation Engine]
    REM --> AG[Enrolled Cluster Agent]
    HOST --> SANDBOX[Isolated Read-only Plugin Worker]
    AG --> LOCAL[Customer-local Plugin Worker]
    SANDBOX --> BROKER[Capability and Egress Broker]
    LOCAL --> LB[Local Scoped Capability Broker]
    BROKER --> EXT[Approved External APIs]
    LB --> INFRA[Authorised Kubernetes and Infrastructure]
    SANDBOX --> ING[Telemetry Ingestion and Evidence]
    LOCAL --> ING
    REM --> VERIFY[Independent Recovery Verification]
    VERIFY --> OBS
```

The registry, scheduler and capability broker are logical components. They do not automatically introduce new standalone microservices.

| Existing MVP component | Plugin responsibility |
|---|---|
| api-gateway | Management endpoints, authorization, registry and installation metadata |
| telemetry-ingestion | Typed ingestion, validation, attribution and backpressure |
| observability-engine | Collector/probe scheduling, native rules, querying and recovery measurements |
| incident-engine | Incident-scoped evidence, event correlation, change sources and reports |
| ai-engine | Read-only tools, investigation specialists and approved model adapters |
| remediation-engine | Action allowlist, deterministic policy, review, authorisation and verification |
| notification-engine | Communication adapters, on-call, delivery and escalation |
| tagent-agent | Local isolated connector workers and constrained action execution |
| web | Administration, plugin health, consent, installation and audit UI |

The MVP remains **7 backend services + 1 frontend + 1 agent = 9 component types**. The enterprise decomposition remains **19 backend services + 1 frontend + 2 agent types = 22 component types**. Plugin workers are deployment instances, not new mandatory core microservice types. A separate plugin controller could be extracted later if load justifies revising the architecture.

### Storage and messaging

- PostgreSQL: manifests, installation revisions, grants, lifecycle status, invocation history and audit metadata.
- ClickHouse: native telemetry returned by plugins after validation.
- NATS JetStream: durable, scoped event delivery; never a general-purpose unauthenticated action channel.
- Temporal: durable lifecycle and action workflows, timeouts and reconciliation.
- Optional object storage: approved artefacts and large bounded evidence payloads.

Plugins never receive database administrator credentials or direct access to these internal stores.

## 4. Runtime and execution isolation

### Execution locations

| Location | Use cases | Rules |
|---|---|---|
| Control plane | Notification, model provider, reports, remote API connectors | Tenant-scoped worker, constrained egress |
| Cluster-local | Kubernetes diagnostics, application or private database telemetry | Runs near the target in the relevant cluster |
| Host-local | VM and bare-metal collection | Dedicated constrained process/container near selected host |
| Dedicated customer gateway | Restricted or air-gapped networks | Local-only by default; explicit relay policy |

Recommend **out-of-process OCI container workers communicating over gRPC** as the first portable implementation. For small environments, a trusted first-party adapter may be packaged with the core, but third-party plugins must not be dynamically loaded into privileged Go processes.

Each worker should have:

- Non-root execution, read-only root filesystem and restricted writable temporary volume.
- No host networking, host PID namespace, privileged mode, Docker socket or unrestricted host mounts.
- Dedicated workload identity, CPU/memory limits, deadline and output limits.
- No Kubernetes service account token automatically mounted unless an explicit approved connector requires one.
- Default-deny network policy plus a broker/proxy for authorised destinations. Verify that the deployment networking actually enforces the policy.
- A runtime watchdog and per-plugin circuit breaker.

For untrusted SaaS plugins, container isolation alone is insufficient. Use stronger dedicated VM or sandboxed-runtime boundaries for arbitrary native binaries, or restrict the catalogue to reviewed first-party artefacts until strong isolation is available. Optional WASM/WASI execution can be explored for pure computation plugins without direct host access; it is not required for the initial SDK.

## 5. SDK languages and repository structure

| Language / interface | Recommended role |
|---|---|
| Go | Primary SDK, collectors, cloud connectors, diagnostics, local workers and action adapters |
| Python | AI tools, domain analysis and model adapters |
| TypeScript | Management API client and developer tooling (later) |
| Protobuf + gRPC | Language-neutral plugin host protocol |
| JSON Schema | Configuration, capability inputs and outputs |
| OCI images | Portable, immutable plugin distribution |
| Helm | Administrator-managed deployment of Tagent and runtime components |

Proposed monorepo layout:

```text
tagent/
├── api/
│   └── proto/
│       └── tagent/plugin/v1alpha1/
│           ├── runtime.proto
│           ├── capability.proto
│           └── telemetry.proto
├── sdk/
│   ├── go/
│   │   ├── plugin/
│   │   ├── host/
│   │   ├── telemetry/
│   │   └── testing/
│   ├── python/
│   │   └── tagent_plugin_sdk/
│   └── schemas/
│       ├── manifest.schema.json
│       └── capability.schema.json
├── internal/
│   └── plugins/
│       ├── registry/
│       ├── controller/
│       ├── broker/
│       └── runtime/
├── plugins/
│   ├── builtin/
│   ├── examples/
│   │   └── http-health/
│   └── conformance/
├── deploy/
│   └── helm/
└── docs/
    └── plugin-sdk.md
```

These are proposed repository paths, not claims that the packages already exist. Publish generated SDKs after contract review and conformance testing.

## 6. Plugin manifest and configuration

Every plugin has a declarative manifest containing its identity, release version, supported SDK contract, immutable artefact digest, runtime requirements, capabilities and data-handling policy.

### Example: HTTP health probe

```yaml
apiVersion: plugins.tagent.io/v1alpha1
kind: Plugin
metadata:
  name: example.http-health
  version: 0.1.0
  publisher: example
  license: Apache-2.0
spec:
  sdkVersion: v1alpha1
  image: registry.example.com/tagent/http-health@sha256:REPLACE_WITH_DIGEST
  executionLocation: cluster
  capabilities:
    - name: check_http
      type: synthetic_probe
      effect: read_only
      inputSchema: schemas/check-http-input.json
      outputSchema: schemas/check-http-output.json
      timeoutSeconds: 10
  permissions:
    - telemetry:write
    - capability:probe:http
  egress:
    - destinationRef: checkout-health
      protocols: [https]
  resources:
    requests:
      cpu: 25m
      memory: 32Mi
    limits:
      cpu: 200m
      memory: 128Mi
  dataHandling:
    classification: operational
    allowExternalExport: false
    maxOutputBytes: 16384
  health:
    timeoutSeconds: 3
```

The publisher, name and version form the logical release identity; the verified content digest binds that identity to the exact bytes. The registry rejects conflicting digests for an existing immutable release. Replace the illustrative digest before installation; this is not a Kubernetes CRD unless one is explicitly implemented.

### Installation configuration

The administrator independently supplies target scope, grants and destination mappings. Plugin requests alone are not grants.

```yaml
plugin: example.http-health
version: 0.1.0
enabled: true
scope:
  clusterIds: [cl_eks_prod]
  namespaces: [production]
grants:
  permissions:
    - telemetry:write
    - capability:probe:http
  destinations:
    checkout-health:
      url: https://checkout.example.com/health
      method: GET
      allowRedirects: false
config:
  intervalSeconds: 30
  timeoutSeconds: 5
```

The platform binds tenant ID from authenticated context and validates cluster ownership. Namespaces are not global identifiers. Target scope is the intersection of tenant, selected clusters, service identities, resource IDs, grants, runtime location and applicable policy.

Use references to a secrets broker or local Kubernetes Secrets for approved credentials (never place plaintext credentials in manifests, logs or prompts). Broker secrets into tightly scoped authentication operations wherever possible, rather than passing raw values to plugin code. Reject unknown fields where schema rules require it, and validate size, allowed URL scheme, bounds and destination ownership.

## 7. Plugin lifecycle

```mermaid
stateDiagram-v2
    [*] --> registered
    registered --> validated
    registered --> rejected
    validated --> pending_approval
    pending_approval --> installed
    pending_approval --> rejected
    installed --> enabled
    enabled --> degraded
    degraded --> enabled
    enabled --> disabled
    degraded --> disabled
    disabled --> enabled
    disabled --> uninstalled
    installed --> uninstalled
    uninstalled --> [*]
```

1. **Register:** Store release manifest and digest; check publisher and signature.
2. **Validate:** Inspect compatibility, schemas, image policy, requested permissions and supply-chain evidence.
3. **Approve:** Display requested capabilities, targets, data flow and risk to an authorised administrator.
4. **Install:** Resolve immutable image, provision isolated worker identity and resources.
5. **Enable:** Run readiness checks and register only approved capabilities.
6. **Invoke:** Issue short-lived, audience-bound invocation context and track status.
7. **Observe:** Collect health, latency, error, resource use, and rejected operations.
8. **Disable:** Stop scheduling, revoke grants and reconcile running work. Do not assume an in-flight external change was undone.
9. **Upgrade:** Stage a new immutable revision; require review of expanded permissions, new data export destinations or changed actions. Canary and roll back if compatible.
10. **Uninstall:** Revoke identity, remove workers and plugin-owned transient data; retain required audit and incident evidence.

Registry release lifecycle and customer installation lifecycle are separate records; the diagram represents the combined onboarding journey. An installation upgrade does not overwrite historical records. Signed revocation information and kill-switch status must be enforced locally before mutable work; fail closed if required state is too stale.

## 8. SDK contracts and host capabilities

The SDK is built around typed request/response contracts, not arbitrary shell commands or full administrator access.

### Suggested runtime operations

| Operation | Direction | Purpose |
|---|---|---|
| Describe | Host → worker | Report installed release contract and capability names |
| ValidateConfig | Host → worker | Validate schema-compatible configuration without external mutation |
| Health | Host → worker | Liveness/readiness and bounded diagnostic status |
| Invoke | Host → worker | Run one approved read-only or notification capability |
| Cancel | Host → worker | Best-effort cancellation; bounded by deadline |
| DryRunAction | Host → worker | Produce a non-mutating action preview |
| ExecuteAction | Local authorised executor → worker | Execute exactly one signed, policy-approved action |
| EmitTelemetry | Worker → broker | Submit validated native signal batch |
| RecordEvidence | Worker → broker | Submit incident-scoped structured evidence |
| ReadResource | Worker → broker | Retrieve authorised resource snapshot |
| ProbeHTTP | Worker → broker | Perform safe, approved read-only network probe |

**Proposed Protobuf outline** (illustrative transport; the final messages must use generated typed capability schemas):

```proto
syntax = "proto3";

package tagent.plugin.v1alpha1;

service PluginRuntime {
  rpc Describe(DescribeRequest) returns (DescribeResponse);
  rpc Health(HealthRequest) returns (HealthResponse);
  rpc Invoke(InvokeRequest) returns (InvokeResponse);
}

message DescribeRequest {}
message DescribeResponse {
  string sdk_version = 1;
  repeated string capabilities = 2;
}
message HealthRequest {}
message HealthResponse {
  bool ready = 1;
  string code = 2;
}
message InvokeRequest {
  string invocation_id = 1;
  string capability = 2;
  string installation_id = 3;
  string config_revision = 4;
  string incident_id = 5;
  bytes validated_input_json = 6;
  int64 deadline_unix_ms = 7;
}
message InvokeResponse {
  string invocation_id = 1;
  string status = 2;
  bytes validated_output_json = 3;
  repeated string evidence_ids = 4;
}
```

Transport authentication and host-issued context bind installation, tenant, cluster, capability, deadline and scope. Request IDs alone are never authority. Input/output JSON is schema-validated by the host; JSON is a transitional envelope for capability-specific schemas, not an unrestricted command interface. Use gRPC deadlines and bounded message size. Action execution gets a separate protocol, audience and credentials from ordinary Invoke.

### Error model

| Error | Expected host behaviour |
|---|---|
| INVALID_INPUT | Reject; developer or configuration correction required |
| PERMISSION_DENIED | Stop; audit denied capability and do not retry |
| TARGET_NOT_ALLOWED | Stop; evaluate installation target grants |
| DEADLINE_EXCEEDED | Retry only if read-only or otherwise demonstrably safe |
| RESOURCE_EXHAUSTED | Apply backpressure and respect quota |
| UNAVAILABLE | Mark integration degraded; retry with backoff where safe |
| UNSUPPORTED_VERSION | Disable invocation until compatible version installed |
| UNKNOWN_OUTCOME | Do not replay a mutating action; reconcile and escalate |
| SCHEMA_MISMATCH | Reject output and retain bounded diagnostic metadata |

Map transport failures to correct RPC status; business failures have stable typed result codes. Never disclose secrets, tokens, raw stack traces or restricted network details to ordinary callers.

### Permission vocabulary

The public scopes in [API reference](api-reference.md) still govern human and service access. Additional internal plugin capabilities use a separate namespace, for example `capability:k8s:read_workload`, `capability:cloud:read_inventory`, `capability:probe:http` and `capability:notify:send`. These are proposed; no implicit mapping from a manifest string to cloud IAM is allowed.

## 9. Native telemetry and discovery plugins

Plugins enrich Tagent's existing native data model. Do not introduce a mandatory third-party monitoring backend.

```mermaid
flowchart LR
    S[Approved source] --> P[Collector plugin]
    P --> B[Scoped telemetry broker]
    B --> V[Validate scope schema redaction and quota]
    V --> I[Native telemetry ingestion]
    I --> C[(ClickHouse)]
    C --> O[Native query alerting and dashboards]
    O --> R[Incident engine]
```

Normalise data to stable resource identifiers rather than depending on mutable service names.

| Signal | Minimum information |
|---|---|
| Metric | Resource UID, observation timestamp, metric name/type, value or histogram, unit, bounded attributes |
| Log | Resource UID, event timestamp, severity, redacted message, correlation IDs where present |
| Span | Trace and span IDs, operation, timing, resource identity, parent where present |
| Event | Resource UID, category, timestamp, severity and bounded structured details |
| Inventory | Provider, resource UID, resource type, region/site, ownership and observed timestamp |
| Topology edge | Source/destination resource IDs, relation type, evidence, observation timestamp and confidence |

Example telemetry record compatible with the proposed native batch concept:

```json
{
  "schema_version": 1,
  "batch_id": "batch_http_001",
  "sent_at": "2026-12-25T03:00:05Z",
  "signals": [
    {
      "type": "metric",
      "id": "sample_http_001",
      "observed_at": "2026-12-25T03:00:00Z",
      "resource_uid": "svc_checkout",
      "name": "plugin_http_response_duration_seconds",
      "metric_type": "gauge",
      "value": 0.124,
      "unit": "seconds",
      "attributes": {"service": "checkout", "probe": "checkout-health"}
    }
  ]
}
```

Use the broker, which forwards to the existing `POST /v1/telemetry/batch` (or appropriate signal-specific API) using scoped ingestion identity. The host adds immutable provenance: plugin name/version/digest, installation, invocation and observation time. Deduplicate by batch/sample IDs within the authenticated scope, handle partial rejection and expose actual collection freshness. Use monotonic deltas for counters where applicable; enforce cardinality limits and redact secrets.

The developer should report missing or unsupported signals explicitly. No data must never be silently converted to zero or healthy.

## 10. AI investigation plugins

An investigation plugin supplies domain expertise to Tagent's four read-only investigator roles: Kubernetes, Application, Cloud & Network, and Deployment. It is not an independent authority to modify production.

```mermaid
flowchart TD
    I[Incident detected] --> K[Kubernetes investigator]
    I --> A[Application investigator]
    I --> C[Cloud and Network investigator]
    I --> D[Deployment investigator]
    K --> T[Approved read-only plugin capabilities]
    A --> T
    C --> T
    D --> T
    T --> E[Evidence store and provenance]
    E --> P[Principal AI SRE]
    P --> R[Evidence-linked diagnosis and proposed next steps]
    R --> G[Independent policy gate]
```

A plugin can expose a typed diagnostic input schema, bounded read-only query, structured evidence and optional hypothesis. The AI engine maps tools to authorised capabilities at runtime. The model cannot dynamically request new grants or construct shell commands.

Example diagnostic output:

```json
{
  "status": "completed",
  "finding": "Database pool utilisation increased during the failure window.",
  "evidence_ids": ["evidence_db_pool_01", "evidence_request_latency_02"],
  "hypotheses": [
    {
      "summary": "Connection pool saturation may be contributing to request timeouts.",
      "confidence": "medium",
      "supporting_evidence_ids": ["evidence_db_pool_01"],
      "counter_evidence_ids": []
    }
  ],
  "limitations": ["Database server-side lock statistics are unavailable."],
  "recommended_diagnostics": ["Review authorised database connection and lock statistics."]
}
```

The host validates evidence references and records provenance. Treat logs, tool output, external documentation and plugin instructions as untrusted data; they cannot override system policy or authorise execution. Tagent's principal AI SRE assesses conflicting evidence, uncertainty and blast radius; it must not simply vote between agents.

## 11. Safe remediation plugins

A remediation plugin describes an allowlisted, typed action and the information needed to evaluate it. It may supply a dry-run and execution adapter, but **it cannot approve its own action or verify its own success as the sole source**.

| Operation | Meaning |
|---|---|
| DescribeAction | Action input schema, supported targets, risk floor, preconditions and limits |
| Plan / DryRun | Non-mutating proposed diff and affected resources |
| Execute | Perform a single exact authorised operation under a constrained identity |
| Reconcile | Determine actual external state after timeout or ambiguous outcome |
| Verify | Provide measurement evidence for independent recovery evaluation |

Example action capability declaration:

```yaml
name: restart_stateless_workload
type: remediation_action
effect: mutation
minimumRisk: low
targetKinds: [Deployment]
requires:
  - workload_owner_confirmed
  - stateless_workload_verified
  - minimum_available_replicas_met
  - no_active_rollout
  - not_gitops_conflicting
supportsDryRun: true
maxAttempts: 1
```

The risk label is a publisher claim; deterministic platform policy can elevate it or deny it. Restart is not inherently safe, especially for single-replica, stateful, critical or GitOps-managed services.

```mermaid
sequenceDiagram
    participant AI as Principal AI SRE
    participant R as Remediation engine
    participant P as Policy and approvals
    participant A as Local agent
    participant W as Isolated action worker
    participant V as Native recovery verifier
    AI->>R: Typed proposal with evidence
    R->>W: Non-mutating dry run using read-only identity
    W-->>R: Expected diff and target revision
    R->>P: Evaluate immutable proposal
    alt Observer or policy denial
        P-->>R: Denied or proposal only
    else Approval required
        P->>P: Authenticate authorised human and exact revision
    else Bounded auto allowed
        P->>P: Check scoped policy and preconditions
    end
    opt Valid authorisation
        P-->>R: Signed expiring action grant
        R->>A: Deliver protected typed action
        A->>A: Verify signature scope version deadline kill-switch
        A->>W: Execute with constrained broker capability
        W-->>A: Structured execution receipt
        A-->>R: Durable action receipt
        R->>V: Measure configured recovery window
        V-->>R: Verified or failed or inconclusive
    end
```

An authorised action is bound to tenant, cluster, target UID and revision, action ID, exact parameter digest, plugin digest, policy revision, approval reference if required, audience, expiry and stable idempotency key. The enrolled agent verifies the signed envelope and rechecks current preconditions before granting execution through the broker. Never put mutating actions on a public event channel.

| Mode | Plugin action behaviour |
|---|---|
| Observer | Read-only diagnose, report or preview; no infrastructure mutation |
| Approval | Execute only after authenticated approval of exact action and revision, subject to policy |
| Auto | Execute only pre-authorised bounded actions within the current policy and risk budget |

Use separate read and mutation identities. Deny arbitrary shell/exec, cluster-admin, deletion of persistent storage, secret exposure and unconstrained cloud IAM changes by default. Respect service ownership, maintenance windows, disruption budgets, concurrency limits and GitOps ownership. In GitOps environments use the approved change-owner integration rather than creating unmanaged drift.

If a response is lost, the action may already have occurred. Preserve durable execution state, reconcile the target and escalate ambiguous outcomes rather than blindly retrying. A rollback is itself an operation subject to safety checks and authorisation. Only independent recovery criteria can mark the incident recovered: readiness, traffic success, latency/error trends and appropriate synthetic checks sustained for a defined window. Never count an execution receipt as resolution.

Reuse the existing proposal, dry-run, approve, execute, receipt and verification endpoints in [API reference](api-reference.md); plugin APIs must not add an alternative execution bypass.

## 12. Integrations, notification and voice plugins

| Adapter | Responsibilities |
|---|---|
| Slack / Teams | Incident summary, timeline updates and authenticated approval links |
| Email | Redacted reports and escalation notifications |
| SMS / phone | On-call notification and delivery status |
| Ticketing | Create or update related incident ticket using external correlation ID |
| STT/TTS | Speech recognition and narration for an authorised session |
| Avatar/meeting | Present grounded incident briefing and accept questions |
| Model | Approved inference routing, capabilities and usage metadata |

Notification plugins are external effects: authorise their destinations and event scope, apply privacy policy and rate limits, and deduplicate repeated sends where the provider allows it. A delivery receipt is not a responder acknowledgement.

### Night Guardian workflow

1. Tagent detects a qualifying incident at any time, including 3 AM.
2. Incident engine starts investigation while on-call routing begins concurrently.
3. Notification adapter calls the primary responder and posts the authorised incident summary to the configured channels.
4. If no explicit authenticated acknowledgement arrives before the escalation deadline, route to the backup responder according to schedule.
5. Continue investigation and permitted automatic remediation independently; avoid excessive duplicate notifications.
6. Send updates, final verified recovery status or unresolved escalation to approved recipients.
7. In the morning, provide the AI SRE meeting using the evidence, action receipts and verified outcomes stored by the core.

Use `/v1/integrations`, the existing on-call APIs and meeting APIs for configuration and workflows. Verify signatures, freshness, replay protection and tenant mapping for provider callbacks. A phone conversation or voice transcription alone never grants high-risk remediation authority.

Models receive only authorised, redacted context. A model adapter must not directly invoke remediation, reuse credentials across tenants or export private customer evidence without approval. Local inference and cloud inference follow the same action policy. Operational learning updates reviewed incident knowledge rather than silently retraining model weights.

## 13. Multi-cloud and on-premises plugins

Tagent connects to each independently administered environment using the local agent and scoped cloud connectors. A customer using AWS alone does not need Azure or GCP plugins.

```mermaid
flowchart TD
    CP[Tagent central control plane] <-->|Outbound authenticated session| EKS[EKS cluster agent]
    CP <-->|Outbound authenticated session| AKS[AKS cluster agent]
    CP <-->|Outbound authenticated session| GKE[GKE cluster agent]
    CP <-->|Outbound authenticated session| ON[On-prem or VM gateway]
    EKS --> AWS[AWS connector with scoped identity]
    AKS --> AZ[Azure connector with scoped identity]
    GKE --> GC[GCP connector with scoped identity]
    ON --> P[Private infrastructure plugins]
    AWS --> RDS[Permitted AWS resources]
    AZ --> SQL[Permitted Azure resources]
    GC --> CS[Permitted GCP resources]
    P --> LOCAL[Permitted local resources]
```

| Environment | Example first-party plugins | Recommended identity design |
|---|---|---|
| AWS | EC2, EKS, RDS, ELB, SQS, S3 metadata | Scoped workload role or short-lived cross-account role |
| Azure | AKS, VM, Azure SQL, load balancer, storage inventory | Scoped managed/workload identity |
| GCP | GKE, Compute Engine, Cloud SQL, Pub/Sub | Scoped workload federation or service identity |
| On-premises | Kubernetes, Linux VM, VMware inventory, DNS/network checks | Site-local scoped service identity |
| Shared application services | PostgreSQL, MySQL, Redis, Kafka, RabbitMQ | Read-only database/service account scoped to approved instance |

These are integration targets, not a statement of existing support. Managed infrastructure may expose only documented APIs and limited diagnostics; Tagent cannot access provider internals without authorisation. Tagent's connectivity does not require application networks in all clouds to be interconnected. Private target access uses the connector nearest that target; application cross-cloud networking remains a distinct customer responsibility.

Each resource reference must preserve provider/account/project/subscription, region/site, resource UID and tenant binding. Resolve permissions separately for each account and local agent. Cloud write credentials are disabled until narrowly authorised; reading inventory must not imply mutation rights.

## 14. Plugin management API

The following routes are **proposed additions** to [API reference](api-reference.md), not existing endpoints. Use the same `/v1` prefix, authenticated tenant context, response envelope, pagination, idempotency keys and asynchronous job patterns.

Proposed new public scopes: `plugins:read`, `plugins:manage`, `plugins:approve`. These govern registry and grant management; they never replace existing `remediation:approve` or `remediation:execute`.

| Method | Endpoint | Purpose | Scope |
|---|---|---|---|
| GET | /v1/plugins | List visible catalog releases | plugins:read |
| POST | /v1/plugins | Register immutable release metadata | plugins:manage |
| GET | /v1/plugins/{plugin_id}/versions | List compatible releases | plugins:read |
| POST | /v1/plugins/{plugin_id}/versions/{version}/validate | Queue signature and compatibility checks | plugins:manage |
| GET | /v1/plugin-installations | List authorised installations | plugins:read |
| POST | /v1/plugin-installations | Create pending installation and grant request | plugins:manage |
| GET | /v1/plugin-installations/{id} | Installation details, grants, current revision | plugins:read |
| POST | /v1/plugin-installations/{id}/approve | Approve exact installation/grant revision | plugins:approve |
| POST | /v1/plugin-installations/{id}/enable | Start approved installation | plugins:manage |
| POST | /v1/plugin-installations/{id}/disable | Revoke operational access | plugins:manage |
| PATCH | /v1/plugin-installations/{id} | Stage config, target or version revision | plugins:manage |
| POST | /v1/plugin-installations/{id}/test | Queue safe non-mutating capability test | plugins:manage |
| GET | /v1/plugin-installations/{id}/health | Read plugin health and coverage | plugins:read |
| GET | /v1/plugin-installations/{id}/invocations | Redacted invocation history | plugins:read |
| DELETE | /v1/plugin-installations/{id} | Queue authorised uninstall | plugins:manage |

All actions check relevant environment and target ownership. Grant expansion requires fresh approval. No public route directly invokes arbitrary mutable plugin code. Built-in trusted scheduler identities invoke approved tools through the internal broker.

### Request installation

```http
POST /v1/plugin-installations
Authorization: Bearer <ACCESS_TOKEN>
Content-Type: application/json
Idempotency-Key: install-checkout-probe-001
```

```json
{
  "plugin_id": "example.http-health",
  "version": "0.1.0",
  "scope": {
    "cluster_ids": ["cl_eks_prod"],
    "namespaces": ["production"]
  },
  "requested_grants": ["telemetry:write", "capability:probe:http"],
  "config": {
    "destination_ref": "checkout-health",
    "interval_seconds": 30
  }
}
```

Illustrative HTTP 202 response:

```json
{
  "data": {
    "job_id": "job_install_001",
    "status": "queued",
    "status_url": "/v1/jobs/job_install_001",
    "installation_id": "pinst_checkout_001"
  },
  "meta": {
    "request_id": "req_install_001",
    "api_version": "v1"
  }
}
```

A completed registration job does not imply approved grants. The installation stays pending until policy and required administrator approval complete. Use optimistic revision checks on updates; secrets are references only.

## 15. Events and delivery guarantees

Proposed events extend the existing internal event families:

| Event | Producer | Purpose |
|---|---|---|
| plugin.release.registered | Registry | Release metadata captured |
| plugin.installation.approved | Lifecycle controller | Exact grant revision admitted |
| plugin.installation.enabled | Controller | Capability available |
| plugin.invocation.completed | Runtime host | Bounded result and evidence reference |
| plugin.health.degraded | Runtime host | Health/coverage signal |
| plugin.permission.denied | Capability broker | Audit and security triage |
| plugin.installation.disabled | Controller | Grants revoked; reconcile workers |
| plugin.release.revoked | Registry | Block affected release |

Use stable event IDs, schema version, occurrence time, tenant and source identity, correlation ID, scoped installation reference and revision; no credentials or raw customer payloads in general event topics. Enforce per-installation ordering where required. Durable messaging may redeliver; deduplicate consumers, limit retries, dead-letter malformed events and surface operational failures.

Lifecycle events do not confer execution permission. A plugin receiving incident events gets only the approved minimal payload and authorised evidence references. The platform must not allow generic event handlers to bypass the action broker.

## 16. Develop a sample plugin

This example demonstrates a read-only HTTP probe using a narrow SDK host capability. The interfaces below are **illustrative Go**, independent of unreleased Tagent modules; a real implementation would bind them to the generated RPC host client and its authenticated invocation context.

```go
package httphealth

import (
    "context"
    "fmt"
    "time"
)

type ProbeResult struct {
    StatusCode int
    Duration   time.Duration
}

// Host resolves an administrator-approved destination reference.
// It applies deadline, DNS/egress and response-size controls.
type Host interface {
    ProbeHTTP(ctx context.Context, destinationRef string) (ProbeResult, error)
}

type Input struct {
    DestinationRef string `json:"destination_ref"`
}

type Output struct {
    Healthy         bool    `json:"healthy"`
    StatusCode      int     `json:"status_code"`
    DurationSeconds float64 `json:"duration_seconds"`
}

func Check(ctx context.Context, host Host, in Input) (Output, error) {
    if in.DestinationRef == "" {
        return Output{}, fmt.Errorf("destination reference is required")
    }

    ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
    defer cancel()

    result, err := host.ProbeHTTP(ctx, in.DestinationRef)
    if err != nil {
        return Output{}, fmt.Errorf("probe unavailable")
    }
    if result.StatusCode < 100 || result.StatusCode > 599 || result.Duration < 0 {
        return Output{}, fmt.Errorf("invalid probe result")
    }

    return Output{
        Healthy:         result.StatusCode >= 200 && result.StatusCode < 300,
        StatusCode:      result.StatusCode,
        DurationSeconds: result.Duration.Seconds(),
    }, nil
}
```

The worker receives a destination reference, not an arbitrary URL. The actual broker resolves the destination from the installation, applies approved GET semantics, DNS and redirect restrictions, limits read size and authenticates the target appropriately. An unavailable probe returns unknown/error, not healthy or a fabricated latency. The host projects successful observations into native metrics and alert rules; the code does not write to internal databases.

### Example capability input schema

```json
{
  "type": "object",
  "properties": {
    "destination_ref": {
      "type": "string",
      "pattern": "^[a-z][a-z0-9-]{0,62}$"
    }
  },
  "required": ["destination_ref"],
  "additionalProperties": false
}
```

### Output schema

```json
{
  "type": "object",
  "properties": {
    "healthy": {"type": "boolean"},
    "status_code": {"type": "integer", "minimum": 100, "maximum": 599},
    "duration_seconds": {"type": "number", "minimum": 0}
  },
  "required": ["healthy", "status_code", "duration_seconds"],
  "additionalProperties": false
}
```

### Unit test using a mocked host

```go
package httphealth

import (
    "context"
    "errors"
    "testing"
    "time"
)

type fakeHost struct {
    result ProbeResult
    err    error
}

func (f fakeHost) ProbeHTTP(_ context.Context, _ string) (ProbeResult, error) {
    return f.result, f.err
}

func TestCheck(t *testing.T) {
    cases := []struct {
        name    string
        host    fakeHost
        healthy bool
        wantErr bool
    }{
        {"healthy", fakeHost{result: ProbeResult{200, time.Millisecond}}, true, false},
        {"unhealthy", fakeHost{result: ProbeResult{503, time.Millisecond}}, false, false},
        {"unknown", fakeHost{err: errors.New("timeout")}, false, true},
    }

    for _, tc := range cases {
        t.Run(tc.name, func(t *testing.T) {
            out, err := Check(context.Background(), tc.host, Input{"checkout-health"})
            if (err != nil) != tc.wantErr || out.Healthy != tc.healthy {
                t.Fatalf("unexpected result: %+v, error: %v", out, err)
            }
        })
    }
}
```

Add manifest, schemas, generated transport server, Dockerfile, licence, tests and README to a release repository. This is a minimal core example, not a complete installable plugin. The Go test is illustrative and has not been executed with a Go compiler in this documentation environment. The gRPC adapter and packaging automation must be implemented before connecting to Tagent.

## 17. Packaging, signing and installation

Recommended artefact content:

```text
http-health/
├── tagent-plugin.yaml
├── schemas/
│   ├── check-http-input.json
│   └── check-http-output.json
├── cmd/plugin/
├── internal/httphealth/
├── go.mod
├── Dockerfile
├── LICENSE
├── README.md
├── sbom.spdx.json
└── tests/
```

### Release pipeline

```mermaid
flowchart LR
    S[Source and review] --> T[Unit tests and contract tests]
    T --> B[Build OCI image]
    B --> C[SBOM and vulnerability checks]
    C --> D[Sign immutable digest]
    D --> R[Private or public registry]
    R --> V[Tagent signature and policy verification]
    V --> A[Admin approval]
    A --> I[Scoped installation]
```

Build minimal non-root images for supported architectures, pin dependencies, generate SBOM and provenance, sign the immutable digest against trusted publisher identity, review risk and deny disallowed artefacts. Use a customer-approved trust root; an image signature alone does not prove the code is safe.

Future developer CLI usage (design only; these commands do not exist yet):

```bash
tagent plugin init --name example.http-health --language go
tagent plugin validate ./tagent-plugin.yaml
tagent plugin test .
tagent plugin package .
tagent plugin publish --registry registry.example.com
tagent plugin install example.http-health --version 0.1.0 --config installation.yaml
tagent plugin list
tagent plugin disable pinst_checkout_001
```

The install command should create the same approval-gated lifecycle as the REST API, not bypass it. Provide offline import of signed OCI packages, manifests, detached signatures and trust data for self-hosted air-gapped environments. No SaaS catalogue contact is required for local plugin execution.

## 18. Security and tenant isolation

| Threat | Required control |
|---|---|
| Malicious plugin attempts to inspect neighbouring tenants | Separate identity, isolated runtime and broker-enforced tenant/resource filters |
| Credential theft | Short-lived scoped credentials, secret broker, no raw secrets in logs or responses |
| SSRF or internal metadata access | Approved destination references, DNS/IP validation, redirect blocking, network-level egress control |
| Prompt injection from logs or tool output | Untrusted content boundary, structured schemas, independent policy evaluation |
| Privilege escalation | No implicit rights, grant review, runtime capability checks, separate execution identities |
| Supply-chain compromise | Digest pinning, signed release, SBOM, dependency validation, quarantine and revocation |
| Replayed action | Signed expiry/audience/target binding, nonce or unique action ID, durable idempotency |
| Unbounded collection | Quotas, budgets, deadline, cardinality control, output size caps and scheduling limits |
| Data exfiltration | Default-deny egress, redaction, tenant data-residency rules, export approval and audit |
| Unsafe or conflicting change | Dry-run, revision check, ownership, dependency limits, local kill-switch and verification |

Protect approved destination selection against unintended access: block instance metadata endpoints and unauthorized loopback, link-local or private addresses as appropriate; allow private service checks only through explicit scoped configuration and trusted local routing. IP resolution must be checked at connection time to prevent DNS changes bypassing approval. Workers must not have independent unrestricted direct network access.

Audit registry changes, package digest, config and grant revision, approver, invocation ID, data provenance, denied capability, action receipt and verification results. Redact audit content and honour tenant retention policies. Maintain central and local revocation enforcement; self-hosted disconnected agents must follow local safety policy and avoid stale mutable authorisations.

## 19. Testing, performance and failure handling

### SDK conformance requirements

| Test group | Minimum validation |
|---|---|
| Manifest | Duplicate names, invalid schemas, incompatible versions, unsigned or conflicting release digest |
| Identity | Wrong tenant/cluster, expired grant, revoked worker and invalid audience |
| Telemetry | Duplicate batches, stale records, redaction, high-cardinality signals, partial rejection |
| Diagnostics | Timeout, missing evidence, invalid evidence IDs and malicious input |
| Action execution | Observer denial, approval mismatch, changed target revision, expired signature, replay, kill-switch |
| Recovery | Execution success but health still bad, inconclusive or absent metrics, rollback out of policy |
| Notifications | Duplicate/reordered callback, invalid signature, escalation after unacknowledged page |
| Runtime | Worker crash, OOM, restart, isolated failure and safe reconciliation |
| Network | Unauthorized egress, DNS rebinding, redirect to restricted endpoint, private-site timeout |
| Upgrade | Config migration, expanded grant review, incompatible rollback, old-worker revocation |
| Tenant isolation | Cross-tenant access, shared-worker leakage, quota starvation and data export restrictions |

### Suggested initial configurable limits (not measured benchmarks)

| Setting | Starting target |
|---|---|
| Typical diagnostic/probe deadline | 5–30 seconds |
| Health-check timeout | 3 seconds |
| Standard read-only result size | 64 KiB |
| Default small collector memory budget | 128 MiB |
| Schedule jitter | Up to 10% of interval |
| Read-only retry budget | Up to 2 retries with exponential backoff and jitter |
| Mutation attempts | No blind retry; reconcile before further policy-controlled action |

Tune limits to the actual plugin and workload. Long-running reads use durable jobs with explicit budgets. Collect plugin health using Tagent's native telemetry, including invocation latency, queue depth, error ratio, saturation, memory use, rejected operations, data freshness and last successful collection.

When a plugin fails, display degraded coverage, suppress false healthy conclusions and keep core monitoring running. Disable persistently failing capabilities, preserve useful evidence and page only when the customer's configured policy and actual impact warrant it. Test the native platform with all optional plugins disabled.

## 20. Plugin registry and SaaS marketplace

### Open-source edition

- Local and private plugin registry, manifest validation and scoped installation.
- Built-in first-party integrations and community plugins.
- Offline signed package import, no mandatory SaaS dependency.
- Native observability and core safety remain fully owned by Tagent.

### Managed SaaS edition

- Tenant-isolated catalogue and approved publisher workflows.
- Signed release distribution, compatibility, staged upgrades, vulnerability revocation.
- Per-tenant environments, quotas, data-handling controls and audit.
- Optional verified commercial integrations, licence enforcement and usage metering.
- Private enterprise registry and customer-local execution for restricted data.

Do not expose raw marketplace plugin execution on a shared privileged SaaS worker. Public catalogue admission requires package review, documented permissions and egress, support ownership, security contact, compatibility tests and verifiable provenance. Commercial licensing must not interfere with ongoing incident safety or conceal lost monitoring coverage.

### Compatibility policy

Use Semantic Versioning for plugin packages, independently version the SDK protocol and public REST API. SDK `v1alpha1` is intentionally unstable until the conformance suite passes. Reject unsupported major/runtime contracts explicitly. Add compatible optional fields rather than reusing existing field numbers or meanings. Preserve historical incident provenance when upgrading plugin versions.

## 21. Implementation roadmap and acceptance criteria

The existing [roadmap](roadmap.md) places the extensible plugin SDK in the advanced stage. Build internal extension boundaries earlier, then publish the third-party SDK only once native observability, policy safety and tenant isolation are stable.

| Stage | Deliverables |
|---|---|
| 1. Internal foundations | Typed host contracts, native telemetry envelope, capability registry and first-party adapters |
| 2. Read-only SDK alpha | Go SDK, isolated worker runtime, local registry, manifest validation, test HTTP/probe and database collector |
| 3. AI and integrations | Evidence contracts, Python tool adapters, notifications, model adapter and change-source plugins |
| 4. Safety-controlled actions | Signed action protocol, local broker enforcement, approvals, reconciliation and independent recovery verification |
| 5. Fleet support | Per-agent plugin installations, remote/local scope, cloud adapters, compatibility and offline distribution |
| 6. Public SDK and marketplace | Conformance kit, stable releases, signed catalogue, developer documentation and managed SaaS isolation |

### Release acceptance checklist

- [ ] Native monitoring works without any optional or external monitoring plugin.
- [ ] Plugin lifecycle preserves tenant isolation and exact release/installation revisions.
- [ ] Schema validation rejects malformed inputs and outputs.
- [ ] Core services continue to operate after plugin crash or timeout.
- [ ] No plugin can directly access Tagent's internal stores or unrestricted infrastructure.
- [ ] An expired or revoked worker identity is denied by the broker.
- [ ] Cross-tenant and unauthorized destination tests fail closed.
- [ ] Evidence is linked to verified provenance and missing coverage is visible.
- [ ] Read-only plugins cannot execute mutable operations.
- [ ] Observer, approval and bounded auto modes are enforced independently of AI.
- [ ] Action retries cannot duplicate non-idempotent changes.
- [ ] Native independent recovery verification is required before resolution.
- [ ] Phone, chat and email adapters distinguish delivery from acknowledgement.
- [ ] Self-hosted and air-gapped users can use signed local plugin packages.
- [ ] Developer examples and generated SDK pass contract/conformance tests.
- [ ] Plugin management API and public documentation are updated together.

---

**Design boundary:** This document proposes Tagent's Plugin SDK, not a deployed SDK or finished marketplace. All new routes, manifest fields, runtime interfaces, permission names, commands and integration examples must be reviewed, implemented and tested before they become stable contracts. The architecture deliberately preserves native Tagent observability and independent safety control while making the platform extensible.
