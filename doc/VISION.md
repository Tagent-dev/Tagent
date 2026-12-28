# Tagent — Product Vision

> **Incidents happen. Tagent handles them.**

**Founder:** Yaswanth Reddy Arumulla  
**Product:** Autonomous AI Site Reliability Engineer  
**Delivery model:** Open-source and self-hosted first, managed SaaS later  
**Status:** Product vision and planned capabilities  
**Revision:** Updated vision, integrating the original incident intelligence design with native observability and enterprise autonomy

## Our vision

Tagent is an autonomous AI SRE designed to live inside an organisation's infrastructure. It continuously understands applications, monitors their health, investigates incidents, identifies root causes, safely executes authorised remediation, communicates with the responsible engineers, and learns from every verified recovery.

Our ambition is to provide the operational capabilities of a senior SRE to every engineering organisation, from a startup running one Kubernetes cluster to a multinational enterprise operating hundreds of clusters across multiple clouds and private data centres.

Tagent should reduce the need for dedicated teams performing repetitive, round-the-clock production operations. Human engineers retain ownership of architectural decisions, policies, high-risk changes and incidents beyond Tagent's authority.

## The problem

Deploying an application is only the beginning. Engineering teams must continuously monitor resources, respond to alerts, investigate failures, coordinate with other teams, resolve production incidents and prevent them from recurring.

Traditional approaches often require several separate systems for metrics, logs, traces, dashboards, alerts, incident management, on-call escalation and automation. This creates operational complexity, fragmented information, alert fatigue and lengthy incident investigations. Small teams may not have the capacity to operate these systems or provide 24/7 SRE coverage.

Tagent brings this entire operational workflow together.

### Problems Tagent solves

| Problem | Tagent's proposed approach |
|---|---|
| Alert fatigue | Deduplicate alerts, correlate cascading symptoms and page only according to severity and impact. |
| Slow root cause analysis | Automatically gather and compare operational evidence in parallel. |
| Fragmented observability | Replace the need for separate monitoring products with Tagent's integrated telemetry and dashboard. |
| Manual incident response | Execute versioned, policy-approved runbooks and verify actual service recovery. |
| Lost operational knowledge | Preserve incident timelines, decisions, validated fixes and lessons in a searchable knowledge system. |
| Limited 24/7 coverage | Operate continuously, escalate critical incidents and provide daily AI SRE briefings. |
| Multi-cloud complexity | Discover and correlate incidents across cloud accounts, regions, clusters and dependencies. |

## Our mission

Make reliable production operations accessible to every organisation through one self-contained, intelligent and trustworthy AI SRE platform.

## What makes Tagent different

Tagent is not another monitoring dashboard, Kubernetes chatbot or incident-report generator.

It is designed as a complete reliability system with:

- Its own native observability, monitoring, telemetry storage, query engine, alerting and dashboards.
- Automatic infrastructure and application discovery.
- Independent multi-agent investigation and evidence-backed root cause analysis.
- Policy-controlled automated remediation and recovery verification.
- On-call management, phone escalation and communication integrations.
- Operational memory, incident learning and proactive reliability recommendations.
- An interactive AI SRE colleague that can explain its work in a voice or video briefing.

Customers should not need to deploy Prometheus, Grafana, Datadog, EFK or another standalone observability stack to start using Tagent. Tagent ships its own integrated collection and monitoring capabilities. Some custom application metrics, distributed traces and business transactions may require application instrumentation, and cloud resources require authorised connectors. Tagent must clearly report its actual monitoring coverage.

## Who Tagent serves

| Organisation | How Tagent helps |
|---|---|
| Startup | Provides accessible, continuous SRE capability without operating a fragmented monitoring stack. |
| Growing engineering team | Standardises incident response, observability, runbooks and service ownership across teams. |
| Large enterprise | Unifies fleet monitoring, investigation and remediation across clouds, regions, clusters and business units. |
| Hybrid or on-premises organisation | Supports private installations, restricted connectivity and customer-controlled inference and data. |
| Managed service provider | Helps operate multiple customer environments with appropriate tenant isolation and access controls. |

## Infrastructure independence

Tagent is designed to adapt to the customer's infrastructure, rather than require a particular cloud provider.

