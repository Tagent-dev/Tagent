# Tagent — Feature Roadmap

> **Incidents happen. Tagent handles them.**

**Product:** Autonomous AI SRE Platform  
**Strategy:** Open-source and self-hosted first; managed SaaS later  
**Status:** New product roadmap — all items below are planned until verified by implementation and testing.

## 1. Product direction

Tagent is a complete autonomous AI SRE that lives inside an organisation's infrastructure. Its new product direction is to provide its own native observability, discover the entire authorised environment, investigate incidents through multiple AI agents, safely fix eligible problems, escalate to engineers, and continuously learn from verified outcomes.

Tagent must work without requiring customers to install Prometheus, Grafana, EFK, Datadog, or another standalone observability platform. It ships its own collectors, telemetry storage, query engine, alerting, dashboards and incident management. Standard protocols and embedded libraries may be used internally without requiring separate customer-managed monitoring systems.

It must support start-ups, enterprises, single-cloud, multi-cloud, multi-cluster, private data centres, and hybrid infrastructure.

## 2. Roadmap at a glance

| Phase | Focus | Target outcome |
|---|---|---|
| 1 | Core platform and native collectors | Install Tagent in Kubernetes and discover infrastructure. |
| 2 | Native observability engine | Metrics, logs, traces, alerts and health dashboards without external monitoring tools. |
| 3 | Multi-agent intelligence | Evidence-backed investigation and proposed remediation. |
| 4 | Safe autonomous remediation | Policy-controlled execution and verified recovery. |
| 5 | Night Guardian and on-call | Continuous response, calls, escalation and notifications. |
| 6 | Enterprise fleet and cloud intelligence | Multi-cloud, multi-cluster, VM and on-premises coverage. |
| 7 | Operational knowledge and AI SRE meetings | Interactive briefings, incident memory and prevention. |
| 8 | Enterprise reliability and security | High availability, governance, private deployment and scale. |
| 9 | Managed SaaS | Commercial control plane with enterprise tenant management and billing. |
| 10 | Advanced autonomous SRE | Proactive risk detection, safe optimisation and resilience engineering. |

Phases are ordered dependencies, not committed dates or release versions. Implementation status must be validated against the actual repository and test results before marking work complete.

```mermaid
flowchart TD
    A[Core platform and native collectors] --> B[Native observability]
    B --> C[Multi-agent investigations]
    C --> D[Safe remediation and verification]
    D --> E[Night Guardian and on-call]
    E --> F[Multi-cloud and fleet intelligence]
    F --> G[Knowledge and AI SRE meetings]
    G --> H[Enterprise reliability and security]
    H --> I[Managed SaaS]
    I --> J[Advanced autonomous SRE]
```

## 3. Phase 1 — Core platform and native collectors

**Objective:** A reliable, self-contained, read-only installation inside a customer's Kubernetes cluster.

### Distribution and onboarding

- [ ] Publish versioned Tagent container images and Helm charts.
- [ ] Provide an all-in-one installation profile for a single cluster.
- [ ] Implement lightweight remote cluster connector and registration protocol.
- [ ] Create a control-plane API, authentication and basic role-based permissions.
- [ ] Add installation status, onboarding, configuration and diagnostics pages.
- [ ] Support secure enrollment, agent heartbeats and automatic token/certificate rotation.
- [ ] Document minimum resource requirements, upgrades and uninstall.
- [ ] Publish local development environment and reproducible tests.

### Native resource discovery

- [ ] Discover namespaces, nodes, pods, containers and workload ownership.
- [ ] Discover Deployments, StatefulSets, DaemonSets, Jobs and CronJobs.
- [ ] Discover Services, EndpointSlices, Ingress, autoscalers and network policies.
- [ ] Discover persistent volumes, claims, and storage classes.
- [ ] Track Kubernetes events, resource versions and configuration changes.
- [ ] Implement inventory reconciliation, watch reconnects and stable resource identifiers.
- [ ] Build an initial cluster and application inventory.
- [ ] Show disconnected agents, stale data and unavailable permissions.

### Acceptance criteria

A clean Kubernetes installation discovers real authorised resources through Tagent alone, provides an inventory dashboard, and requires no external observability stack or cluster-admin credentials.

## 4. Phase 2 — Native observability engine

**Objective:** Build Tagent's own monitoring and observability platform rather than integrating a standalone monitoring stack.

### Collection and processing

- [ ] Native Kubernetes, node, container and application signal collectors.
- [ ] Native CPU, memory, disk, network and resource utilisation collection.
- [ ] Native log collection, rotation handling, multiline parsing and checkpointing.
- [ ] Tagent SDK or compatible ingestion interface for application metrics and traces.
- [ ] Native synthetic DNS, TCP, TLS and HTTP probes.
- [ ] Native collection of Kubernetes events and approved audit/change records.
- [ ] Ingestion validation, resource enrichment, unit normalisation and timestamps.
- [ ] Buffering, deduplication, batching, backpressure, quotas and redaction.
- [ ] Optional eBPF flow discovery on supported and authorised hosts.
- [ ] Collection failure and coverage-gap detection.

