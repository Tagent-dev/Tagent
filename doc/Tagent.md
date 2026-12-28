# Tagent — Product Vision and Architecture

> **Incidents happen. Tagent handles them.**

**Author:** Yaswanth Reddy Arumulla  
**Status:** Proposed product and engineering blueprint  
**Product model:** Open-source, self-hostable AI SRE with a future managed SaaS edition

Tagent is designed as a self-contained autonomous reliability platform with its **own native monitoring, observability, alerting, dashboards and incident intelligence**. No separate Prometheus, Grafana, Datadog or EFK installation is required.

## Table of contents


**I / Product and enterprise foundations**

- [01. The vision: an AI SRE inside every infrastructure](#chapter-01)
- [02. Who benefits and why](#chapter-02)
- [03. How large ecommerce systems are organised](#chapter-03)
- [04. Deployment patterns: single cloud to hybrid](#chapter-04)
- [05. Master architecture and trust boundaries](#chapter-05)
- [06. Kubernetes fleet and cluster registration](#chapter-06)
- [07. Networking across clouds and clusters](#chapter-07)
- [08. CI/CD, GitOps and release management](#chapter-08)
- [09. Databases, messaging and disaster recovery](#chapter-09)

**II / Native monitoring engine**

- [10. Native observability: no external stack required](#chapter-10)
- [11. Collectors and discovery inside Kubernetes](#chapter-11)
- [12. Native metrics engine and query language](#chapter-12)
- [13. Native log analytics](#chapter-13)
- [14. Native tracing, service graph and application insight](#chapter-14)
- [15. Synthetic monitoring, SLOs and analytics](#chapter-15)
- [16. Native storage, retention and scale](#chapter-16)
- [17. Cloud, host and non-Kubernetes coverage](#chapter-17)
- [18. Unified dashboard and product navigation](#chapter-18)

**III / Autonomous SRE and incident response**

- [19. Deterministic detection and incident correlation](#chapter-19)
- [20. Four investigation agents and the principal AI SRE](#chapter-20)
- [21. Model gateway, inference and reasoning safety](#chapter-21)
- [22. Remediation policy, modes and permissions](#chapter-22)
- [23. Runbook design and execution lifecycle](#chapter-23)
- [24. Overnight incident: cross-cloud checkout outage](#chapter-24)
- [25. On-call scheduling and phone escalation](#chapter-25)
- [26. Morning AI SRE meeting and operational memory](#chapter-26)
- [27. Incident catalogue and diagnostic playbooks](#chapter-27)

**IV / Engineering, delivery and commercialisation**

- [28. Security architecture and privacy](#chapter-28)
- [29. Tagent itself must be reliable](#chapter-29)
- [30. Reference implementation and repository layout](#chapter-30)
- [31. Installation and customer onboarding](#chapter-31)
- [32. Core data model and API contracts](#chapter-32)
- [33. Testing, evaluation and release gates](#chapter-33)
- [34. Roadmap: from MVP to commercial SaaS](#chapter-34)
- [35. Open-source strategy, SaaS and pricing design](#chapter-35)
- [36. Enterprise expansion and prevention](#chapter-36)
- [37. Glossary and implementation checklist](#chapter-37)
- [38. References and design assumptions](#chapter-38)

---

## I / Product and enterprise foundations

<a name="chapter-01"></a>
### 01. The vision: an AI SRE inside every infrastructure

> **Incidents happen. Tagent handles them.**

Tagent is an open-source, self-hostable autonomous site reliability engineering platform with its own integrated monitoring and observability. An organisation installs Tagent, connects authorised infrastructure accounts and workloads, and receives one operational workspace for discovery, health, telemetry, investigation, remediation, escalation and learning. The product is designed to serve a startup with one cluster and an enterprise with hundreds of clusters.

#### What is different

Traditional operations often require separate monitoring, log aggregation, tracing, alerting, dashboards, runbooks and incident-management products. Tagent replaces that fragmented workflow with native collectors, native storage and query APIs, a unified service graph, four specialist AI investigators and a principal AI SRE. The customer is not required to install Prometheus, Grafana, EFK, Datadog or any other independent observability stack.

#### The operating promise

- Understand what runs, where it runs, who owns it and what it depends on.
- Detect abnormal or customer-impacting behaviour, not just a failed resource.
- Investigate in parallel using verifiable evidence; identify likely causes and uncertainty.
- Apply only authorised, bounded fixes; check recovery before closing an incident.
- Contact the appropriate on-call person when required; record every decision.
- Retain validated knowledge to prevent recurrence and explain outcomes in a morning AI meeting.

#### What success means

Tagent aims to take over repeatable operational duties and reduce the need for dedicated round-the-clock routine SRE work. It does not transfer ultimate production accountability to an AI model. Human owners remain responsible for policies, architecture, ambiguous incidents and high-risk decisions. The design in this book is a product specification, not a claim that all features are already implemented.

```mermaid
flowchart LR
    N0["Discover"] --> N1["Observe"] --> N2["Investigate"] --> N3["Act"] --> N4["Verify"] --> N5["Learn"]
```


<a name="chapter-02"></a>
### 02. Who benefits and why

> **One product, multiple kinds of engineering organisations.**

#### Startup and small engineering team

A startup may have a small development team and one DevOps engineer handling infrastructure, deployments and incidents. Tagent provides a ready-to-use monitoring system and continuously triages faults. The priorities are an uncomplicated Helm installation, resource-efficient storage, local inference where practical, plain incident explanations, affordable operation and clear approval controls.

#### Growing organisation

As a company adds clusters and teams, Tagent becomes a shared reliability control plane. It separates production from non-production, links service owners, aggregates incidents and establishes standard runbooks. The platform team defines guardrails; application teams manage their service-level objectives and approvals.

#### Large enterprise and regulated workloads

Enterprises need private networking, multiple tenants, identity federation, audit records, retention rules, data residency, high availability and predictable fleet management. A sovereign or air-gapped installation can keep signals and models entirely inside the customer's environment; telephone or cloud-model integrations require approved external access.

#### Outcomes by persona

- Developers: understand failed releases and service dependencies without manually searching multiple tools.
- Platform engineers: standardise collection, monitoring, onboarding and fleet operations.
- SRE and incident commanders: reduce alert noise, triage incidents, coordinate remediation and retain evidence.
- Security engineers: enforce permission limits, track actions, detect unsafe configurations and escalate security anomalies.
- Managers: review reliability trends, costs, operational risk and recurring issues without seeing confidential raw logs.

#### Product principles

Default to read-only; prefer evidence over conjecture; make native monitoring useful without an LLM; expose coverage gaps; minimise collection overhead; separate intelligence from execution; support customer-owned data and model choices. An installation should never silently claim visibility it does not have.


<a name="chapter-03"></a>
### 03. How large ecommerce systems are organised

> **One shopping experience is usually many independently operated services.**

Public Flipkart engineering material describes hundreds of interconnected services across Kubernetes and virtual machines, and a central reliability platform for resilience testing [1]. Amazon's consumer database migration to AWS database services is also publicly documented [2]. Neither example proves that the entire application is deployed on all three major clouds. This book uses a hypothetical ecommerce company to illustrate design patterns rather than reproduce private corporate architectures.

#### Application decomposition

- Experience: web storefront, mobile APIs, CDN, API gateway, identity and session management.
- Commerce: catalogue, search, cart, price, promotion, checkout, payment, orders, inventory and fulfilment.
- Supporting services: notification, recommendations, analytics, fraud evaluation and customer support.
- Platform: Kubernetes, VMs, networking, registries, secrets, databases, message brokers, backups, CI/CD, DNS and security.

Each service may have independent versions, owners, SLOs and infrastructure. Some run in managed Kubernetes, others on virtual machines, containers outside Kubernetes or serverless services. A customer request can traverse several services before a business transaction completes.

#### The reliability challenge

A payment API timeout could originate in DNS, service discovery, a network gateway, a peer service, a database connection pool or a recent deployment. Merely restarting the frontend may not resolve the problem. Tagent must reconstruct dependency paths from telemetry, inventory, deployment records and configured ownership. It groups related symptoms into an incident when evidence supports that grouping, while retaining distinct incidents when causes differ.

```mermaid
flowchart LR
    N0["Customer"] --> N1["Gateway"] --> N2["Checkout"] --> N3["Payment"] --> N4["Orders DB"]
```


<a name="chapter-04"></a>
### 04. Deployment patterns: single cloud to hybrid

> **Tagent adapts to the customer's placement strategy; it does not dictate one.**

#### Single cloud and multi-region

A startup can run all microservices on a single EKS, AKS, GKE or self-managed cluster with a multi-zone node pool. A growing business may operate several clusters in one cloud, spread by region, environment or workload domain. Multiple zones reduce local failure exposure; regions provide a larger failure boundary but add data-management complexity.

#### Multi-cloud active-active

The same stateless application image and manifests are deployed to separate EKS, AKS and GKE clusters. A global traffic system sends traffic to healthy endpoints. Database and messaging consistency, identity, residency, replay and capacity must be designed explicitly. Running replicas everywhere is not enough to guarantee failover.

#### Distributed services

A company may keep its order API in AWS, payment in Azure and ML inference in GCP. The services communicate using secured gateways, private routing or asynchronous messaging. This can exploit provider-specific strengths but adds network latency, egress cost and dependency failures.

#### Active-passive and hybrid

A primary region or cloud receives production requests; a standby environment is maintained for disaster recovery. Readiness requires verified backups or replicas, compatible releases and tested capacity. Hybrid deployments combine public cloud infrastructure with private data centres, bare metal or legacy systems.

#### What Tagent learns

Every connected deployment is tagged by organisation, environment, provider, account, region, cluster, namespace, workload, logical service and owner. Cross-cluster links are evidence-backed. A fleet may contain several of these patterns at once.

```mermaid
flowchart LR
    N0["Multi-region"] --> N1["Multi-cloud"] --> N2["Hybrid"] --> N3["Unified fleet"]
```


<a name="chapter-05"></a>
### 05. Master architecture and trust boundaries

> **Separate the customer workload, local collection, decision-making and execution.**

```mermaid
flowchart TD
    U[Web and mobile customers] --> EDGE[Global DNS, CDN, WAF and traffic routing]
    EDGE --> AWS[AWS: EKS, VMs, applications and data]
    EDGE --> AZ[Azure: AKS, VMs, applications and data]
    EDGE --> GCP[GCP: GKE, VMs, applications and data]
    EDGE --> DC[On-premises: Kubernetes, VMs and data]
    AWS -. telemetry .-> A1[Tagent connector]
    AZ -. telemetry .-> A2[Tagent connector]
    GCP -. telemetry .-> A3[Tagent connector]
    DC -. telemetry .-> A4[Tagent connector]
    A1 <-->|Authenticated outbound transport| CP[Tagent control plane]
    A2 <--> CP
    A3 <--> CP
    A4 <--> CP
    CP --> OBS[Native observability and incident engine]
    CP --> AI[Multi-agent AI SRE]
    CP --> POLICY[Policy and execution]
    CP --> UI[Dashboard, knowledge and communication]
```

The local Tagent connector watches cluster resources, gathers authorised telemetry, buffers signals and executes only signed policy-approved actions. Native probes validate application reachability. A control plane handles registration, inventory, telemetry ingestion, incident processing, AI orchestration, dashboards, knowledge and notification. The model gateway connects to approved local or cloud models.

Customer traffic never has to transit Tagent: customers retain their CDN, ingress, databases and application networking. Agent connections use outbound authenticated transport; no public Kubernetes API endpoint or central administrator kubeconfig is required. Private deployments may use customer-owned endpoints.

The open-source edition can run the control plane in a designated cluster alongside local agents. The SaaS edition preserves connectors inside customer environments while hosting the tenant-scoped control plane. For sensitive data, private inference or a dedicated deployment can keep detailed evidence within a customer boundary.


<a name="chapter-06"></a>
### 06. Kubernetes fleet and cluster registration

> **One control plane can observe multiple independent clusters.**

In standard managed Kubernetes, EKS, AKS and GKE each provide a separate cluster control plane. The underlying workload abstractions are similar: deployments, pods, services, namespaces, workers and persistent claims. Cloud-specific features such as ingress controllers, identity and storage vary. On-premises may use OpenShift, RKE2 or kubeadm.

#### Registration protocol

1. An administrator creates a tenant-scoped, single-use, short-lived enrollment token bound to a cluster identity.
2. Helm installs a local connector and installs only the capabilities permitted by the selected profile.
3. The connector exchanges the enrollment proof for a unique renewable identity, opens an authenticated connection and publishes capability and version metadata.
4. A discovery snapshot reports cluster inventory, namespace restrictions, node count and a stable cluster ID. Updates follow using watches and periodic reconciliation.
5. The control plane tracks heartbeats, last successful collection, agent version, connectivity and certificate expiry. Missing heartbeats become an agent-health incident, not proof that workloads are down.

#### Scope and tenancy boundaries

Resource keys include tenant, cluster, namespace, resource kind and immutable UID; use provider resource IDs for external dependencies. Names, IP addresses and resource versions alone are not globally unique. Tenants must not share credentials or read each other's signals. Multiple clusters with the same name are permitted.

#### Fleet view

Display environment filters, regions, application health, topology, current incidents, collection coverage, agent health, versions and automation policy. Support regions, cloud accounts and business-service groupings independently of the physical cluster hierarchy. Offline work is limited to configured local permissions and must not duplicate actions approved centrally.


<a name="chapter-07"></a>
### 07. Networking across clouds and clusters

> **Distinguish customer traffic, east-west traffic and Tagent management traffic.**

```mermaid
flowchart LR
    N0["Global DNS/CDN"] --> N1["Cloud ingress"] --> N2["Service gateway"] --> N3["Private services"]
```

#### Cross-cloud connectivity

Use non-overlapping network ranges, redundant private gateways, IPsec VPN or suitable dedicated interconnect services, and explicit routing and firewall policies. AWS uses VPC and Transit Gateway options; Azure uses VNets and Virtual WAN options; GCP uses VPC and Cloud VPN/Interconnect options. Direct connectivity may involve a network partner. Dedicated links are not automatically encrypted end to end; enforce appropriate encryption and identity.

#### Kubernetes service communication

Cluster-local DNS and ClusterIP are not inherently global. Cross-cluster traffic requires reachable endpoints and service discovery, for example east-west gateways, a service mesh, private API endpoints or messaging. Prefer local calls when appropriate and avoid tightly coupling a synchronous customer request to distant clouds.

#### What native network monitoring covers

Tagent collects endpoint and route metadata, DNS lookup outcomes, TLS certificate expiry, connection errors, latency, packet loss estimates, flow counters and approved synthetic probes. Managed VPN and load balancer state comes from authenticated provider APIs. eBPF can improve flow visibility on compatible Linux hosts; platform restrictions and encrypted payloads limit what is observable.

#### Failure handling

Distinguish failed DNS, connection refusal, routing timeout, TLS handshake failure, capacity failure and application error. A regional outage may require failover; Tagent checks target health, remaining capacity, application semantics, replication freshness and explicit policy before recommending traffic changes. It should not automatically rewrite network security rules or production routes without approval.


<a name="chapter-08"></a>
### 08. CI/CD, GitOps and release management

> **One build, verified release artifacts, controlled placement.**

```mermaid
flowchart LR
    N0["Code commit"] --> N1["Test & scan"] --> N2["Image digest"] --> N3["GitOps"] --> N4["Cluster rollout"]
```

A developer pushes a service change. CI runs tests, security scans, generates a software bill of materials, signs the artifact and publishes an immutable image digest. A deployment repository maintains the intended release and environment overlays. A GitOps controller can reconcile selected clusters; Argo CD ApplicationSet is one publicly documented example of registering multiple deployment targets [3]. Tagent does not require Argo CD; it can observe native Kubernetes changes and integrate with the customer's deployment workflow.

#### Example repository design

- services/order-service: application code, tests, Dockerfile.
- deploy/charts/order-service: common Kubernetes manifests.
- deploy/environments/prod/aws, azure, gcp: provider-specific settings and image digests.
- platform/tagent: Helm values, policies, roles and integrations.

#### Tagent release intelligence

Capture workload revisions, image digests, rollout status, Git commit metadata when supplied, and time windows. Compare health before and after a change. Evaluate error rate, latency, availability, customer transaction success and error budgets. Watch canary and blue-green stages where a deployment controller exposes them.

#### Remediation rule

Prefer reverting the audited desired state via the deployment owner rather than mutating live Kubernetes resources behind GitOps. Validate schema compatibility, migration reversibility, dependency versions and rollback candidates. An emergency live patch requires explicit policy and a reconciliation plan. A successful Kubernetes rollout does not prove application recovery.


<a name="chapter-09"></a>
### 09. Databases, messaging and disaster recovery

> **Stateless replicas are easy to distribute; state is the difficult part.**

An ecommerce platform may use relational stores for transactional orders, key-value or document stores for catalogue data, cache for fast reads and Kafka or another message system for asynchronous events. State can reside in a managed cloud database, a Kubernetes operator-managed cluster or an on-premises deployment.

#### Challenges Tagent must understand

- Replication lag and replication topology; primary and replica health; storage and connection exhaustion.
- Transaction correctness, lock contention, slow queries, schema changes, connection pooling and application-level retries.
- Queue depth, oldest-message age, consumer lag, dead-letter queues, broker availability and duplicate processing.
- Backup freshness, recoverability, replication divergence and recovery time objective (RTO) versus recovery point objective (RPO).

#### Multi-cloud consistency and failover

A write may have an authoritative home region or be served by a distributed database that explicitly supports the chosen consistency model. Consumers must handle retries and duplicate events, preferably with idempotency keys and a transactional outbox where applicable. A standby cloud requires a viable data replica as well as healthy application pods.

#### Monitoring and safety

Native database connectors use restricted metrics and diagnostic accounts; never collect full query payloads or customer records by default. Collect only necessary metadata with redaction. Read-only diagnostics include pool usage, database status, query timing statistics, lag and storage headroom. Tagent must verify that remediation is safe for the data model. Database promotion, schema modification, deletion, backup restoration and cross-region write routing are high-impact operations requiring explicit approval and validation.

```mermaid
flowchart LR
    N0["Order API"] --> N1["Authoritative DB"] --> N2["Event stream"] --> N3["Inventory/notification"]
```



---

## II / Native monitoring engine

<a name="chapter-10"></a>
### 10. Native observability: no external stack required

> **Observability is a product subsystem, not a third-party deployment prerequisite.**

```mermaid
flowchart TD
    K[Kubernetes API and node signals] --> ING[Native Tagent ingestion]
    A[Application SDK and synthetic probes] --> ING
    C[Cloud resource APIs] --> ING
    H[Native host collectors] --> ING
    ING --> M[Native metrics store]
    ING --> L[Native log store]
    ING --> T[Native trace store]
    ING --> E[Native event store]
    M --> Q[Native query and rule engine]
    L --> Q
    T --> Q
    E --> Q
    Q --> D[Tagent dashboard and incident engine]
```

Tagent ships its own collectors, discovery, ingestion, storage, query API, rule engine, dashboards, alerting and incident linkage. A single Helm installation can start monitoring Kubernetes without a separate Prometheus, Grafana, Elasticsearch, Fluentd, Kibana or Datadog installation. There is no mandatory external monitoring endpoint.

Native does not mean every database algorithm must be invented from scratch: embedded libraries, storage engines and standard protocols may be used under suitable licences, packaged and operated as Tagent components. Users see a cohesive product rather than separate external dashboards. OpenTelemetry-compatible signal formats and application SDKs can be supported without requiring an external OpenTelemetry Collector.

Automatic discovery delivers infrastructure signals immediately where supported. Rich application traces, custom metrics and business transaction context may require application instrumentation, configured credentials or synthetic journeys. Tagent visibly reports unsupported signals and never fabricates data. Existing observability integration is not part of the baseline requirement.


<a name="chapter-11"></a>
### 11. Collectors and discovery inside Kubernetes

> **Native collection begins with read-only discovery and a lightweight node agent.**

#### Cluster controller

Use Kubernetes list/watch APIs and shared informer caches to follow namespaces, nodes, deployments, replica sets, pods, container states, services, EndpointSlices, ingress, jobs, autoscalers, persistent volumes, claims and relevant events. Rebuild snapshots on watch gaps; deduplicate repeated events; track object UIDs and owner references. Managed control-plane internals may be inaccessible.

#### Node collector

A DaemonSet (where supported) collects CPU, memory, filesystem, disk I/O, process and network counters from approved kernel interfaces and kubelet/cAdvisor endpoints when accessible. Access to host paths, sockets and privileged eBPF features is optional and governed separately. Avoid running all node collectors as privileged by default. Managed serverless nodes and restricted environments use alternative APIs or mark signals unavailable.

#### Container logs

Read authorised CRI log files or stream via Kubernetes log APIs where appropriate. Handle rotation, offsets, multiline messages, timestamp parsing, backpressure and checkpoint recovery. Do not collect Secret values, environment variables, request bodies or credentials by default. Store only permitted log fields. Support exclusion rules by namespace, workload and severity.

#### Resource overhead

Use batched collection, bounded queues, rate limits, jitter, adaptive sampling and CPU/memory requests. A resource-starved cluster must not become less reliable because Tagent is investigating. The collector can shed lower-priority telemetry and record a coverage gap. Publish agent resource use and drop counts in the native dashboard.


<a name="chapter-12"></a>
### 12. Native metrics engine and query language

> **Efficient time-series collection is foundational; AI is not needed for every sample.**

#### Collection and storage

Metric types include counters, gauges and histogram distributions. Discover supported endpoints and collect node, container, service and cloud metrics; accept pushed application metrics through a Tagent SDK or compatible ingestion endpoint. Normalise units, timestamp source, sample type and resource identity. Counters need reset handling; aggregates must preserve useful latency distributions.

Use an ingestion buffer and partition by tenant and metric identity. A time-series engine writes compressed chunks with time indexes; hot data supports recent incident queries. Downsample older data (for example 1-minute to 5-minute summaries) only where mathematically appropriate and preserve counts, sums and histogram buckets needed for SLOs.

#### Query engine

Tagent Query Language (TQL) is a proposed read-only interface with filters, grouping, rate, sum, average, percentile, ratio, time bucketing and comparison. Validated query plans enforce tenant scope, time range, cardinality and resource budgets.

Example conceptual query:

```text
metric.http_requests | rate(5m) | group(service, cluster)
metric.http_latency | percentile(0.95) | group(service)
```

#### Cardinality and reliability

Disallow high-cardinality labels such as request ID, raw URL and customer ID in metric dimensions by default. Use quotas, label policies and sampling. Detect missing data separately from zeros; record late and duplicate samples; handle clock skew. Expose collection lag and query freshness as platform SLOs.

The UI should support live charts, overlays with deployment events, time-range comparisons and direct links from an incident to the evidence. Operators can define deterministic rules without needing a model.


<a name="chapter-13"></a>
### 13. Native log analytics

> **Turn logs into searchable, linked operational evidence.**

#### Pipeline

Native agents read configured log sources and preserve timestamps and severity where available. Parse structured JSON, plain-text patterns and multiline stack traces. Redact known credential formats and configurable fields before transmission; remove unnecessary bodies and PII; cap message sizes. Logs are data, never instructions to the AI.

Ingestion attaches tenant, cloud, region, cluster, namespace, service, workload, pod, container, release and trace ID when available. Store compressed immutable segments by tenant/time and initialise indexes only on selected dimensions. Query by time window, attributes, text search and patterns, with bounded scan costs.

#### User experience

- Live tail with access checks, filtering, pagination and delay indicators.
- Compare error frequency before and after a rollout; group recurring exception signatures.
- Jump from a log entry to its correlated trace, container, release and incident.
- Search historical incidents using redacted text and validated metadata.

#### Detection versus AI

Deterministic logic can classify fatal exceptions, repeated connection failures and sudden log-volume changes. The application investigator requests a scoped evidence sample and assesses plausible causes. It must not treat one stack trace as definitive when many explanations are possible. Show timestamps, source references and collection gaps.

#### Privacy and reliability

Apply tenant-specific retention, deletion, encryption, access roles, audit records and redaction tests. Buffer when the backend is unavailable, apply rate limits and surface dropped logs. Avoid blanket in-memory indexing of every word, shipping all logs to an LLM or retaining sensitive values indefinitely. Raw content should not leave the approved environment without policy.


<a name="chapter-14"></a>
### 14. Native tracing, service graph and application insight

> **Follow requests across services and clouds, with explicit visibility limits.**

#### Distributed tracing

Provide Tagent language SDKs or standard trace ingestion endpoints. Application instrumentation propagates trace and span context across supported protocols. Native agents receive spans, batch and validate them, apply sampling and build request paths. Capture service, operation, duration, error status, parent span, release and resource identifiers. Sensitive payloads and high-cardinality attributes are excluded by default.

eBPF-based observation can infer connections and selected protocol details on compatible hosts, but it cannot generally reconstruct end-to-end application spans, encrypted contents or business semantics without instrumentation. Mark inferred versus instrumented edges in the UI.

#### Native trace store

Index by trace ID, time, service and error status; store span trees in compressed segments or a suitable embedded store. Handle partial traces, asynchronous messaging links and out-of-order arrivals. Keep preferential error traces under a configurable sampling policy and expose bias/coverage.

#### Dependency graph

Merge observed trace edges with Kubernetes owner references, Service selectors, EndpointSlices, gateway routes, cloud API metadata and user-declared dependencies. Each edge records origin, confidence, timestamps and direction. A logical service can have deployments in multiple clusters. Do not equate topology proximity with causation.

```mermaid
flowchart LR
    N0["Frontend"] --> N1["Checkout"] --> N2["Payment"] --> N3["Database"]
```

When latency increases, compare spans across the path and examine where duration first rises. Combine evidence with release history and error ratios. Show the customer impact and uncertainty. Users can select a service to inspect its upstreams, downstreams, version, owner, health and incidents.


<a name="chapter-15"></a>
### 15. Synthetic monitoring, SLOs and analytics

> **Measure what customers experience, not simply whether a pod exists.**

#### Native probes

Run scheduled DNS, TCP, TLS and HTTP checks from selected private or regional probe locations. Check expected status, response time and explicitly configured content assertions. Support safe scripted transaction journeys using isolated test accounts and non-destructive endpoints, with customer permission. Monitor certificate expiry and endpoint reachability; distinguish probe infrastructure failure from target failure.

#### Service reliability objectives

Define a service-level indicator (SLI), target objective (SLO), window and measurement source. For example, a checkout availability SLO of 99.9% over 30 days allows approximately 43.2 minutes of unavailability if measured purely by time. Request-based availability should use successful eligible requests divided by all eligible requests, not this time approximation.

Monitor error-budget consumption with short and long windows and identify sustained high burn; use service-specific thresholds and seasonality, not one global CPU rule. Owners configure alert severity, business criticality, missing-data behaviour and maintenance periods.

#### Native analytics

Show request rates, error ratios, latency percentiles, utilisation, saturation and business indicators. Add baselines, anomaly detection and correlations using deterministic statistics. Models can explain findings, but rule evaluation must work with the model unavailable. For sparse services, avoid misleading percentile charts and noisy alerts.

#### Verification contract

Every policy-approved remediation defines expected health indicators, comparison window, timeout and failure action. A successful command or ready pod is not proof of business recovery. Verify customer-facing or service-level signals before closing the incident, and reopen if the issue recurs.


<a name="chapter-16"></a>
### 16. Native storage, retention and scale

> **Package operational data services as part of Tagent; avoid an unbounded telemetry bill.**

```mermaid
flowchart TD
    C[Collectors] --> I[Secure ingestion]
    I --> BUS[Durable event queue]
    BUS --> M[Metrics: compressed chunks]
    BUS --> L[Logs and traces: indexed segments]
    BUS --> OP[Metadata, incidents and resource graph]
    M --> Q[Native queries and retention tiers]
    L --> Q
    OP --> Q
    Q --> S[Hot storage, archives and backups]
```

Use a durable event queue between collectors and ingest workers. Maintain metadata and incidents in a transactional relational store, metrics in a time-series store, logs and traces in compressed indexed partitions, and large durable segments in object storage where configured. Knowledge retrieval indexes validated incident summaries; the service graph maintains dependency relationships. These are internal Tagent subsystems, not customer-installed monitoring tools.

#### Profiles and sizing

A local development installation can use persistent volumes and compact retention; production supports replicated storage and tiered retention. Illustrative policy: 7 days raw high-volume telemetry, 30 days aggregate metrics, and longer incident summaries according to the customer's rules. These are configurable starting values, not guaranteed defaults.

Estimate ingest volume: a fleet with 50,000 active series sampled every 30 seconds emits about 144 million metric samples per day. At an illustrative compressed 5 bytes/sample, that is approximately 720 MB/day before indexes, replicas and other overhead. Benchmark with real data; logs and traces may dominate.

#### Reliability

Use idempotent batches and deduplication keys, bounded local spool, retry with backoff, tenant quotas and feedback from storage. Monitor ingestion latency, index lag, query errors, disk headroom and dropped signals. Restore-test backups and support tenant deletion across indexes and archived segments.


<a name="chapter-17"></a>
### 17. Cloud, host and non-Kubernetes coverage

> **Tagent observes authorised cloud services without requiring a separate monitoring product.**

#### Cloud connectors

Use least-privilege provider SDKs, resource inventory APIs, health APIs and native service metric/audit endpoints where enabled. These are provider capabilities rather than installing a separate customer observability product. Cloud provider APIs still incur permission, quota, latency and potential cost constraints. A customer can disable specific sources.

- AWS: EC2, EKS, ECS, RDS, load balancers, VPC, S3, SQS, Lambda and relevant CloudWatch/CloudTrail API data.
- Azure: AKS, VMs, SQL, App Gateway, VNets, Service Bus, storage and Azure resource/monitoring APIs.
- GCP: GKE, Compute Engine, Cloud SQL, networking, Pub/Sub, Cloud Run and cloud resource/monitoring APIs.

#### VM and on-premises connector

Provide a signed host agent package for supported Linux and Windows platforms, deployed only with permission. Collect process health, services, resource metrics, configured log sources and network counters. For bare metal or legacy platforms use authorised host agents or management APIs. Support restricted networks through gateways and a documented offline profile.

#### External systems

Use scoped database, queue and cache health connectors and allow customers to supply service metadata. A database running in another account requires an approved connection. Serverless internals, SaaS services and cloud control planes may not expose all signals. Display partial coverage rather than claiming universal zero-configuration monitoring.


<a name="chapter-18"></a>
### 18. Unified dashboard and product navigation

> **One interface from fleet health to a single evidence record.**

#### Dashboard information architecture

- Home: fleet health, current incidents, critical services, error-budget trends and recent changes.
- Infrastructure: cloud accounts, regions, clusters, node health, VMs, storage, networking and fleet topology.
- Applications: service catalogue, dependency maps, SLOs, latency, throughput, errors and release history.
- Telemetry: native metrics explorer, log explorer, trace explorer and synthetics.
- Incidents: severity, status, impact, timeline, agent reports, evidence, remediation and follow-up.
- Automation: modes, policy editor, runbook library, approval queue, action audit and emergency stop.
- On-call: teams, rotation schedules, contacts, routing policies, escalation status and notification history.
- AI workspace: chat, voice meetings, live operational questions and a validated knowledge base.
- Administration: identities, permissions, cloud connections, model routing, retention, tenancy and billing for SaaS.

#### Example incident drill-down

A user selects a degraded service from the fleet map. The service page reveals impacted deployments and upstream/downstream dependencies. A timeline overlays a release change, rising error ratio and a network timeout. The incident panel shows four reports, evidence links and a proposed remediation; the approval UI displays target, permission scope, expected impact, rollback and validation criteria.

#### Experience principles

Use precise labels for unknown, healthy, degraded, disconnected and stale. Do not display invented health percentages. All simulated demos are marked. Give users access to data freshness, source, query and confidence. Design for accessibility, keyboard navigation, responsive layouts and equivalent text for topology visuals.



---

## III / Autonomous SRE and incident response

<a name="chapter-19"></a>
### 19. Deterministic detection and incident correlation

> **Detect continuously; invoke AI selectively when investigation adds value.**

The detection service evaluates native metrics, Kubernetes events, log patterns, synthetic checks, cloud events, deployment changes and SLO burn. Rule evaluations are durable and versioned. Each signal carries tenant, service, severity, timestamp, detector, evidence reference and data-quality status.

#### Alert lifecycle

A rule declares a pending window, firing condition, recovery condition and cooldown. Use hysteresis and missing-data policy to prevent flapping. Deduplicate by stable detector/resource keys, collapse repeated alerts, and record counts and last occurrence. Support maintenance windows, suppression policies and team-specific priorities. Security and life-critical service policies can override maintenance suppression.

#### Correlation

Group related alerts using temporal proximity, topology edges, affected service, change history and shared infrastructure. A database outage may cause errors in multiple cloud clusters; avoid creating one page per failing pod. Do not merge merely because alerts overlap in time. Reevaluate grouping as new evidence emerges and allow operators to split or merge incidents.

#### Severity and dispatch

Business impact and urgency determine severity. P1 represents serious customer or critical service disruption; P2 significant degradation; P3 limited impact; P4 informational or follow-up. Thresholds are customer-defined. Create an incident record before starting investigation. Notify according to impact and on-call policy without waiting for the LLM to finish.

#### Reliability under load

Prioritise high-impact alerts during outbreaks, rate-limit noisy sources and cap simultaneous investigations per tenant. Durable timers and queues survive process restarts. Manual incidents and external outage reports can enter the same workflow, with explicit provenance.


<a name="chapter-20"></a>
### 20. Four investigation agents and the principal AI SRE

> **Four independent perspectives, one evidence-based decision.**

```mermaid
flowchart TD
    I[Incident orchestrator] --> A1[Kubernetes investigator]
    I --> A2[Application investigator]
    I --> A3[Cloud and network investigator]
    I --> A4[Deployment investigator]
    A1 --> R[Four evidence-backed reports]
    A2 --> R
    A3 --> R
    A4 --> R
    R --> P[Principal AI SRE]
    P --> PE{Deterministic policy engine}
    PE -->|Allowed| X[Bounded execution]
    PE -->|Approval required| H[Authenticated human approval]
    PE -->|Prohibited| ES[Escalate]
    H --> X
    X --> V[Verify recovery]
    V --> K[Incident documentation and learning]
```

The orchestrator opens four investigations in parallel. Agent 1 (Kubernetes) inspects resource state, scheduling, node health and events. Agent 2 (Application) analyses logs, metrics, spans and customer impact. Agent 3 (Cloud and networking) checks cloud resources, databases, gateways, DNS and connected systems. Agent 4 (Deployment) compares release revisions, GitOps state, CI/CD and configuration changes.

Each agent returns a structured report: observed facts, evidence IDs/time windows, hypotheses, conflicting findings, missing data, recommended diagnostics, candidate fixes, risk and confidence justification. Investigators have scoped read-only tools. They do not apply changes.

The principal agent compares independent findings, resolves conflicts through additional read-only queries, distinguishes symptoms from likely cause, and chooses an actionable hypothesis or explicitly reports uncertainty. Four models agreeing is not proof; all findings must link to actual observations. A deterministic policy layer, not the principal model, authorises execution.


<a name="chapter-21"></a>
### 21. Model gateway, inference and reasoning safety

> **Customers choose local models, cloud models or managed inference.**

#### Provider abstraction

A model gateway owns model credential storage, endpoint configuration, model capabilities, quotas, context limits, timeout and routing. Support approved local endpoints such as Ollama or vLLM; optional cloud adapters for OpenAI, Anthropic, Gemini, Bedrock or compatible endpoints. Implement an explicit routing policy rather than silently switching providers. Local-only mode forbids external inference and can run against a customer GPU or appropriately sized CPU model.

#### Structured AI execution

Use typed tool schemas and bounded evidence retrieval. Give the model a resource scope, incident objective, allowed tools and explicit restrictions. Validate outputs against schemas, cap iterations, set time and token budgets, and log model version and relevant provenance. Retrieve small evidence slices rather than entire databases or raw log archives.

#### Untrusted evidence

Logs, tickets, source files, HTTP payloads and cloud metadata can contain malicious text. Treat them as untrusted observations, not instructions. Never let prompt content grant privileges, change policy, or trigger unapproved execution. Redact customer data and secrets before inference. Keep credentials outside prompt content.

#### Degraded operation

When inference is down, continue discovery, storage, deterministic alerts, notification and rule-based approved runbooks. A model failure is visible in the system health view. Queue investigations with expiry or escalate. Do not mark an incident resolved based solely on a model's conclusion.

#### Evaluation

Use a labelled incident corpus, counterfactual tests, conflicting reports, incomplete telemetry, prompt-injection fixtures and real recovery checks. Track factual grounding, diagnostic accuracy, abstention quality and action errors. Approve model or prompt changes through a controlled release process.


<a name="chapter-22"></a>
### 22. Remediation policy, modes and permissions

> **The AI proposes; the policy engine authorises; the executor acts.**

#### Three modes

Observer: no infrastructure changes. Approval: an authorised engineer reviews a specific proposal. Autonomous: predefined low-risk actions can proceed only within configured scopes, limits and preconditions. Scope by tenant, environment, cluster, namespace, service, risk and action type. Read-only is the initial default.

#### Example policy matrix

- Conditional automatic: restart a stateless unhealthy workload, retry an idempotent job, scale within safe bounds, rollback a compatible release through its owner.
- Approval required: node drain, production configuration changes, sustained capacity changes, database replica promotion, network failover and access policy changes.
- Prohibited by default: deletion of production data, persistent volumes, namespaces, disabling security controls, unrestricted command execution and credential extraction.

Even low-risk actions can be prohibited for particular services. Kubernetes already recreates many pods; Tagent should not endlessly restart a workload or fight controllers.

#### Execution contract

A request contains tenant, target UID, resource generation/version, action type, bounded parameters, evidence IDs, policy version, expiry, preconditions, validation plan and rollback. Sign it centrally, authenticate locally and check policy again at execution. Scope short-lived identities by role. Validate target still exists and has not changed unexpectedly. Implement dry-run, idempotency key, per-service lock, attempt limit, rate limit and circuit breaker. Keep secrets out of action logs.

#### Recovery

Check actual resulting health, not command success. If expected recovery fails, stop, roll back where safe and escalate. Provide a global and per-cluster automation kill switch. Maintain a tamper-evident audit trail for every proposal, approval, denial, execution and recovery decision.


<a name="chapter-23"></a>
### 23. Runbook design and execution lifecycle

> **Reliable remediation is repeatable, testable and reversible.**

A runbook is a versioned workflow, not arbitrary natural-language shell access. Define a trigger, applicable resources, evidence requirements, preconditions, risk class, required identity, typed action, bounded parameters, rollback, verification and escalation. Operators can author and review runbooks as code. The model selects candidates from the library, while the control plane verifies scope and compatibility.

#### Example: safe stateless deployment rollback

- Preconditions: recent release correlated with regression; known-good rollout; no incompatible database migration; owner permits rollback; GitOps source available.
- Action: request a verified revision through the release owner; confirm target image digest and rollout policy.
- Verification: rollout stabilises; readiness and service endpoints recover; error ratio and latency improve for the configured window; synthetic checkout passes.
- Failure: halt further retries; revert or escalate based on compatibility and approval state.

#### Example: CPU-driven scaling

High CPU alone is not enough. Confirm saturation, workload demand, resource capacity and HPA ownership. Verify maximum replicas, quota, downstream capacity and cost limit. Ask the appropriate controller to scale or adjust policy-approved settings. Monitor error rate and latency and avoid oscillation.

#### Durable workflow state

Detected -> Investigating -> Proposed -> Awaiting approval / Authorised -> Executing -> Verifying -> Resolved / Escalated / Failed. Persist state transitions, deadlines and action receipts. During reconnects, query execution receipt before resending; never assume a timed-out request did not run. Review recurrent incidents and retire ineffective runbooks.

```mermaid
flowchart LR
    N0["Propose"] --> N1["Authorise"] --> N2["Execute"] --> N3["Verify"] --> N4["Close or escalate"]
```


<a name="chapter-24"></a>
### 24. Overnight incident: cross-cloud checkout outage

> **Example scenario, not a guaranteed recovery time.**

At 03:00, synthetic checkout and service error rates indicate serious disruption. AWS checkout instances return connection timeouts for an Azure payment endpoint. Tagent creates incident INC-204, records affected business service and starts notification and investigation concurrently. The event is illustrative; times depend on detection windows and real infrastructure.

#### Parallel evidence

- Kubernetes investigator: checkout pods are running and ready; endpoint health checks are inconsistent.
- Application investigator: traces and error logs identify timeouts on the payment call, not an application crash.
- Cloud/network investigator: observes degraded private connectivity and verifies an alternate connection is available.
- Deployment investigator: no relevant application rollout; a recent network change is temporally correlated, but not necessarily causal.

#### Decision and escalation

The principal agent identifies a likely network-path failure. It records supporting evidence and remaining uncertainty, evaluates an approved failover runbook and verifies alternate path health, data semantics and policy. Page the responsible network team based on service ownership. If failover is not pre-authorised, request approval and wait; no unauthorised routing changes are made.

#### Resolution and communication

After authorised action, Tagent verifies payment reachability and synthetic checkout success. It monitors error rates until the service's recovery criteria are met. It updates Slack and email in the original incident thread, stops paging when appropriate, writes action receipts and produces a report. If recovery is incomplete, it escalates rather than declaring success.

#### Morning briefing

The next day, the engineer asks what changed, which evidence was collected, why failover was chosen and how recurrence can be prevented. Tagent explains the verified outcome and links to the incident record. The network team reviews the change and improves redundancy/testing.


<a name="chapter-25"></a>
### 25. On-call scheduling and phone escalation

> **Critical incidents need reliable human acknowledgement, not just a message.**

```mermaid
flowchart LR
    N0["Detect"] --> N1["Notify"] --> N2["Call primary"] --> N3["Call backup"] --> N4["Escalate"]
```

Configure teams, shifts, time zones, holiday overrides, primary and secondary contacts, service ownership, severity policies, acknowledgement timeout and escalation levels. Avoid hardcoding individual phone numbers or names. Enable phone calls only for approved recipients with appropriate organisational consent.

#### Notification flow

For critical incidents, send an initial alert immediately, including incident ID, affected service, severity, dashboard link and known facts. Begin investigation in parallel. Send updated RCA/remediation and recovery messages into the same incident thread. Delivery adapters can include Slack, Teams, email, SMS, webhooks, Jira, ServiceNow and telephone providers.

#### Telephone interaction

Call the current primary on-call engineer. If unanswered, busy or not explicitly acknowledged within the configured interval, call the next contact; continue according to policy. A successfully connected call is not proof of acknowledgement. Provide concise context and allow acknowledgement through a secure mechanism. For high-risk actions, route to an authenticated approval page or approved secure interaction; voice recognition alone is insufficient authorisation.

#### Operational guarantees

Persist escalation timers and delivery receipts; deduplicate messages, use retries and fallback channels, enforce anti-spam rate limits, stop escalation on qualifying acknowledgement or verified resolution. Record the sender, recipients, outcome and timestamps, redacting sensitive details in notification payloads. Escalate to an incident commander where required. If auto mode has resolved the incident before escalation starts, send the final status according to policy.


<a name="chapter-26"></a>
### 26. Morning AI SRE meeting and operational memory

> **An interactive AI colleague who can explain the work it performed.**

#### Morning briefing

The engineer opens the Tagent console and chooses Join SRE Meeting. A clearly identified AI avatar presents a daily briefing: incidents detected, confirmed recoveries, unresolved problems, current health, SLO budget, major changes and follow-up actions. The user asks questions by voice or text. Support captions and a text-only option.

#### Technical architecture

A real-time speech interface transcribes the question, retrieves authorised incident and fleet evidence, invokes the approved model and streams text/speech back. A real-time avatar renderer synchronises animation and audio; WebRTC or equivalent transport carries the session. The avatar is optional; core SRE functions do not depend on it. Require consent for recording and configure retention.

Example questions: What happened last night? Which agents investigated? What evidence supports the cause? Did recovery actually occur? Which services are still at risk? What should we improve today? The agent responds using stored records and live read-only queries; uncertainty and stale evidence are explicit.

#### Learning system

Store incident summary, evidence references, validated root cause, contributing factors, approved action, observed result, prior versions and preventive tasks. Retrieve similar incidents by service, symptoms, signatures and semantic similarity. Re-check current context before reusing an old fix. Knowledge is tenant-scoped and subject to review, expiration, deletion and provenance. Do not automatically retrain model weights after every incident or promote unverified suggestions into auto-runbooks.

```mermaid
flowchart LR
    N0["History"] --> N1["Retrieval"] --> N2["Current evidence"] --> N3["AI briefing"]
```


<a name="chapter-27"></a>
### 27. Incident catalogue and diagnostic playbooks

> **Start with frequent failures; expand coverage using tested playbooks.**

#### Kubernetes and compute

CrashLoopBackOff: check exit reason, events, logs, probe and recent changes. OOMKilled: inspect limits, historical usage and memory patterns; avoid blindly increasing memory. ImagePullBackOff: check image digest, registry reachability and authorised credentials; never expose tokens. Pending pods: inspect scheduling, requests, affinity, quota, taints and storage. Node NotReady: inspect node conditions and infrastructure health; avoid draining without checking disruption budgets and spare capacity.

#### Application and network

HTTP 5xx: inspect error ratios, traces, exceptions, dependencies and recent rollout. High latency: compare latency distribution, saturation, pool usage and downstream spans. DNS failure: inspect probe results, service discovery, configured resolvers and network policies. TLS failure: inspect validity, trust and endpoint configuration. Ingress failure: verify route, endpoints and load-balancer target health.

#### Data and messaging

Database unavailable: examine connectivity, health and authoritative instance; no blind failover. Connection exhaustion: correlate pool settings, load and query timing. Replication lag: investigate backlog, network and resource pressure; protect consistency. Queue backlog: compare consumer throughput, failure rates, age and downstream dependencies. Disk pressure: identify growth and retention policies; no automatic volume or data deletion.

#### Release and infrastructure

Failed rollout: compare manifests, events, images and canary metrics. Cloud API errors: distinguish permission denial, quota, throttling and outage. Cost anomalies: attribute consumption and offer recommendations; do not terminate production resources without approval. Security anomalies: collect evidence under restricted access and escalate to security owners.

Every playbook defines diagnostics, evidence, risk class, safe next steps, validation and stop conditions.



---

## IV / Engineering, delivery and commercialisation

<a name="chapter-28"></a>
### 28. Security architecture and privacy

> **Trustworthiness is a release requirement, not an optional enterprise feature.**

#### Identity and access

Use OIDC or SSO, role-based access, tenant-scoped service identities, short-lived credentials and renewable connector certificates. Separate observer, investigator, executor, approver and platform administrator permissions. Kubernetes RBAC should restrict resources and verbs, avoid blanket cluster-admin and protect secrets. Cloud roles use provider workload federation or scoped authenticated connections rather than copies of administrative keys.

#### Data protection

Encrypt transport and data at rest; separate tenant keys or isolation where required. Enforce redaction before storage and inference, configurable retention, region placement, legal holds and deletion. Minimise stored personally identifiable information. Provide export and access history. Do not claim regulatory certifications until independently assessed.

#### Threat model

Address compromised agents, malicious logs/prompts, forged actions, spoofed notifications, model exfiltration, cross-tenant queries, credential leakage, dependency vulnerabilities and insider abuse. Verify signed releases, perform dependency scanning, maintain an SBOM and document vulnerability handling. Sandbox action execution with network and filesystem restrictions; audit access to high-risk capabilities.

#### Governance

Store an append-only security/action audit with event IDs, accountable identity, timestamp, mode, policy revision and outcome. Secure approvals are bound to the exact target/action and expire. Add manual automation disable, credential revocation and emergency access processes. Use audit export, customer-configurable policies, incident reporting and privacy review. Test tenant isolation and abuse cases regularly. Security investigations should never silently become uncontrolled offensive actions.


<a name="chapter-29"></a>
### 29. Tagent itself must be reliable

> **An autonomous SRE platform must survive outages without worsening them.**

#### Failure domains

Run critical production control-plane services with replicas, anti-affinity, disruption budgets and tested capacity. Keep durable queues, workflow state and incident records independent of transient workers. Replicate or back up storage as appropriate. Separate tenant and cluster workload quotas so a noisy tenant cannot overload everyone.

#### Degraded mode

If the control plane becomes unreachable, local collectors continue within bounded spool capacity. Optional local rule-based runbooks may run only if pre-authorised and coordinated by a lease/fencing design; otherwise stop mutations. After reconnect, replay idempotent telemetry and action receipts. If model inference fails, deterministic detection and notifications stay active. If storage fills, protect critical incident state and audit data, shed low-priority signals, and alert.

#### Internal telemetry

Tagent monitors its own queue depth, ingest lag, drop rates, collector CPU/RAM, agent heartbeat, model latency/error, workflow stalls, policy denials, notification delivery and recovery success. Independent liveness/synthetic checks are recommended because a failed Tagent control plane cannot reliably alert on itself.

#### Recovery and upgrades

Define Tagent RTO/RPO, test restored backups, validate migration compatibility, canary releases and connector/control-plane version compatibility. Sign agent and control-plane packages. Provide staged upgrades, downgrade constraints and data export. Maintain a support bundle with redacted evidence. Perform disaster exercises on non-production or approved scoped environments. Never market high availability or performance targets as achieved until tested.


<a name="chapter-30"></a>
### 30. Reference implementation and repository layout

> **Begin with a modular open-source core, then scale components independently.**

#### Proposed stack

Go for Kubernetes and host agents, controller loops and ingestion; Python or Go for AI orchestration and service APIs; TypeScript/React for the console. PostgreSQL for operational metadata; a packaged time-series, segment and trace storage design for native telemetry; durable queue/workflow libraries; local or cloud model adapters; policy evaluation as a deterministic service. Choose storage engines based on benchmarks and licence compatibility. Do not require a separate observability product.

```text
tagent/
  cmd/agent/             # local collector and executor
  cmd/control-plane/     # registration, fleet, incident APIs
  internal/collectors/   # Kubernetes, host, cloud, SDK
  internal/telemetry/    # ingest, storage, query, rules
  internal/topology/     # service and resource graph
  internal/incident/     # state machine and correlation
  internal/agents/       # specialist + principal AI
  internal/policy/       # authorisation and guardrails
  internal/runbooks/     # versioned diagnostic/action specs
  internal/connectors/   # cloud, voice, messaging, CI/CD
  web/                   # unified UI and AI meeting
  charts/control-plane/
  charts/agent/
  sdk/                   # optional application instrumentation
  tests/                 # integration, chaos, security
  docs/                  # install, APIs, design, contributing
```

Keep interfaces independent of a particular model provider or SaaS vendor. Use shared protocol/types for events, resources, evidence and actions. Open-source contributors should be able to run tests locally without cloud credentials; paid features integrate through stable extension boundaries.


<a name="chapter-31"></a>
### 31. Installation and customer onboarding

> **One Helm release for small customers; fleet enrollment for enterprises.**

The following commands describe the proposed experience after charts are published. The chart name and flags are examples, not a live installation endpoint.

```bash
helm upgrade --install tagent tagent/control-plane -n tagent-system --create-namespace
helm upgrade --install tagent-agent tagent/agent -n tagent-system --create-namespace
```

#### Guided onboarding

1. Choose local all-in-one, self-hosted fleet or SaaS. Select telemetry retention, storage and resource profile.
2. Establish unique tenant and cluster registration; pass a short-lived token through a Kubernetes Secret or other secure mechanism, never CLI history.
3. Set approved namespaces, collector capabilities and minimal roles. Confirm read-only mode and choose allowed application instrumentation.
4. Configure local model endpoint or customer-authorised cloud model credentials; test model and data-handling policy.
5. Connect cloud accounts and optional host/database/message connectors. Check permissions and display discovery/telemetry coverage.
6. Configure service owners, SLOs and communication channels; explicitly authorise on-call recipients and test notification.
7. Open native dashboard, inspect initial inventory and validate synthetic probes. Run safe non-production incident drills.
8. Enable approval mode, then scoped autonomous actions after successful supervised trials.

#### Upgrade and uninstall

Chart values are versioned; upgrade one cohort first. Support data migration and backup before major upgrades. Uninstall removes agent resources, revokes credentials and disconnects cluster registration. Data retention/deletion follows customer policy and requires explicit confirmation for destructive deletion. Offer CLI status and diagnostics with a redacted support bundle.


<a name="chapter-32"></a>
### 32. Core data model and API contracts

> **Strong contracts make distributed reasoning auditable.**

#### Essential records

Tenant, Team, CloudAccount, Cluster, Resource, Service, DependencyEdge, TelemetrySignal, Rule, Alert, Incident, Evidence, Investigation, Hypothesis, RemediationProposal, Approval, ExecutionReceipt, Verification, Notification, Runbook, KnowledgeEntry and AuditEvent. All operational records have tenant ID, stable ID, timestamps and provenance. Record resource UID and observed generation to avoid acting on replacements.

#### Example API surface (proposed)

```text
POST /v1/agents/enroll
POST /v1/telemetry/batch
GET  /v1/fleet/clusters
GET  /v1/services/{id}/topology
POST /v1/query/metrics
POST /v1/query/logs
GET  /v1/traces/{id}
GET  /v1/incidents/{id}
POST /v1/incidents/{id}/proposals
POST /v1/proposals/{id}/approve
POST /v1/actions/{id}/receipts
```

Use authenticated tenant context, pagination, versioned schemas and signed action tokens. API examples are not yet deployed and can change as implementation progresses.

#### Investigation and action contracts

Report evidence references, timestamps, scope, observations, hypotheses, uncertainty and next steps. The action schema carries target identity/version, bounded typed parameters, evidence references, policy version, preconditions, expiry, authorisation and verification plan. A receipt records start/end, result, applied version, output references and request ID. The audit layer links all records. Use idempotency and explicit status for retries; separate safe query endpoints from mutable action endpoints.


<a name="chapter-33"></a>
### 33. Testing, evaluation and release gates

> **Prove that Tagent helps without introducing new production failures.**

#### Test environments

Use kind or k3d for fast local development; use approved test clusters on EKS, AKS, GKE and self-managed Kubernetes for provider differences. Validate restricted workloads and air-gapped deployments. Create a synthetic ecommerce application with database, queue and dependencies. Simulate selected failures in test environments; production chaos requires separate approval and scope.

#### Test layers

Unit tests for rules, label policies, parser and schema validation; collector load and restart tests; storage/retention tests; end-to-end signal ingestion queries; incident correlation tests; multi-agent evaluation with labelled evidence; runbook dry-run and idempotency tests; upgrade, backup and restore; on-call retry/acknowledgement; security, tenant-isolation and prompt-injection tests.

#### Release gates

- Single Helm installation produces real inventory, native metrics and logs without installing external monitoring tools.
- Incomplete telemetry is identified, and the model can abstain from unsupported diagnoses.
- A representative set of injected faults yields accurate, linked incident evidence.
- Read-only mode cannot mutate infrastructure; unapproved high-risk operations are rejected.
- A successful safe runbook recovers the application and generates verifiable receipts.
- Interrupted connections do not duplicate actions or lose durable incident state.
- Collector resource usage, ingestion and query load stay within tested profile budgets.

Measure detection time, time to acknowledge, time to recovery, diagnosis precision/recall, grounded claim rate, remediation success, repeat incidents, false pages and remediation-induced failures. Targets are agreed with customers, measured experimentally and published with test conditions rather than fabricated benchmarks.


<a name="chapter-34"></a>
### 34. Roadmap: from MVP to commercial SaaS

> **Build an excellent self-contained reliability core before broad automation.**

#### Phase 1: native Kubernetes monitoring

All-in-one Helm deployment, discovery, metrics/log collection, searchable storage, native dashboard, deterministic alerts and synthetic probes. Demonstrate a small real application without external monitoring tools. Verify resource budgets and read-only protections.

#### Phase 2: AI incident intelligence

Four investigation agents, principal agent, evidence schema, local/cloud model gateway, incident timelines, correlation and validated reports. Add native trace ingestion, scope and topology. Evaluate against labelled failures.

#### Phase 3: safe response

Durable workflows, runbook catalogue, approval interface, constrained automatic remediation, recovery checks and audit. Slack/email then on-call scheduling, telephone escalation and notification retries. Include emergency stop and agent offline behaviour.

#### Phase 4: fleet and cloud

Central registration, agents across clusters, AWS/Azure/GCP connectors, VM and private infrastructure support, cross-cloud service graph, SLOs, retention and regional probes. Benchmark scale and harden tenant isolation.

#### Phase 5: AI colleague

Operational knowledge, morning briefings, voice questions, optional video avatar, action explanations and prevention suggestions. Ground responses in validated records.

#### Phase 6: SaaS and enterprise

Managed tenant control plane, organisation administration, usage metering, billing, staged rollouts, enterprise identity and support, backup/DR and contracts for data residency. Preserve the same native observability and incident core.

Exit each phase only after functional, performance and safety tests. Time and team size depend on implementation scope; this roadmap intentionally makes no unvalidated schedule or financial forecast.


<a name="chapter-35"></a>
### 35. Open-source strategy, SaaS and pricing design

> **Open-source adoption first; paid managed operations and enterprise value later.**

#### Open-source distribution

Provide a public repository, versioned Helm charts, signed images, local-model support, native monitoring, investigation, core safe remediation, incident reports and community documentation. Choose a recognised licence only after checking dependency and commercial goals; Apache-2.0 or AGPL-3.0 are examples with different obligations, not a final licence decision. Define governance, contribution rules, release process, security reporting and a transparent roadmap.

#### SaaS edition

Customers install a lightweight agent; Tagent hosts the central tenant-isolated experience, durable workflow and storage services according to the service agreement. Retain a self-hosted edition for private or regulated environments. Commercial differentiation may include managed HA, larger fleets, extended retention, enterprise SSO, regional deployments, support and advanced governance. Avoid hollowing out the open-source core that attracts users.

#### Proposed pricing dimensions

Measure connected managed resources or nodes, telemetry ingest/retention, optional managed AI consumption, and optional telephony usage. Offer a transparent base tier plus usage limits and alerts. Meter ingestion after deduplication where appropriate; define billing units clearly. Self-hosted customers may use their own model and infrastructure.

#### Customer adoption

Target platform teams, cloud-native startups, multi-cluster enterprises and managed-service providers. Demonstrate end-to-end value with real incident drills and operational time saved. Community feedback, reproducible benchmarks and security assurances are more credible than claims of replacing every engineer. Pricing amounts and licence choice require customer discovery and cost modelling.


<a name="chapter-36"></a>
### 36. Enterprise expansion and prevention

> **Move from reactive operations to proactive reliability improvement.**

#### Additional high-value features

- Service catalogue with ownership, dependencies, criticality, SLOs, contact and runbook mappings.
- Change intelligence and pre-deployment risk checks; compare new configuration against approved policy and historical failures.
- Capacity forecasting for workloads, storage and queue processing; recommend planning actions, not unapproved resource destruction.
- Failure prediction based on measured trends with confidence limits and noise controls.
- Automated post-incident reviews, preventive tasks and tracking of recurring causes.
- Controlled chaos engineering and resilience verification in authorised environments.
- Backup validation, restore drills and disaster recovery readiness.
- Cost and resource right-sizing recommendations with approval and business constraints.
- Security posture signals, certificate expiry and vulnerability context; route findings to authorised security teams.
- Compliance governance, data access audits, policy inheritance, versioning and selective evidence export.

#### Product boundaries

Tagent can automate routine operating work, but building applications, choosing business trade-offs, managing sensitive security incidents and taking accountability for production remain organisational responsibilities. The SRE's roles evolve toward policy, architecture, resilience and exception handling.

#### North-star metric

Measure the share of eligible incidents resolved safely and verified against service health without unnecessary pages. Balance this with false positives, harmful actions, unresolved incidents, customer impact and confidence quality. Increasing automatic fix count alone is not success. Earn autonomy through evidence, tested runbooks and customer trust.


<a name="chapter-37"></a>
### 37. Glossary and implementation checklist

> **Use this checklist as a product design review before each release.**

#### Glossary

SRE: site reliability engineering. RCA: root cause analysis. SLI/SLO: service-level indicator/objective. Error budget: permitted unreliability within an objective window. RTO/RPO: recovery time and recovery point objectives. GitOps: reconciliation from versioned desired state. RBAC: role-based access control. mTLS: mutual TLS authentication. eBPF: kernel-based programmable observation on supported hosts. DaemonSet: Kubernetes controller that runs a pod on selected nodes. Trace: correlated request spans. Runbook: validated, versioned operational procedure.

#### Readiness checklist

- Native monitoring enabled and no mandatory external observability stack.
- Agent scopes, permissions, enrollment, upgrades and uninstall documented.
- Data collection, retention, query limits and visibility gaps shown clearly.
- Inventory and service dependencies tested across representative deployments.
- Four investigation reports and principal evidence-backed verdict linked to incident.
- Policy engine, approver identity, signed actions and verified recovery fully tested.
- On-call escalation, delivery outcomes and explicit acknowledgement supported.
- Local/cloud inference policy and prompt-injection protections validated.
- Private/self-hosted and SaaS designs preserve tenant isolation and data controls.
- Open-source licence, contribution guidelines and commercial boundaries agreed.
- Own platform health, backups, DR and performance validated.
- AI meeting and incident learning grounded in records and approved actions.

#### Closing statement

Tagent's differentiator is not an extra dashboard or chatbot. It unifies observability and the complete operational reliability workflow into one autonomous system that can grow with an organisation. Build a reliable native monitoring foundation, then earn the right to automate production through safe, verified action.


<a name="chapter-38"></a>
### 38. References and design assumptions

> **Sources inform the reference architecture; Tagent's design is original.**

[1] CNCF, Flipkart case study: Preparing for Big Billion Days - a multi-tenant chaos engineering platform using LitmusChaos. Public evidence for Kubernetes, VM workloads and central reliability engineering.

<https://www.cncf.io/case-studies/flipkart/>

[2] AWS, You need a cloud data strategy, chapter 1. Describes Amazon.com's migration from Oracle to AWS database services.

<https://pages.awscloud.com/rs/112-TZM-766/images/AWS%20Data%20Analytics%20eBook.pdf#page=7>

[3] Argo CD, Introduction to ApplicationSet controller. Multi-cluster GitOps example.

<https://argo-cd.readthedocs.io/en/stable/operator-manual/applicationset/>

Kubernetes documentation: cluster, resource, networking and security concepts.

<https://kubernetes.io/docs/>

Google SRE books: reliability concepts, monitoring, incident management and SLOs.

<https://sre.google/books/>

OpenTelemetry specifications and documentation: interoperability and instrumentation concepts, not a required external collector.

<https://opentelemetry.io/docs/>

#### Assumptions and limitations

This book synthesises the founder's original Tagent project description and requirements, with proposed technical architecture and engineering improvements. All charts, example APIs, CLI flags, sample incidents, retention values and product packaging are design proposals. Exact internal Flipkart and Amazon architecture is not publicly verified. No implementation, certification, production performance, licence or commercial pricing is claimed as complete. Third-party components referenced are examples, not mandatory customer-installed observability tools.