- Single-cloud and multi-cloud environments.
- Single-cluster and multi-cluster Kubernetes fleets.
- Amazon EKS, Azure AKS, Google GKE and self-managed Kubernetes.
- On-premises, bare-metal, virtual machines and supported non-Kubernetes workloads.
- Cloud-native databases, messaging, storage, networks and application services through authorised integrations.

A small installation can run the complete Tagent control plane and local connector in one cluster. Larger environments can operate a central Tagent control plane connected to independently managed clusters and infrastructure.

## Platform architecture at a glance

```mermaid
flowchart TD
    subgraph INFRA[Customer infrastructure]
      K[Kubernetes clusters]
      C[AWS, Azure and GCP]
      V[VMs and on-premises]
      A[Applications and data services]
    end
    K --> AG[Native Tagent collectors and connectors]
    C --> AG
    V --> AG
    A --> AG
    AG <--> CP[Central Tagent control plane]
    CP --> OBS[Native ingestion, processing, storage and queries]
    OBS --> DET[Detection and incident correlation]
    DET --> AI[Four specialist agents plus Principal AI SRE]
    AI --> GRAPH[Topology, blast radius and knowledge graph]
    AI --> ACT[Policy, remediation and verification]
    ACT --> AG
    AI --> COMM[Notification and on-call escalation]
    CP --> UX[Unified dashboard, CLI and AI SRE meetings]
```

The customer does not need to install a separate monitoring stack. The control plane includes Tagent's native observability and intelligence engines, while authorised local connectors collect information and perform scoped actions. Connections to private clusters should use authenticated outbound transport. SaaS and self-hosted editions share the same core architecture.

## The complete operating lifecycle

```mermaid
flowchart TD
    A[Install Tagent] --> B[Discover infrastructure and applications]
    B --> C[Collect native telemetry continuously]
    C --> D[Detect and correlate incidents]
    D --> E[Notify and start investigation]
    E --> F[Four specialist AI investigators]
    F --> G[Principal AI SRE reviews evidence]
    G --> H{Remediation policy}
    H -->|Authorised| I[Execute bounded remediation]
    H -->|Approval needed| J[Contact responsible engineer]
    J -->|Approved| I
    H -->|Not permitted| K[Escalate with evidence]
    I --> L[Verify service recovery]
    L -->|Recovered| M[Resolve and document]
    L -->|Not recovered| K
    M --> N[Update operational knowledge]
    N --> C
```

## Native observability

Tagent will ship a unified experience for infrastructure inventory, metrics, logs, distributed traces, Kubernetes events, synthetic probes, application dependencies, deployment changes, cloud resource health and service-level objectives.

The native monitoring engine should remain functional even when an AI model is unavailable. Deterministic alerts and health rules should continue to operate. Models are used for investigation, explanation and planning where they add value, not for processing every telemetry sample.

### Native collection and processing

- Discover Kubernetes resources, node and container health, services, namespaces, events, workloads, deployments and storage.
- Collect application and infrastructure metrics, logs, traces, audit events, service health and synthetic checks using Tagent's own collectors, optional instrumentation SDKs and authorised resource APIs.
- Normalise, enrich, deduplicate, buffer and route signals with tenant, cluster, service, resource and timestamp context.
- Store telemetry in Tagent-managed data stores, expose bounded native queries and generate dashboards without external observability products.
- Detect missing or stale telemetry, rate-limit ingestion, redact sensitive fields and track retention and monitoring overhead.
- Provide native metrics, log and trace explorers, alert rules, service-level indicators and error-budget monitoring.

Provider APIs for resource health and metrics can supplement direct collection when available. Application-specific business telemetry and complete request traces may require instrumentation. Tagent must never imply unsupported coverage.

### Incident correlation and blast radius

Tagent builds a service dependency graph using workload ownership, observed communication, service discovery, trace relationships, deployment metadata and authorised cloud inventory.

The correlation engine combines time, topology and changes to group alerts and distinguish symptoms from potential causes. Blast-radius analysis estimates affected services, namespaces, clusters, regions, dependency chains and business transactions. Results include supporting evidence, confidence justification, collection gaps and estimated versus confirmed impact.

## Multi-agent intelligence

Four specialised investigators examine an incident independently:

| Agent | Responsibility |
|---|---|
| Kubernetes SRE | Nodes, pods, workloads, events, scheduling and resource health. |
| Application SRE | Logs, metrics, traces, service errors and customer impact. |
| Cloud and Network SRE | Cloud resources, networking, databases and dependencies. |
| Deployment SRE | Releases, CI/CD, GitOps, configurations and recent changes. |

A Principal AI SRE compares the reports, validates evidence, resolves conflicting hypotheses, identifies the most likely cause and proposes a remediation plan. The system must communicate uncertainty and avoid unsupported conclusions.

### Explainable incident intelligence

The Principal AI SRE produces a consolidated report from the four independent investigations. Each report contains observations, source evidence, potential root causes, contradictions, diagnostic gaps and proposed next steps.

The decision engine considers incident severity, verified historical outcomes, business impact, operational policies and remediation risk. Reports explain why an action was recommended, the expected effect, dependencies at risk, preconditions, rollback options and verification criteria. An AI confidence score alone does not authorise an action.

### Incident knowledge graph

Maintain tenant-scoped relationships between services, resources, deployments, incidents, root causes, remediation actions, outcomes, risk factors and historical patterns. Use validated past incidents to improve future investigations and recommend previously successful runbooks.

## Trustworthy autonomy

Tagent offers three operational modes:

1. **Observer mode:** Monitor, investigate, explain and notify without modifying infrastructure.
2. **Approval mode:** Propose remediation and execute only after authenticated approval.
3. **Autonomous mode:** Execute policy-approved, bounded and verified fixes without waiting for manual intervention.

A deterministic policy engine controls permissions independently of the AI. Every action should have a defined target, preconditions, risk class, limits, rollback or escalation plan, and recovery verification.

Unsafe or unauthorised operations must never run automatically. Tagent should stop and escalate when evidence is insufficient or remediation fails.

### Remediation capabilities

Tagent should support typed and permission-scoped runbooks for eligible operations, including restarting stateless workloads, scaling within configured bounds, rolling back compatible deployments through their release owner, retrying idempotent jobs and applying approved configuration corrections.

Operations such as draining nodes, modifying autoscaling policies, restarting stateful services, changing production networking or triggering database failover require explicit additional guardrails and usually human approval. Destructive data or queue deletion and unrestricted command execution are blocked by default.

Supported execution paths can include Kubernetes APIs, Helm, GitOps workflows, CI/CD and authorised cloud or infrastructure workflows. An AI model cannot bypass the policy engine or directly change infrastructure. Every action is audited and tested against expected recovery evidence.

## On-call and incident communication

When a critical incident occurs, even at 3 AM, Tagent starts investigation and communication concurrently. It contacts the responsible on-call engineer, sends incident updates through configured tools such as Slack, Teams and email, and escalates to the next authorised person if the incident is not acknowledged.

Telephone escalation must respect configured schedules, severity, consent and acknowledgement rules. Sensitive approvals require authenticated authorisation. Tagent stops unnecessary escalation after qualifying acknowledgement or verified recovery.

### Night Guardian Mode

Night Guardian is Tagent's overnight and unattended operating profile.

- Continuously monitor health and detect critical incidents.
- Group related alerts and prevent redundant pages.
- Investigate in parallel and execute explicitly pre-authorised low-risk fixes.
- Call the primary on-call engineer for qualifying incidents, then the secondary or escalation manager if no acknowledgement is received.
- Send Slack, Teams, email, phone or ticket updates according to policy.
- Verify recovery, document actions and prepare the morning briefing.

Night Guardian does not conceal incidents. It may reduce unnecessary pages for successfully resolved low-risk incidents, but every incident, action, and outcome remains visible and auditable.

## The AI SRE colleague

Engineers should be able to join a morning briefing with Tagent through a conversational voice interface and optional human-like AI avatar.

Tagent explains what happened overnight, which agents investigated, what evidence was found, what was changed, how recovery was verified, and what remains unresolved. Engineers can ask questions about current infrastructure, previous incidents and recommendations for preventing recurrence.

Its responses must be grounded in authorised operational evidence and historical incident records.

## Operational learning

Every verified incident becomes reusable knowledge. Tagent stores the symptoms, evidence, cause, decisions, actions, recovery results and preventive recommendations. Similar incidents can retrieve relevant prior solutions, but the current environment must be checked before any action is reused.