### Storage, query and native UI

- [ ] Time-series metrics storage, compression, indexes and aggregation.
- [ ] Native log segmentation, indexing, full-text filtering and live tail.
- [ ] Distributed trace ingestion, sampling, span indexing and trace exploration.
- [ ] Event storage and deployment/configuration history.
- [ ] Tagent's own query API and range/group/filter aggregation.
- [ ] Native metrics, logs, trace, health and event explorers.
- [ ] Dashboard creation, time-range controls, charts and saved views.
- [ ] Per-tenant data retention, storage quotas and downsampling.
- [ ] Correlate metrics, logs, traces, events and resource identities.

### Monitoring and alerting

- [ ] Deterministic alert rules, threshold windows and missing-data policies.
- [ ] Counter reset handling, histogram-based latency and error ratios.
- [ ] Alert lifecycle, deduplication, suppression and maintenance windows.
- [ ] Service-level indicators, service-level objectives and error budgets.
- [ ] Customer-facing synthetic service checks.
- [ ] Baselines, basic anomaly detection and data-quality indicators.
- [ ] Self-monitoring of collectors, query latency, ingestion lag and dropped samples.

### Acceptance criteria

Install Tagent on a test cluster and monitor a real application using its native dashboard alone. Demonstrate live metrics, searchable logs, trace ingestion for an instrumented application, health checks, deterministic alerts and data retention. Instrumentation and permission limitations must be clearly visible.

## 5. Phase 3 — Multi-agent AI incident intelligence

**Objective:** Detect incidents, investigate independently and explain likely root causes using verifiable evidence.

### Model gateway

- [ ] Local model provider support through Ollama or self-hosted serving endpoints.
- [ ] Optional cloud model adapters for approved AI providers.
- [ ] Customer-controlled model credentials, routing, context limits and budget controls.
- [ ] Local-only inference policy and redacted evidence retrieval.
- [ ] Structured model responses, timeouts, retries and bounded tool usage.
- [ ] Continue deterministic monitoring if inference is unavailable.

### Four specialist investigators

- [ ] Kubernetes SRE agent: pods, nodes, events, controllers and resources.
- [ ] Application SRE agent: logs, metrics, traces and customer impact.
- [ ] Cloud and Network SRE agent: authorised cloud, network and dependency information.
- [ ] Deployment SRE agent: releases, manifests, CI/CD and configuration changes.
- [ ] Launch investigators in parallel with independent scopes and evidence records.
- [ ] Provide read-only, typed diagnostic tools rather than unrestricted shell access.
- [ ] Record observations, likely causes, contradictions, confidence and collection gaps.

### Principal AI SRE

- [ ] Aggregate the four investigation reports.
- [ ] Compare evidence and validate competing hypotheses.
- [ ] Correlate related symptoms and identify likely root cause.
- [ ] Build a live dependency graph with confidence and timestamps.
- [ ] Estimate blast radius across services, clusters and business flows.
- [ ] Generate actionable remediation proposals and risk explanations.
- [ ] Produce incident timeline and evidence-linked reports.
- [ ] Escalate uncertain investigations instead of inventing a conclusion.

### Acceptance criteria

Demonstrate labelled incident scenarios involving failed workloads, release regressions, dependency timeouts and resource pressure. Reports must cite real collected evidence and distinguish verified facts from hypotheses.

## 6. Phase 4 — Safe autonomous remediation

**Objective:** Allow Tagent to fix eligible incidents safely and verify that the application actually recovered.

### Operating modes

- [ ] Observer mode: investigate and notify without mutations.
- [ ] Approval mode: propose an action and require authenticated approval.
- [ ] Autonomous mode: execute only explicitly authorised, bounded runbooks.
- [ ] Per-tenant, environment, cluster, namespace, service and action policies.
- [ ] Global and local emergency automation stop.

### Policy and execution

- [ ] Deterministic policy engine independent of AI model output.
- [ ] Separate observer, investigator, executor and approver identities.
- [ ] Signed, expiring, typed action requests.
- [ ] Preconditions, target identity/version checks, attempt limits and locks.
- [ ] Dry-run and impact preview.
- [ ] Durable workflows, idempotency keys and action receipts.
- [ ] Approved stateless restarts and bounded scaling runbooks.
- [ ] Compatible release rollback through the deployment owner.
- [ ] Idempotent job retry and other validated low-risk actions.
- [ ] Explicit human approval for high-risk stateful, network and infrastructure changes.
- [ ] Block production data deletion and unrestricted commands by default.

