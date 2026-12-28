# Tagent API Reference

> **Incidents happen. Tagent handles them.**

**API version:** v1 (proposed)  
**Status:** Design contract; not a verified deployed API  
**Related documents:** [Vision](vision.md) · [Architecture](architecture.md) · [Technology stack](technology-stack.md) · [Roadmap](roadmap.md)

## Table of contents

1. [API design and base URL](#1-api-design-and-base-url)
2. [Authentication and authorization](#2-authentication-and-authorization)
3. [Common request and response conventions](#3-common-request-and-response-conventions)
4. [API Gateway and authentication](#4-api-gateway-and-authentication)
5. [Fleet, agents and infrastructure discovery](#5-fleet-agents-and-infrastructure-discovery)
6. [Native telemetry ingestion](#6-native-telemetry-ingestion)
7. [Native observability and SLOs](#7-native-observability-and-slos)
8. [Service topology and incidents](#8-service-topology-and-incidents)
9. [Multi-agent AI and operational knowledge](#9-multi-agent-ai-and-operational-knowledge)
10. [Remediation, policies and verification](#10-remediation-policies-and-verification)
11. [Notifications, on-call and Night Guardian](#11-notifications-on-call-and-night-guardian)
12. [AI SRE meetings and voice](#12-ai-sre-meetings-and-voice)
13. [Enterprise administration and SaaS](#13-enterprise-administration-and-saas)
14. [Internal events, gRPC and WebSockets](#14-internal-events-grpc-and-websockets)
15. [End-to-end incident API workflow](#15-end-to-end-incident-api-workflow)
16. [Security and implementation acceptance criteria](#16-security-and-implementation-acceptance-criteria)

## 1. API design and base URL

Tagent exposes a versioned REST API for its web dashboard, CLI and approved integrations. Its internal services and distributed agents use typed APIs, durable event streams and authenticated gRPC connections where suitable.

The proposed development base URL is:

```text
http://localhost:8080/v1
```

Production deployments must use the customer's configured HTTPS endpoint, for example `https://tagent.example.com/v1`. These are example addresses, not currently published endpoints.

Tagent's API must support both self-hosted and managed SaaS installations, native monitoring and observability, single-cloud and multi-cloud fleets, independent Kubernetes clusters and authorised external infrastructure. No standalone monitoring system is required.

### Service ownership

| API owner (initial microservice) | Domains |
|---|---|
| api-gateway | Access, organisation, registration, fleet and administration |
| telemetry-ingestion | Native metric, log, span and event ingestion |
| observability-engine | Native queries, rules, synthetics, SLOs and health |
| incident-engine | Service topology, incidents, reports and impact |
| ai-engine | Multi-agent investigation, model gateway, knowledge, chat |
| remediation-engine | Policy, proposals, approval, action and verification |
| notification-engine | Integrations, telephone, on-call and escalation |

The optional voice meeting, identity, model, billing and other dedicated service components can be extracted later. Preserve public contracts when splitting services.

## 2. Authentication and authorization

### Human and service authentication

Use OIDC for interactive authentication, short-lived API access tokens and approved service identities. A client passes a bearer access token, never an identity provider password or cloud administrator credential.

```http
Authorization: Bearer <ACCESS_TOKEN>
Content-Type: application/json
Accept: application/json
X-Request-ID: <CLIENT_REQUEST_ID>
```

Tenant context is derived from an authenticated session or trusted, authorised tenant selection. The API must not trust a caller-supplied tenant ID merely because it appears in a header/body.

### Agent authentication

A local agent enrolls with a single-use, short-lived, cluster-scoped proof. It then uses a renewable agent identity and authenticated outbound mTLS connection. Bind identity to tenant, cluster, allowed capabilities and registered certificate. An agent must not use user credentials or have unrestricted access to customer cloud accounts.

### Permission scopes

| Scope | Intended authority |
|---|---|
| fleet:read | Authorised infrastructure and cluster inventory |
| fleet:manage | Agent enrollment, revocation and scoped connector configuration |
| telemetry:read | Authorised native telemetry queries |
| telemetry:write | Agent-bound ingestion only |
| rules:manage | Alert rules, probes and SLO configuration |
| incidents:read | Incident state, evidence and reports |
| incidents:manage | Incident lifecycle and investigation requests |
| ai:use | Scoped AI questions and investigations |
| ai:manage | Model routing and approved model credentials |
| remediation:propose | Submit action proposals |
| remediation:approve | Authenticated approval for permitted targets |
| remediation:execute | Constrained execution service identity |
| policy:manage | Manage automation policies and runbook configuration |
| oncall:manage | Manage authorised schedules, contacts and integrations |
| oncall:ack | Acknowledge a qualifying incident as an authorised responder |
| audit:read | Audit history with appropriate scope |
| tenant:manage | Organisation configuration and roles |
| billing:manage | Managed SaaS subscriptions and metering |

Scopes are examples; actual access combines identity, role, tenant, environment, namespace/resource ownership, action policy and data-handling rules. A scope alone does not authorise a high-impact action. Validate access in downstream services as well as the gateway.

## 3. Common request and response conventions

### Successful entity response

```json
{
  "data": {
    "id": "inc_example",
    "status": "investigating"
  },
  "meta": {
    "request_id": "req_example",
    "api_version": "v1"
  }
}
```

### Collection and pagination

List endpoints use opaque cursor pagination. A proposed default limit is 50 and maximum 200, configurable by endpoint. Query filters and ordering are explicit; do not silently return incomplete totals.

```http
GET /v1/incidents?status=investigating&limit=50&cursor=<OPAQUE_CURSOR>
```

```json
{
  "data": [{"id": "inc_example", "status": "investigating"}],
  "meta": {
    "request_id": "req_example",
    "api_version": "v1",
    "next_cursor": null,
    "has_more": false
  }
}
```

### Asynchronous operations

Long-running investigations, remediation, exports, tests, discovery jobs and meetings can return HTTP 202 Accepted with a job ID, not a success assertion.

```json
{
  "data": {
    "job_id": "job_example",
    "status": "queued",
    "status_url": "/v1/jobs/job_example"
  },
  "meta": {
    "request_id": "req_example",
    "api_version": "v1"
  }
}
```

Use `GET /v1/jobs/{job_id}` to retrieve durable state and scoped result references. Terminal job states include succeeded, failed, cancelled and expired. Action execution and recovery verification have separate statuses.

### Errors

```json
{
  "error": {
    "code": "POLICY_DENIED",
    "message": "This action is outside the approved remediation scope.",
    "details": []
  },
  "meta": {
    "request_id": "req_example",
    "api_version": "v1"
  }
}
```

| HTTP status | Meaning |
|---|---|
| 200 | Successful read or operation |
| 201 | Resource created |
| 202 | Accepted for asynchronous processing |
| 204 | Successful operation with no response body |
| 400 | Malformed input |
| 401 | Missing or invalid authentication |
| 403 | Authenticated but not authorised or policy denied |
| 404 | Resource not found or outside permitted scope, as appropriate |
| 409 | State/version conflict or idempotency-key conflict |
| 413 | Payload exceeds configured limits |
| 422 | Valid JSON but invalid semantic parameters |
| 429 | Rate or tenant quota exceeded |
| 500 | Unexpected internal failure |
| 503 | A required subsystem is unavailable |

Production errors must not expose stack traces, secrets or other tenants' identifiers. Return Retry-After on applicable rate-limit and temporary overload responses.

### Idempotency, concurrency and timestamps

- Use `Idempotency-Key` on requests that can schedule an investigation, send a notification, approve or initiate remediation.
- Bind an idempotency key to authenticated tenant, caller, method, route and request fingerprint. A different payload with the same key returns 409.
- Use resource revisions and conditional headers such as If-Match for changes to policies, approval state and mutable configuration.
- Timestamps are UTC ISO 8601 strings; time filters use explicitly bounded start/end ranges.
- IDs in examples are synthetic, opaque identifiers, not production IDs.
- Native telemetry timestamps represent observed event time; separate ingestion time and data freshness.
- Rate limits, payload maxima and data retention are installation-specific. Retries for mutations must reuse the idempotency key.

## 4. API Gateway and authentication

| Method | Endpoint | Purpose / required authority |
|---|---|---|
| GET | /v1/health/live | Process liveness; restricted health endpoint |
| GET | /v1/health/ready | Readiness for traffic; restricted health endpoint |
| GET | /v1/version | API and component compatibility versions |
| GET | /v1/me | Authenticated identity, tenant context and effective roles |
| GET | /v1/me/permissions | Effective permission summary |
| POST | /v1/auth/refresh | Refresh supported session, if Tagent owns token refresh |
| POST | /v1/auth/logout | End applicable local session |
| GET | /v1/jobs/{id} | Read authorised asynchronous job state |
| POST | /v1/jobs/{id}/cancel | Request authorised cancellation where supported |

Identity provider login and callback routes depend on deployment configuration. Never collect third-party login passwords through the Tagent API. Cancellation is best-effort for queued operations and cannot undo an action already performed.

## 5. Fleet, agents and infrastructure discovery

| Method | Endpoint | Purpose | Scope |
|---|---|---|---|
| GET | /v1/fleet/summary | Fleet totals, health and freshness | fleet:read |
| GET | /v1/fleet/clusters | List authorised clusters | fleet:read |
| GET | /v1/fleet/clusters/{id} | Cluster details and health | fleet:read |
| GET | /v1/fleet/clusters/{id}/namespaces | Discover namespaces | fleet:read |
| GET | /v1/fleet/clusters/{id}/nodes | Discover nodes and status | fleet:read |
| GET | /v1/fleet/clusters/{id}/resources | Filtered Kubernetes resource inventory | fleet:read |
| GET | /v1/fleet/clusters/{id}/coverage | Actual signal and connector coverage | fleet:read |
| POST | /v1/fleet/clusters/{id}/discover | Request scoped discovery job | fleet:manage |
| POST | /v1/agents/enrollment-tokens | Issue one-time enrollment proof | fleet:manage |
| POST | /v1/agents/enroll | Exchange scoped enrollment proof | enrollment identity |
| POST | /v1/agents/{id}/heartbeat | Authenticated agent status | agent identity |
| POST | /v1/agents/{id}/inventory | Submit snapshot or delta | agent identity |
| GET | /v1/agents/{id} | Version, freshness, identity and capabilities | fleet:read |
| POST | /v1/agents/{id}/revoke | Revoke agent identity | fleet:manage |
| GET | /v1/cloud/accounts | Connected accounts, subscriptions and projects | fleet:read |
| POST | /v1/cloud/accounts | Register authorised cloud connector | fleet:manage |
| POST | /v1/cloud/accounts/{id}/discover | Discover permitted resources | fleet:manage |
| GET | /v1/cloud/accounts/{id}/resources | List resource inventory | fleet:read |
| GET | /v1/hosts | Registered VM/host inventory | fleet:read |
| GET | /v1/hosts/{id} | Host status and telemetry coverage | fleet:read |

### Example: create enrollment proof

```http
POST /v1/agents/enrollment-tokens
Authorization: Bearer <ACCESS_TOKEN>
Idempotency-Key: enroll-eks-prod-example
```

```json
{
  "cluster_name": "eks-production",
  "environment": "production",
  "provider": "aws",
  "region": "ap-south-1",
  "capabilities": ["inventory", "telemetry", "read_diagnostics"],
  "expires_in_seconds": 600
}
```

Illustrative HTTP 201 response:

```json
{
  "data": {
    "enrollment_id": "enr_example",
    "enrollment_token": "<ONE_TIME_ENROLLMENT_SECRET>",
    "expires_in_seconds": 600
  },
  "meta": {"request_id": "req_example", "api_version": "v1"}
}
```

The secret is shown only to the requesting authorised administrator when created. Do not log it; supply it via a protected Kubernetes Secret. The server authenticates and atomically consumes the token; agent enrollment cannot grant arbitrary capabilities. Later agent access relies on the enrolled identity and renewable credentials.

### Example: cluster health

```json
{
  "data": {
    "id": "cl_example",
    "name": "eks-production",
    "provider": "aws",
    "region": "ap-south-1",
    "connection_state": "connected",
    "workload_health": "degraded",
    "last_heartbeat_at": "2026-01-01T03:00:00Z",
    "coverage": {"metrics": "available", "logs": "available", "traces": "partial"}
  },
  "meta": {"request_id": "req_example", "api_version": "v1"}
}
```

Connection state and application health are separate. The cloud connector must obtain scoped provider identity through approved authentication mechanisms; do not accept long-lived administrative keys in ordinary inventory payloads.

## 6. Native telemetry ingestion

Tagent collectors send metrics, logs, traces and resource/change events to the native ingestion service. The ingestion identity determines the tenant and cluster; client-asserted scope cannot override it.

| Method | Endpoint | Purpose |
|---|---|---|
| POST | /v1/telemetry/batch | Mixed, typed native telemetry batch |
| POST | /v1/telemetry/metrics | Metric sample batch |
| POST | /v1/telemetry/logs | Redacted log batch |
| POST | /v1/telemetry/traces | Span batch |
| POST | /v1/telemetry/events | Infrastructure and application events |
| GET | /v1/telemetry/health | Scoped ingestion health, freshness and drop counts |

Write routes require an ingestion-scoped enrolled agent or authorised application identity. Read routes require telemetry:read. Support a standard-compatible SDK ingestion interface as an optional transport, with independent schema and authentication rules.

### Example: native mixed batch

```http
POST /v1/telemetry/batch
Content-Type: application/json
Idempotency-Key: agent-batch-example-0001
```

```json
{
  "schema_version": 1,
  "batch_id": "batch_example",
  "sent_at": "2026-01-01T03:00:05Z",
  "signals": [
    {
      "type": "metric",
      "id": "sample_example",
      "observed_at": "2026-01-01T03:00:00Z",
      "resource_uid": "pod_example",
      "name": "container_memory_usage_bytes",
      "metric_type": "gauge",
      "value": 524288000,
      "unit": "bytes",
      "attributes": {"namespace": "production", "service": "checkout"}
    },
    {
      "type": "log",
      "id": "log_example",
      "observed_at": "2026-01-01T03:00:01Z",
      "resource_uid": "pod_example",
      "severity": "error",
      "body": "Dependency connection timed out",
      "attributes": {"namespace": "production", "service": "checkout"}
    }
  ]
}
```

Illustrative HTTP 202 response after durable acceptance:

```json
{
  "data": {
    "batch_id": "batch_example",
    "accepted": 2,
    "rejected": 0,
    "status": "buffered"
  },
  "meta": {"request_id": "req_example", "api_version": "v1"}
}
```

Metric counters and histogram distributions require their corresponding typed schemas, not just a floating-point value. Span payloads carry trace ID, span ID, parent ID (optional), operation, duration, and resource attributes. Event payloads have type, severity, timestamp and resource reference.

Validate all records and account for rejected items. Deny cross-tenant identifiers, limit cardinality, apply batching and backpressure, remove sensitive values and record drop counts. A durable ingestion receipt does not imply the data is immediately queryable. Retrying with the same batch ID must not duplicate accepted signals.

## 7. Native observability and SLOs

| Method | Endpoint | Purpose |
|---|---|---|
| POST | /v1/query/metrics | Bounded metrics aggregation and range query |
| POST | /v1/query/logs | Time-bounded log search |
| POST | /v1/query/traces | Trace search by time, service and status |
| GET | /v1/traces/{id} | Authorised trace tree |
| POST | /v1/query/events | Native infrastructure/change event search |
| GET | /v1/observability/overview | Health aggregation and freshness |
| GET | /v1/observability/coverage | Supported and unavailable signal sources |
| GET | /v1/dashboards | List native dashboards |
| POST | /v1/dashboards | Create dashboard with validated widgets |
| PATCH | /v1/dashboards/{id} | Update scoped dashboard |
| GET | /v1/alert-rules | List configured alert rules |
| POST | /v1/alert-rules | Define deterministic alert |
| PATCH | /v1/alert-rules/{id} | Change scoped rule |
| POST | /v1/alert-rules/{id}/test | Evaluate against historical data |
| GET | /v1/alerts | List alert lifecycle records |
| GET | /v1/synthetics | List configured native probes |
| POST | /v1/synthetics | Create approved scoped probe |
| POST | /v1/synthetics/{id}/run | Execute an authorised probe |
| GET | /v1/slos | List service-level objectives |
| POST | /v1/slos | Create SLO measurement definition |
| GET | /v1/slos/{id}/status | SLI, objective, budget and measurement freshness |

Telemetry reads require telemetry:read and configuration changes require rules:manage or another scoped dashboard role. Synthetic targets must be authorised and protected against unrestricted network probing and SSRF. Do not build a generic URL fetcher that may reach arbitrary internal or metadata endpoints.

### Example metrics query

```json
{
  "metric": "http_requests_total",
  "operation": "rate",
  "start": "2026-01-01T02:55:00Z",
  "end": "2026-01-01T03:05:00Z",
  "step_seconds": 60,
  "rate_window_seconds": 300,
  "filters": {"cluster_id": "cl_example", "service": "checkout"},
  "group_by": ["service", "status_class"]
}
```

HTTP 200 response:

```json
{
  "data": {
    "series": [
      {
        "labels": {"service": "checkout", "status_class": "5xx"},
        "unit": "requests/s",
        "points": [{"timestamp": "2026-01-01T03:00:00Z", "value": 12.4}]
      }
    ],
    "freshness_seconds": 12,
    "partial": false
  },
  "meta": {"request_id": "req_example", "api_version": "v1"}
}
```

Metric names and units are illustrative. Support a typed query schema with allowed operations rather than execute arbitrary SQL received from the UI. Restrict time windows, grouping cardinality, scanned bytes and result points; null/missing samples must not be silently converted to zero.

### Example SLO

```json
{
  "service_id": "svc_checkout",
  "name": "Checkout availability",
  "objective": 0.999,
  "window_days": 30,
  "indicator": {
    "type": "request_success_ratio",
    "metric": "http_requests_total",
    "good_filters": {"outcome": "success"},
    "eligible_filters": {"service": "checkout"}
  }
}
```

The underlying measurement must define eligible requests, exclusions, missing telemetry behaviour and counter resets. Ratio-based objectives are not necessarily equivalent to time-based downtime.

## 8. Service topology and incidents

| Method | Endpoint | Purpose / scope |
|---|---|---|
| GET | /v1/services | List logical services (fleet:read) |
| GET | /v1/services/{id} | Service details, ownership and health |
| GET | /v1/services/{id}/topology | Evidence-backed upstream/downstream graph |
| GET | /v1/services/{id}/risk | Explainable risk assessment |
| PATCH | /v1/services/{id}/ownership | Update authorised ownership |
| GET | /v1/incidents | Filter incident records (incidents:read) |
| POST | /v1/incidents | Create an authorised manual incident |
| GET | /v1/incidents/{id} | Incident detail and overall state |
| GET | /v1/incidents/{id}/timeline | Chronological events, evidence and actions |
| GET | /v1/incidents/{id}/evidence | Scoped evidence references |
| GET | /v1/incidents/{id}/blast-radius | Affected and potentially affected services |
| GET | /v1/incidents/{id}/investigations | Independent agent reports |
| POST | /v1/incidents/{id}/investigate | Start bounded investigation |
| POST | /v1/incidents/{id}/acknowledge | Authenticated incident acknowledgement |
| POST | /v1/incidents/{id}/escalate | Request policy-routed escalation |
| POST | /v1/incidents/{id}/resolve | Request resolution subject to verification and authority |
| GET | /v1/incidents/{id}/report | Evidence-linked incident report |
| POST | /v1/incidents/{id}/report/export | Asynchronous authorised report export |

Incident writes require incidents:manage or the purpose-specific scope. A resolution request cannot bypass verification or declare an infrastructure action successful. Manual resolution may record an explicitly reviewed result and reason under customer policy.

### Example incident record

```json
{
  "data": {
    "id": "inc_example",
    "severity": "P1",
    "state": "investigating",
    "title": "Checkout dependency timeouts",
    "affected_services": ["svc_checkout"],
    "detected_at": "2026-01-01T03:00:00Z",
    "root_cause": {
      "status": "unconfirmed",
      "summary": "Connection timeout to payment dependency",
      "evidence_ids": ["evidence_1"]
    },
    "investigation_ids": ["inv_example"],
    "remediation_proposal_ids": []
  },
  "meta": {"request_id": "req_example", "api_version": "v1"}
}
```

States: detected, investigating, proposed, awaiting_approval, authorised, executing, verifying, resolved, escalated. Transitions are validated server-side. Impact severity is customer-configured; do not infer root cause from alert volume alone.

## 9. Multi-agent AI and operational knowledge

| Method | Endpoint | Purpose |
|---|---|---|
| POST | /v1/incidents/{id}/investigate | Launch four-agent bounded investigation |
| GET | /v1/investigations/{id} | Workflow status and consolidated output |
| GET | /v1/investigations/{id}/reports | Four individual investigation reports |
| GET | /v1/investigations/{id}/decision | Principal AI SRE evidence, uncertainty and plan |
| POST | /v1/ai/chat | Authorised natural-language question |
| POST | /v1/ai/chat/stream | SSE streaming of authorised response |
| GET | /v1/models | Enabled model providers and capabilities (no credentials) |
| POST | /v1/models | Register an approved model configuration |
| PATCH | /v1/models/{id} | Update approved model config or routing |
| POST | /v1/models/{id}/test | Test authorised model connection |
| GET | /v1/knowledge/incidents | Retrieve validated historical knowledge |
| POST | /v1/knowledge/search | Scoped historical similarity search |
| PATCH | /v1/knowledge/{id}/review | Review or correct knowledge entry with provenance |
| GET | /v1/briefings/latest | Latest authorised operational briefing |
| POST | /v1/briefings/generate | Queue new evidence-backed briefing |

Reads and investigations require incidents:read/manage or ai:use. Model configuration requires ai:manage and approved endpoint/credential policy. Credentials are referenced by a secure secret reference and never returned in API responses. Model connection tests must not permit arbitrary internal network access.

### Example investigation request

```json
{
  "scope": {"service_ids": ["svc_checkout"]},
  "investigators": ["kubernetes", "application", "cloud_network", "deployment"],
  "mode": "read_only",
  "max_duration_seconds": 180
}
```

Investigation scope cannot exceed incident or caller permissions. The orchestrator enforces cost/time limits and passes read-only tools to the specialist agents. For uncertain diagnoses, return unresolved hypotheses, missing evidence and escalation recommendation instead of inventing facts.

### Example specialist report

```json
{
  "investigator": "application",
  "status": "completed",
  "observations": [
    {"summary": "Checkout traces contain payment dependency timeouts", "evidence_ids": ["evidence_1", "evidence_2"]}
  ],
  "hypotheses": [
    {"summary": "Payment connectivity is a plausible cause", "status": "unconfirmed"}
  ],
  "missing_evidence": ["Payment gateway routing health"],
  "recommended_diagnostics": ["Check authorised gateway health and network probes"]
}
```

The Principal AI SRE checks conflicting evidence, calculates impact and produces a structured recommendation. Agent outputs never independently authorise an infrastructure mutation.

## 10. Remediation, policies and verification

| Method | Endpoint | Purpose | Scope |
|---|---|---|---|
| POST | /v1/incidents/{id}/proposals | Submit typed remediation candidate | remediation:propose |
| GET | /v1/proposals/{id} | Review exact proposal and safety analysis | incidents:read |
| POST | /v1/proposals/{id}/dry-run | Validate bounded proposal without mutation | remediation:propose |
| POST | /v1/proposals/{id}/approve | Authenticated approval for exact revision | remediation:approve |
| POST | /v1/proposals/{id}/reject | Reject specified proposal | remediation:approve |
| POST | /v1/proposals/{id}/execute | Request durable policy-controlled execution | remediation:execute |
| GET | /v1/actions/{id} | Action state, receipts and verification | incidents:read |
| POST | /v1/actions/{id}/receipts | Agent-bound idempotent execution receipt | agent identity |
| POST | /v1/actions/{id}/verify | Queue predefined recovery validation | remediation:execute |
| POST | /v1/actions/{id}/cancel | Request cancellation where safe | remediation:execute |
| GET | /v1/policies | List scoped automation policies | policy:manage |
| POST | /v1/policies | Create versioned automation policy | policy:manage |
| PATCH | /v1/policies/{id} | Update policy with revision check | policy:manage |
| POST | /v1/policies/{id}/evaluate | Evaluate sample action without execution | policy:manage |
| GET | /v1/runbooks | List allowed versioned runbooks | incidents:read |
| POST | /v1/runbooks | Register reviewed runbook | policy:manage |
| POST | /v1/automation/kill-switch | Disable scoped automated execution | policy:manage |

An operator does not gain execution scope merely by being able to approve a proposal. The workflow executor has a constrained service identity, while local agent policy prevents unapproved actions.

### Example: typed remediation proposal

```json
{
  "action_type": "rollback_deployment",
  "target": {
    "cluster_id": "cl_example",
    "namespace": "production",
    "resource_uid": "deploy_checkout_example",
    "observed_resource_version": "42"
  },
  "parameters": {
    "approved_revision": "rev_previous",
    "execution_path": "deployment_owner"
  },
  "evidence_ids": ["evidence_3", "evidence_4"],
  "reason": "Regression correlated with recent release",
  "risk": "requires_evaluation",
  "expires_at": "2026-01-01T03:15:00Z",
  "preconditions": ["rollback_compatible", "known_good_revision", "owner_policy_permits"],
  "verification": {
    "runbook": "checkout_recovery",
    "window_seconds": 300
  }
}
```

A proposal is untrusted input, including if produced by Tagent AI. The deterministic policy engine independently evaluates target, action, risk, scope, current mode and preconditions. For a GitOps-managed workload, request rollback through the authorised deployment owner to avoid configuration drift. Migration compatibility, downstream risk and rollback viability must be checked.

### Example approval

```http
POST /v1/proposals/prop_example/approve
Authorization: Bearer <ACCESS_TOKEN>
Idempotency-Key: approve-example-001
If-Match: "proposal-revision-3"
```

```json
{
  "proposal_revision": 3,
  "decision": "approve",
  "reason": "Reviewed compatible rollback and verification plan"
}
```

Approval is bound to the exact immutable action parameters, target and revision, and expires per policy. The server captures the authenticated approver, not an identity supplied by the caller. Sensitive actions may require step-up authentication or multi-person review. If the target or proposal changes, obtain a new evaluation and approval.

### Execution and verification

Execution receives only a signed, expiring, typed action request over an authenticated protected agent channel. Re-check local policy, resource version, kill-switch and preconditions. Use stable idempotency keys, locks, attempt limits and error handling.

```json
{
  "data": {
    "id": "act_example",
    "proposal_id": "prop_example",
    "execution_status": "succeeded",
    "verification_status": "pending",
    "receipt_id": "receipt_example"
  },
  "meta": {"request_id": "req_example", "api_version": "v1"}
}
```

Execution success is not incident resolution. Native metrics, readiness, synthetic tests, user-facing success rates and agreed recovery thresholds determine verification. A failed verification stops retries or escalates according to policy. An observer-mode tenant must not execute mutable actions.

## 11. Notifications, on-call and Night Guardian

| Method | Endpoint | Purpose |
|---|---|---|
| GET | /v1/integrations | List communication integrations without secrets |
| POST | /v1/integrations | Register scoped Slack, Teams, email, SMS or telephone integration |
| PATCH | /v1/integrations/{id} | Change authorised integration configuration |
| POST | /v1/integrations/{id}/test | Send explicitly configured test notification |
| GET | /v1/oncall/schedules | List on-call rotations |
| POST | /v1/oncall/schedules | Define team schedule, primary, backup, time zone and overrides |
| PATCH | /v1/oncall/schedules/{id} | Change approved schedule |
| GET | /v1/oncall/escalation-policies | List routing policies |
| POST | /v1/oncall/escalation-policies | Configure severity, sequence and timing |
| POST | /v1/oncall/acknowledge | Acknowledge incident as authorised responder |
| GET | /v1/incidents/{id}/notifications | Notification attempts and acknowledgements |
| POST | /v1/incidents/{id}/notifications | Request policy-scoped notification |
| GET | /v1/guardian/config | Read Night Guardian profile |
| PATCH | /v1/guardian/config | Configure overnight policies |
| GET | /v1/guardian/status | Current mode, last cycle and incident status |
| POST | /v1/webhooks/telephony/{provider} | Receive verified provider delivery/call callback |

Configuration routes use oncall:manage; reads are restricted to appropriate incident/on-call roles. Night Guardian changes also require relevant automation policy authority. Provider callbacks require signature verification, replay protection and correct tenant/integration binding; the provider callback itself cannot approve a remediation.

### Example escalation policy

```json
{
  "name": "Production critical incidents",
  "severity": "P1",
  "team_id": "team_platform",
  "steps": [
    {"channel": "phone", "recipient": "primary_oncall", "ack_timeout_seconds": 60},
    {"channel": "phone", "recipient": "secondary_oncall", "ack_timeout_seconds": 60},
    {"channel": "phone", "recipient": "incident_commander", "ack_timeout_seconds": 120}
  ],
  "parallel_channels": ["slack", "email"],
  "stop_on_acknowledgement": true
}
```

The example timings are configurable, not a guarantee. Contact routing uses approved records, schedules, consent and notifications. Calls and messages are rate-limited. Incident severity governs whether immediate phone escalation is appropriate. Start investigation concurrently with initial notification, and update the existing incident thread.

## 12. AI SRE meetings and voice

| Method | Endpoint | Purpose |
|---|---|---|
| POST | /v1/meetings | Create authenticated AI SRE briefing session |
| GET | /v1/meetings/{id} | Meeting metadata, state and permitted capabilities |
| POST | /v1/meetings/{id}/join | Issue short-lived participant connection credentials |
| POST | /v1/meetings/{id}/questions | Ask text/voice-transcribed question |
| GET | /v1/meetings/{id}/transcript | Retrieve transcript if enabled and authorised |
| POST | /v1/meetings/{id}/end | Close the authenticated meeting |

Meeting and voice APIs require ai:use and appropriate access to referenced incidents. Voice and avatar streaming can use WebRTC with short-lived session credentials; STT/TTS providers follow tenant policy. Recording and transcription require configured consent and retention rules. Answers must use verified reports and live scoped queries, with uncertainty communicated. An avatar is not a human SRE or approval authority.

## 13. Enterprise administration and SaaS

| Method | Endpoint | Purpose |
|---|---|---|
| GET | /v1/organisations/current | Current tenant configuration |
| PATCH | /v1/organisations/current | Update authorised tenant settings |
| GET | /v1/teams | List teams |
| POST | /v1/teams | Create team |
| PATCH | /v1/teams/{id} | Update team and ownership policies |
| GET | /v1/users | List authorised users |
| POST | /v1/users/invitations | Invite user with scoped role |
| PATCH | /v1/users/{id}/roles | Change authorised role assignment |
| GET | /v1/audit/events | Scoped audit trail |
| GET | /v1/retention/policies | View data retention |
| PATCH | /v1/retention/policies/{id} | Authorised retention update |
| POST | /v1/data/exports | Request scoped export |
| POST | /v1/data/deletion-requests | Request reviewed data deletion |
| GET | /v1/billing/subscription | Managed SaaS subscription details |
| GET | /v1/billing/usage | Tenant usage metering summary |
| GET | /v1/billing/invoices | Tenant invoice history |
| POST | /v1/billing/portal-session | Start approved payment provider portal session |

Administration routes require tenant:manage or purpose-specific scopes; audit requires audit:read and billing requires billing:manage. Billing routes are planned for managed SaaS, not required in self-hosted core. Use payment provider hosted flows for payment details, and verified callbacks for billing state. Do not accept arbitrary invoice status updates from a UI or expose full card details.

Data deletion requests are high-impact, audited workflows with scope review and required approval. They are not generic infrastructure deletion endpoints.

## 14. Internal events, gRPC and WebSockets

### Event envelope

Aligned with the proposed architecture, publish events through a durable NATS JetStream stream using a versioned envelope.

```json
{
  "event_id": "evt_example",
  "schema_version": 1,
  "event_type": "incident.detected",
  "tenant_id": "tenant_example",
  "cluster_id": "cl_example",
  "resource_uid": "pod_example",
  "occurred_at": "2026-01-01T03:00:00Z",
  "correlation_id": "inc_example",
  "source": "incident-engine",
  "evidence_ids": ["evidence_example"]
}
```

| Event family | Producer | Expected consumers |
|---|---|---|
| resource.discovered | Agent/discovery | Fleet, topology |
| telemetry.accepted | Ingestion | Observability |
| alert.firing | Observability | Incident correlation |
| incident.detected | Incident engine | AI and notification |
| investigation.completed | AI engine | Incident engine |
| remediation.proposed | AI / remediation | Policy and incident engine |
| action.authorised | Policy engine | Remediation executor |
| action.executed | Local executor / remediation | Verification and incident engine |
| recovery.verified | Verification | Incident, knowledge and notification |
| notification.delivered | Notification engine | Incident timeline |

Consumers validate source identity, tenant and schema. Enforce ordered state transitions per incident/action aggregate; do not rely on broker-wide ordering. Deduplicate by event ID, handle redelivery with idempotent consumers, backoff and dead-letter handling. Privileged action commands travel only through authenticated signed action channels, not unauthenticated general telemetry topics.

### Proposed gRPC contracts

| Service | RPC concepts |
|---|---|
| AgentControl | Enroll, Heartbeat, StreamInventory, ReceiveSignedActions, SubmitActionReceipt |
| TelemetryIngest | PushMetricBatch, PushLogBatch, PushSpanBatch, PushEventBatch |
| Diagnostics | RequestScopedSnapshot, FetchEvidence |
| Workflow | StartInvestigation, RequestAction, VerifyRecovery |

Use versioned Protobuf messages, mutual authentication and per-agent scope. Actual generated RPC method names and schemas should live under the repository's api/proto directory.

### WebSocket live updates

Illustrative endpoint: `wss://tagent.example.com/v1/ws`. Authenticate during connection setup using a protected session or short-lived connection ticket. Avoid long-lived tokens in URLs. Validate channel subscriptions and reauthorise them when session permissions change.

```json
{
  "type": "incident.updated",
  "sequence": 17,
  "payload": {
    "incident_id": "inc_example",
    "state": "verifying"
  }
}
```

WebSocket/SSE deliveries are live convenience signals, not the durable source of truth. On disconnect or missed sequence, reconnect and refresh state through authorised REST APIs. Subscribers may only receive permitted tenant and resource events.

## 15. End-to-end incident API workflow

```mermaid
sequenceDiagram
    participant Agent as Tagent Agent
    participant Ingest as Telemetry Ingestion
    participant Inc as Incident Engine
    participant AI as Multi-Agent Engine
    participant Rem as Remediation Engine
    participant Eng as Authorised Engineer
    participant Obs as Native Observability
    Agent->>Ingest: POST /telemetry/batch
    Ingest-->>Inc: Native alert event via processing
    Inc->>AI: Start scoped investigation
    AI-->>Inc: Evidence-linked reports and probable cause
    Inc->>Rem: Create typed proposal
    Rem->>Rem: Evaluate deterministic policy
    alt Approval required
        Rem->>Eng: Request secure approval
        Eng->>Rem: Approve exact proposal revision
    else Pre-authorised action
        Rem->>Rem: Check all action preconditions
    end
    Rem->>Agent: Deliver signed authorised action
    Agent-->>Rem: Submit execution receipt
    Rem->>Obs: Run recovery verification
    Obs-->>Inc: Recovery evidence
    Inc-->>Eng: Verified resolution or escalation
```

Example cURL commands for a future compatible implementation:

```bash
BASE_URL="https://tagent.example.com/v1"

curl -sS "$BASE_URL/fleet/clusters" \
  -H "Authorization: Bearer $TAGENT_TOKEN"

curl -sS "$BASE_URL/incidents?status=investigating" \
  -H "Authorization: Bearer $TAGENT_TOKEN"

curl -sS -X POST "$BASE_URL/incidents/inc_example/investigate" \
  -H "Authorization: Bearer $TAGENT_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: investigate-example-001" \
  -d '{"mode":"read_only","max_duration_seconds":180}'
```

Use an authorised token from a secure environment; never commit tokens into Git. The sample base URL and resource IDs are placeholders. The example does not cause any actual incident or remediation.

## 16. Security and implementation acceptance criteria

Before publishing v1:

- [ ] Define machine-readable OpenAPI schemas, versioned Protobuf definitions and contract tests.
- [ ] Implement and verify API gateway, service and agent authentication plus downstream tenant authorisation.
- [ ] Test tenant isolation across every list, query, event, database and object reference.
- [ ] Validate pagination, schema, timestamps, quota enforcement and backpressure.
- [ ] Verify native telemetry ingestion, query correctness and coverage indicators without external monitoring products.
- [ ] Bound model access, model routing, evidence retrieval and diagnostics; test prompt injection and malicious data.
- [ ] Validate remediation policy, immutable scope, secure approvals, signature verification, idempotency, locks, preconditions and kill-switch.
- [ ] Verify that successful infrastructure execution cannot bypass service recovery checks.
- [ ] Test call and webhook authentication, explicit acknowledgement, retry deduplication and escalation.
- [ ] Validate recording consent and tenant-scoped voice/AI session access.
- [ ] Test compatibility, backup and restore, failure recovery, logging redaction and secret handling.
- [ ] Maintain an OpenAPI changelog, deprecation policy and integration examples as actual APIs become available.

**Design boundary:** This is the proposed API reference for the new Tagent architecture, not an extraction from a live API or proof that endpoints are implemented. Validate request schemas, response models, permissions, status codes and availability against implementation before publishing a stable SDK.