Operational learning starts with a validated knowledge base, not uncontrolled automatic model retraining.

### Automated postmortems and prevention

For every incident, Tagent should generate a structured timeline, impact assessment, evidence-based cause, remediation steps, verification result, lessons learned and preventive follow-up tasks. Clearly distinguish verified facts from hypotheses. Approved incident reports remain searchable through the knowledge explorer.

Preventive capabilities include infrastructure drift detection, configuration risk scanning, abnormal resource trends, certificate expiry, deployment regression detection and security policy checks. Service risk scoring combines observed failure history, dependency criticality, error rates, deployment frequency and resource volatility; explain score inputs and uncertainty.

Chaos validation can exercise failure scenarios such as pod loss, resource pressure, network disruption and dependency outages in isolated test environments or explicitly authorised experiments. Use results to validate diagnostics and runbooks before enabling automatic remediation. Proactive detection and simulations help reduce risk; they cannot guarantee a failure will be predicted.

## Local and cloud AI

Customers can select local inference, approved cloud models or a hybrid approach. Tagent should not require a single model provider. Private deployments can use self-hosted models and keep sensitive evidence inside the customer's approved environment.

## Product experience

One dashboard should provide the complete operational workflow.

| Module | Purpose |
|---|---|
| Overview and Fleet | Unified health, multi-cluster topology and infrastructure inventory. |
| Native Observability | Metrics, logs, traces, events, synthetic checks and SLOs. |
| Service Dependency Graph | Upstreams, downstreams, traffic paths and blast radius. |
| Incident Dashboard | Active and historical incidents, severity, impact and timelines. |
| Root Cause Explorer | Evidence, independent AI reports, changes and hypotheses. |
| Remediation Center | Proposals, approvals, execution history, rollback and verification. |
| Incident Knowledge Explorer | Historical incidents, similar failures and validated remediation outcomes. |
| Risk and Reliability | Preventive risks, service scoring, capacity trends and resilience validation. |
| On-Call Center | Schedules, escalation policies, contact and notification outcomes. |
| AI SRE Workspace | Natural language questions, voice conversations and morning meetings. |
| Governance | Security, policies, permissions, audit logs and integrations. |
| Settings | Models, telemetry retention, connections, organisations and SaaS billing. |

### Command-line experience

The CLI should support day-to-day operations as well as automation. These commands are proposed examples, not a claim that the CLI is already published.

```bash
# Connect an authorised cluster
tagent connect --cluster production

# View incidents
tagent incidents

# Investigate an incident
tagent analyze incident-123

# Request policy-controlled remediation
tagent remediate incident-123

# Search incident history
tagent history --service checkout
```

All CLI operations must enforce the same tenant boundaries, permissions, approvals and audit trails as the dashboard. A remediation command requests an authorised action; it does not bypass policy.

### Illustrative incident: payment latency

1. Native monitoring detects increasing payment latency, error rate and request saturation.
2. Tagent correlates application traces, database connections, workload metrics and recent deployment changes.
3. Four investigators gather evidence; the Principal AI SRE identifies connection-pool exhaustion as a likely cause only if the evidence supports it.
4. Blast-radius analysis identifies potentially affected checkout, order and notification flows.
5. Tagent evaluates an approved compatible rollback or bounded configuration change. It requests approval if needed.
6. After authorised execution, Tagent verifies payment latency, error rate and customer-facing checkout health.
7. Tagent updates communication channels, documents the incident and stores the validated resolution and preventive tasks.

If evidence remains inconclusive or recovery fails, the incident remains open and is escalated.

## Proposed technical foundation

| Subsystem | Direction |
|---|---|
| Backend and agents | Go and Python; Rust where performance justifies it. |
| Frontend | Next.js, React, TypeScript and Tailwind CSS. |
| Packaging | Docker and Helm; Kubernetes for deployment. |
| Native telemetry | Tagent collectors, ingestion, metrics/log/trace stores, queries, alerting and dashboards. |
| Data and messaging | PostgreSQL, durable event streams, cache and embedded or packaged telemetry storage engines selected after benchmarking. |
| AI | Provider-neutral model gateway, local inference, approved cloud inference and structured tool interfaces. |
| Execution | Typed runbooks, deterministic policy engine, scoped identities and durable workflows. |
| Communication | Notification adapters, telephony, on-call scheduling and real-time voice/optional avatar interfaces. |