### Recovery verification

- [ ] Compare before/after metrics, events and service probes.
- [ ] Validate customer-facing health and service-level recovery.
- [ ] Define recovery deadlines, rollback and escalation conditions.
- [ ] Stop repeated unsuccessful remediation.
- [ ] Record complete audit trails and generated incident documentation.

### Acceptance criteria

Show a safe, approved incident recovery in a test environment. Verify that observer mode cannot mutate resources, unapproved actions are rejected and a successful command alone cannot resolve an incident.

## 7. Phase 5 — Night Guardian and intelligent on-call

**Objective:** Provide continuous overnight operations with reliable human escalation.

- [ ] Configurable severity and service ownership.
- [ ] On-call schedules, primary and secondary engineers, time zones and overrides.
- [ ] Slack, Teams, email, SMS and webhook notification adapters.
- [ ] Telephone integration with approved telephony providers.
- [ ] Critical-incident initial notification while investigation runs in parallel.
- [ ] Primary engineer call and explicit acknowledgement.
- [ ] Secondary and subsequent escalation if no acknowledgement.
- [ ] Configurable retries, fallback channels and durable escalation timers.
- [ ] Authenticated action approval links; voice alone cannot authorise sensitive actions.
- [ ] Night Guardian policy-based automated healing for approved incidents.
- [ ] Update incident threads with investigation, remediation and recovery outcomes.
- [ ] Stop unnecessary escalation after acknowledgement or qualifying recovery.
- [ ] Delivery receipts, rate limits and auditable incident communication.
- [ ] Morning status summary covering resolved and unresolved incidents.

### Acceptance criteria

Simulate a critical overnight incident. Confirm immediate notification, parallel investigation, primary-to-secondary escalation when unacknowledged, secure approval if needed, verified recovery and a complete report.

## 8. Phase 6 — Multi-cloud, multi-cluster and infrastructure intelligence

**Objective:** Support organisations with any authorised combination of cloud and private infrastructure.

### Fleet management

- [ ] Central control plane and remote cluster connectors.
- [ ] EKS, AKS, GKE and self-managed Kubernetes validation.
- [ ] Support multiple accounts, subscriptions, projects, regions and namespaces.
- [ ] Fleet map, cluster health, agent health and environment filters.
- [ ] Cross-cluster logical service identity and dependency discovery.
- [ ] Authenticated outbound connectivity for private clusters.
- [ ] Offline buffering, reconnect, reconciliation and duplicate-action prevention.

### Cloud and non-Kubernetes infrastructure

- [ ] AWS inventory and authorised resource/health APIs.
- [ ] Azure inventory and authorised resource/health APIs.
- [ ] GCP inventory and authorised resource/health APIs.
- [ ] Linux and supported Windows host collectors.
- [ ] Virtual machines, bare metal and authorised on-premises infrastructure.
- [ ] Managed database, cache and message-broker diagnostic connectors.
- [ ] Load balancers, gateways, DNS, VPC/VNet and cloud connectivity visibility.
- [ ] Storage, backup, replication and disaster-recovery health.
- [ ] Cloud resource identity, ownership, permission scope and change history.
- [ ] Correlate cross-cloud outages and service dependency failures.

### Deployment and change intelligence

- [ ] GitHub, GitLab and supported CI/CD event integrations.
- [ ] Kubernetes and Helm release history.
- [ ] GitOps and progressive-delivery integrations where customers use them.
- [ ] Change correlation, configuration drift and deployment risk assessment.
- [ ] Customer-approved multi-cloud recovery and traffic failover runbooks.

### Acceptance criteria

Connect independent clusters on multiple providers to one control plane without requiring public Kubernetes API endpoints. Trace a cross-cloud incident across related services and show the correct affected fleet resources.

## 9. Phase 7 — Operational memory and AI SRE meetings

**Objective:** Create a conversational AI SRE colleague that learns from verified incidents.

- [ ] Searchable, tenant-scoped incident knowledge base.
- [ ] Store evidence, root cause, resolution, verification and preventive tasks.
- [ ] Similar incident retrieval with service and environment context.
- [ ] Review, expiry and provenance of learned runbooks.
- [ ] Native incident reports and downloadable postmortems.
- [ ] Conversational infrastructure and incident queries.
- [ ] Daily briefing of fleet health, overnight incidents, fixes and remaining risks.
- [ ] Real-time speech-to-text and text-to-speech interaction.
- [ ] Optional human-like AI avatar and video meeting interface.
- [ ] Accessible captions, text mode and multilingual support where available.
- [ ] Ground meeting answers in verified records and authorised live queries.
- [ ] Recording consent, retention and privacy controls.
- [ ] Follow-up recommendations and preventive task tracking.