Open standards and reusable storage libraries are compatible with Tagent's native architecture. Prometheus, Grafana, Fluentd, Loki, Jaeger, EFK and Datadog are not required deployed components. CI/CD, cloud resources and communication systems are integrations where customers already use them. Final technology choices remain subject to performance, licensing and security evaluation.

## Security and enterprise governance

- Least-privilege roles, scoped cloud identities and separate read-only investigation and execution permissions.
- Authenticated outbound agent connections, encryption and certificate rotation.
- Tenant isolation, SSO, audit trails, configurable retention and data residency controls.
- Redact secret and personal information; treat logs, traces and tickets as untrusted evidence to prevent prompt injection.
- Signed, expiring actions with idempotency, resource locks, limits, recovery checks and an emergency automation stop.
- Resilient control plane, local buffering and deterministic alerting if inference is unavailable.
- Backup, restoration testing, controlled upgrades, disaster recovery, and monitoring of Tagent's own health.

Tagent should support security and DevSecOps findings, including suspicious configurations, possible secret exposure and policy violations, while routing high-risk findings to authorised owners. The project will not claim compliance certification or security guarantees before independent assessment.

## Open-source first

Tagent begins as an open-source project. Organisations should be able to install the core platform using Helm, run it in their own infrastructure and choose their own model provider.

The project should provide versioned releases, documentation, reproducible tests, secure defaults, clear contribution guidelines and transparent development priorities.

## Commercial SaaS vision

The managed SaaS edition will use the same core technology while offering a centrally managed, tenant-isolated control plane, enterprise identity and governance, high availability, expanded fleet capabilities, managed retention, support and usage-based commercial options.

The self-hosted edition remains important for organisations requiring private, restricted or sovereign infrastructure. Pricing, licence selection and commercial packaging are subject to customer discovery and implementation validation.

## Product roadmap

| Phase | Outcome |
|---|---|
| 1 | Native Kubernetes discovery, telemetry, dashboards and alerting. |
| 2 | Multi-agent investigation, local/cloud model gateway and incident reports. |
| 3 | Safe remediation, approvals, verification and on-call communication. |
| 4 | Multi-cluster, multi-cloud, private infrastructure and service topology. |
| 5 | Operational learning, voice interaction and AI SRE meetings. |
| 6 | Enterprise managed SaaS, high availability, tenancy, governance and support. |

### Long-term research and expansion

- AI copilot for interactive diagnostics and controlled operational assistance.
- Predictive incident detection and capacity forecasting, with uncertainty and validation.
- Infrastructure digital twin for modelling possible blast radius and evaluating proposed actions before execution.
- Improved self-learning remediation through reviewed incident memory and runbook outcome analysis.
- Intelligent on-call routing using ownership, dependencies, severity and availability.
- Cost-aware reliability recommendations that respect capacity, SLOs and business requirements.
- Advanced autonomous recovery policies, multi-region disaster recovery readiness and continuous resilience validation.

These features are planned capabilities rather than implementation guarantees.

## Success criteria

Tagent succeeds when it reduces operational toil and helps organisations restore reliable service safely.

We will measure detection time, acknowledgement time, recovery time, grounded RCA accuracy, successful verified remediation, false-positive alerts, recurrence, escalation quality and remediation-induced incidents. Product claims should be backed by measured results, not the number of actions an agent performs.

## Guiding principles

- Native monitoring, not dependencies on external observability products.
- Evidence before assumptions and explainability in every decision.
- Discovery before decisions.
- Least privilege before automation.
- Verification before resolution.
- Automate routine SRE work while preserving human accountability for high-risk decisions.
- One reliability experience across diverse infrastructures.
- Privacy, transparency and customer control by design.

## Long-term goal

Build a trustworthy autonomous AI SRE that is always available, understands the organisation's infrastructure, handles eligible incidents safely, keeps engineers informed and continuously improves operational reliability.

**Deploy. Observe. Investigate. Fix. Verify. Learn.**

**Tagent — Incidents happen. Tagent handles them.**