### Acceptance criteria

An engineer joins a morning briefing, asks what failed, why it failed, what was fixed and how recovery was verified. Tagent provides grounded answers and links to the corresponding incident evidence. The optional avatar is not required for core SRE functionality.

## 10. Phase 8 — Enterprise reliability, security and governance

**Objective:** Make Tagent trustworthy, scalable and suitable for private enterprise infrastructure.

- [ ] Enterprise identity via OIDC/SSO and granular RBAC.
- [ ] Organisation, team and namespace-level access boundaries.
- [ ] Short-lived cloud workload identities and connector credentials.
- [ ] Encryption in transit and at rest; customer-controlled secrets.
- [ ] Tenant isolation in telemetry, model requests, storage and actions.
- [ ] Prompt-injection protections for logs, tickets and other untrusted evidence.
- [ ] Policy inheritance, approval workflows and tamper-evident audit records.
- [ ] Configurable redaction, retention, residency and deletion.
- [ ] Private-network, offline and air-gapped deployment profiles where supported.
- [ ] High-availability control plane, durable queues and workflow state.
- [ ] Validated backup, restore, upgrade and disaster-recovery procedures.
- [ ] Agent/control-plane version compatibility and staged upgrades.
- [ ] Load tests, failure tests, security testing and resource budgets.
- [ ] Operational support bundles with sensitive data removed.
- [ ] Signed releases, SBOM, vulnerability management and contribution process.

Enterprise compliance claims and service guarantees require formal assessment and reproducible validation.

## 11. Phase 9 — Managed SaaS platform

**Objective:** Commercialise the same native Tagent core without replacing the open-source product.

- [ ] Managed central control plane connected to customer agents.
- [ ] Organisation onboarding and tenant provisioning.
- [ ] Tenant-specific telemetry storage, model policies and incident access.
- [ ] Subscription management, billing and usage metering.
- [ ] Usage quotas and transparent cost notifications.
- [ ] Managed regional deployments and configurable data residency.
- [ ] Enterprise SSO, advanced governance and support workflows.
- [ ] Customer-supplied model credentials or managed inference.
- [ ] Dedicated or customer-hosted control-plane options.
- [ ] Audit exports, retention controls and data export/deletion.
- [ ] Documented SaaS reliability goals and validated recovery processes.
- [ ] Preserve the open-source installation, native monitoring and core incident intelligence.

Pricing, licence selection and commercial packaging remain product decisions subject to customer discovery and cost validation.

## 12. Phase 10 — Advanced autonomous reliability

**Objective:** Evolve the platform from reactive incident response to proactive reliability improvement.

- [ ] Service reliability risk assessment with explained inputs.
- [ ] Predictive anomaly detection with measured precision and confidence.
- [ ] Change-risk intelligence and pre-deployment guardrails.
- [ ] Capacity forecasting and resource optimisation recommendations.
- [ ] Cost-aware remediation planning within authorised budgets.
- [ ] Advanced service dependency and impact simulation.
- [ ] Infrastructure digital-twin research for proposed change modelling.
- [ ] Controlled chaos validation in safe, approved environments.
- [ ] Disaster recovery readiness and backup restoration drills.
- [ ] Advanced knowledge retrieval and reviewed runbook improvement.
- [ ] Preventive engineering tasks and recurrence analysis.
- [ ] Extensible, permission-scoped plug-in and connector SDK.

These are research and development objectives, not guarantees of preventing every incident or replacing production accountability.

## 13. Definition of done

A roadmap feature becomes complete only when:

- Its intended functionality is implemented and tested.
- Documentation and configuration examples exist.
- Security, tenant isolation and permission boundaries are verified.
- It has clear failure behaviour and monitoring coverage.
- Any automated action has approved preconditions, bounded execution and recovery verification.
- No separate external observability product is mandatory for native monitoring.
- Release acceptance tests and evidence support the reported status.

## 14. Product success metrics

| Metric | Purpose |
|---|---|
| Mean time to detect | Measure detection speed. |
| Mean time to acknowledge | Measure response and escalation speed. |
| Mean time to recover | Measure actual service restoration. |
| Grounded RCA accuracy | Measure correctness and evidence quality. |
| Verified remediation success | Measure useful and safe automated recovery. |
| Remediation-induced incidents | Detect harm caused by automation. |
| False-positive and duplicate-alert rate | Measure noise reduction. |
| Incident recurrence | Measure preventive learning. |
| Telemetry coverage and freshness | Verify native observability quality. |
| Native collector overhead | Ensure monitoring does not harm customer workloads. |

Tagent's goal is to resolve eligible production incidents safely, reliably and with minimal operational toil while preserving necessary human accountability.

**Deploy. Observe. Investigate. Fix. Verify. Learn.**
