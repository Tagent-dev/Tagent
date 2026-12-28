# Tagent Installation Guide

> **Incidents happen. Tagent handles them.**

Complete installation and deployment guide for the open-source, self-hosted and proposed managed SaaS editions of Tagent.

**Status:** Proposed installation contract and operational guide. The Tagent charts, repository URLs, values, component names, dashboard and enrollment flow in this document are not verified released artefacts. Validate them against the actual release before executing Tagent-specific commands.  
**Author:** Yaswanth Reddy Arumulla  
**Related:** [Vision](vision.md) · [Architecture](architecture.md) · [Technology stack](technology-stack.md) · [API reference](api-reference.md) · [Plugin SDK](plugin-sdk.md) · [Roadmap](roadmap.md)

## Table of contents

1. [Deployment options](#1-deployment-options)
2. [Prerequisites and sizing](#2-prerequisites-and-sizing)
3. [Installation packages and preflight](#3-installation-packages-and-preflight)
4. [Quick installation with Helm](#4-quick-installation-with-helm)
5. [Configure the AI model](#5-configure-the-ai-model)
6. [Install on Kind](#6-install-on-kind)
7. [Install on Minikube](#7-install-on-minikube)
8. [Install on Amazon EKS](#8-install-on-amazon-eks)
9. [Install on Google GKE](#9-install-on-google-gke)
10. [Install on Azure AKS](#10-install-on-azure-aks)
11. [Install on on-premises Kubernetes](#11-install-on-on-premises-kubernetes)
12. [Multi-cluster and multi-cloud installation](#12-multi-cluster-and-multi-cloud-installation)
13. [Managed SaaS installation](#13-managed-saas-installation)
14. [Local development with Docker Compose](#14-local-development-with-docker-compose)
15. [VMs and non-Kubernetes infrastructure](#15-vms-and-non-kubernetes-infrastructure)
16. [Configuration reference](#16-configuration-reference)
17. [Native observability and onboarding](#17-native-observability-and-onboarding)
18. [On-call and safe remediation](#18-on-call-and-safe-remediation)
19. [Production security and high availability](#19-production-security-and-high-availability)
20. [Air-gapped installation](#20-air-gapped-installation)
21. [Upgrade, rollback and backup](#21-upgrade-rollback-and-backup)
22. [Troubleshooting](#22-troubleshooting)
23. [Uninstall and cleanup](#23-uninstall-and-cleanup)
24. [Installation acceptance checklist](#24-installation-acceptance-checklist)
25. [Official platform references](#25-official-platform-references)

## 1. Deployment options

Tagent packages its own native collection, query, storage interfaces, alerting, dashboard, AI investigation, policy and incident response. No separate Prometheus, Grafana, EFK, Datadog, Loki or Jaeger installation is required.

| Profile | Install where | What to install |
|---|---|---|
| Developer lab | Kind, Minikube | All-in-one chart, modest retention, optional small local model |
| Local development | Linux, macOS, Windows with supported container runtime | Docker Compose development stack |
| Single-cluster self-hosted | EKS, AKS, GKE, on-prem K8s | All-in-one chart with control plane and local agent |
| Multi-cluster self-hosted | Dedicated management cluster plus workload clusters | Control plane once; enrolled agent per workload cluster |
| Managed SaaS | Customer workload clusters | Agent chart only; customer-approved connectivity to managed control plane |
| VM/bare metal | Authorised hosts or site-local gateway | Host collector package; central Tagent control plane |
| Air-gapped | Private Kubernetes or local environment | Offline charts, signed images, local model and local data services |

### Single-cluster architecture

```mermaid
flowchart TB
    U[Platform team] --> WEB[Tagent web dashboard]
    subgraph C[Kubernetes cluster]
        subgraph N[Tagent namespace]
            WEB --> API[API gateway]
            API --> OBS[Native observability and ingestion]
            API --> AI[AI engine]
            API --> INC[Incident and remediation]
            INC --> NO[Notification engine]
            OBS --> CH[(ClickHouse)]
            INC --> PG[(PostgreSQL)]
            AI --> M[Optional local model]
            AG[Local Tagent agent] --> OBS
        end
        AG --> W[Authorised workload namespaces]
    end
```

The initial application architecture has seven backend services, one web frontend and one agent type. ClickHouse, PostgreSQL, NATS JetStream and the workflow runtime are supporting infrastructure, not additional mandatory user-managed observability tools. Redis and object storage may be optional, depending on release and profile.

## 2. Prerequisites and sizing

### Software

The originally supplied minimum versions (Kubernetes 1.25 and Helm 3.10) should not be interpreted as supported production versions. Select a Kubernetes release currently supported by the provider and tested by Tagent, and use a supported Helm release matching the chart's compatibility matrix.

| Requirement | Development | Production |
|---|---|---|
| Kubernetes | Supported tested release, Linux workers | Provider-supported patched release validated by Tagent |
| Helm | Compatible Helm 3 or later if supported by chart | Pinned tested version |
| kubectl | Within supported version skew of API server | Same minor as cluster preferred |
| Container runtime | Docker-compatible for Compose/local labs | Provider-supported Kubernetes runtime |
| Storage | Working default StorageClass for persistent profile | Tested durable storage classes and backup support |
| Identity | Authorised installation operator | Dedicated identities, OIDC, scoped RBAC and workload identity |
| Network | DNS, access to approved registry and endpoints | Restricted egress, TLS, private routing where required |

Installation rights are not the same as runtime rights. An authorised operator may need to create cluster-scoped RBAC for the collector. The agent itself must not receive cluster-admin merely because it was installed by an administrator.

### Starting resource estimates (not benchmarked minimums)

| Profile | CPU capacity | RAM capacity | Persistent disk |
|---|---:|---:|---:|
| Agent-only test, excluding app workloads | 1–2 vCPU available | 1–2 GiB available | Buffer according to policy |
| Lightweight developer lab, remote or host model | 4–8 vCPU | 8–12 GiB | 40–80 GiB |
| Self-hosted trial with small local inference model | 8 vCPU | 16 GiB or more | 80–120 GiB or more |
| Production/HA | Start with multiple appropriately sized nodes; benchmark | Size by workload and retention; benchmark | Size by ingestion, replication, retention and backup |

These are planning estimates for Tagent and its dependencies, not guarantees. Account for the OS, node overhead, customer workloads, model memory, storage compaction, queue backlog and failure headroom. A lightweight development profile is only suitable if the implemented release supports it. A small model may fit on a laptop but may not meet investigation quality requirements.

For telemetry storage, estimate daily ingest from measured bytes/sec × 86,400; then use tested compression, retention, replication and free-space overhead. Model files need separate capacity based on selected weights and embedding models. Do not assume a 10 GiB Ollama volume fits all models.

On a laptop with 16 GB physical RAM, start with Docker Compose or a lightweight local Kubernetes profile, run only one environment at a time, and consider hosting inference separately. Do not allocate all RAM to Kubernetes.

### Preflight

```bash
kubectl config get-contexts
kubectl config current-context
kubectl version
kubectl get nodes -o wide
kubectl get storageclass
helm version
kubectl get namespaces
```

Check access to the intended cluster, image registry, DNS, TLS certificates and adequate scheduling capacity. Ensure a suitable StorageClass exists or explicitly configure supported storage options. If the cluster is private, run the administrator commands from an authorised management network.

## 3. Installation packages and preflight

Recommended release layout:

```text
Tagent/
├── helm-charts/
│   ├── tagent/          # all-in-one umbrella chart
│   ├── control-plane/   # central backend + web
│   └── agent/           # independently enrolled cluster agent
├── deploy/
│   └── host-collector/  # future host package
├── docker-compose.dev.yml
├── CONTRIBUTING.md
└── docs/
    └── installation-guide.md
```

Chart names reconcile the existing architecture proposal (`control-plane`, `agent`) and your original all-in-one quick-install chart (`tagent`). They are a recommended packaging convention, not confirmation those paths exist. The actual Chart.yaml and published release notes are authoritative.

Proposed GitHub repository and chart repository, retained from your supplied guide:

- Source: `https://github.com/Tagent-dev/Tagent.git`
- Helm: `https://tagent-dev.github.io/Tagent`

Before deployment, verify the publisher, immutable release, chart name and image registry. If either URL is unavailable or does not contain the proposed charts, stop and use the actual approved release path rather than guessing another repository.

Set the variables below in Bash using real release values. The commands in this guide assume Bash (Linux, macOS, Git Bash or suitable WSL environment).

```bash
export TAGENT_NAMESPACE=tagent
export TAGENT_RELEASE=tagent
export TAGENT_CONTEXT="$(kubectl config current-context)"
# Replace with an actual published compatible chart version:
export TAGENT_VERSION='REPLACE_WITH_RELEASE_VERSION'
```

Every Helm and kubectl example assumes the intended cluster context was checked. Use explicit context switches or `--context` / `--kube-context` for multi-cluster work.

## 4. Quick installation with Helm

### Option A: from a published chart

```bash
helm repo add tagent https://tagent-dev.github.io/Tagent
helm repo update
helm search repo tagent --versions
helm show chart tagent/tagent --version "$TAGENT_VERSION"
helm show values tagent/tagent --version "$TAGENT_VERSION" > tagent-defaults.yaml
```

Review the chart values and the proposed overrides in section 16. Save only supported overrides in `values-local.yaml`. Ensure the selected mode is observer/read-only before installing. Do not commit tokens or passwords in this file.

```bash
helm template "$TAGENT_RELEASE" tagent/tagent \
  --version "$TAGENT_VERSION" -n "$TAGENT_NAMESPACE" \
  -f values-local.yaml > tagent-rendered.yaml
```

Review rendered resources for correct images, persistent volumes, runtime RBAC, privileged pods, public services, hooks and secrets. Treat rendered manifests as potentially sensitive and keep them out of Git. Where supplied, verify signed chart and image provenance using the release's documented trust policy.

```bash
helm upgrade --install "$TAGENT_RELEASE" tagent/tagent \
  --version "$TAGENT_VERSION" \
  --kube-context "$TAGENT_CONTEXT" \
  -n "$TAGENT_NAMESPACE" --create-namespace \
  -f values-local.yaml --wait --wait-for-jobs --timeout 15m
```

### Option B: from source

```bash
git clone https://github.com/Tagent-dev/Tagent.git
cd Tagent
# Check out an actual reviewed release tag or commit before installation.
git status
test -f ./helm-charts/tagent/Chart.yaml
helm dependency build ./helm-charts/tagent
helm lint ./helm-charts/tagent -f values-local.yaml
helm template tagent ./helm-charts/tagent -n tagent -f values-local.yaml
helm upgrade --install tagent ./helm-charts/tagent \
  --kube-context "$TAGENT_CONTEXT" -n tagent --create-namespace \
  -f values-local.yaml --wait --wait-for-jobs --timeout 15m
```

Create or copy your reviewed `values-local.yaml` to the repository directory before running these commands. If building images locally, use the actual project build procedure and configure chart image references to those immutable builds. Do not assume cloning alone builds all images.

### Verify readiness

```bash
helm status tagent -n tagent
kubectl get deployments,statefulsets,daemonsets,jobs -n tagent
kubectl get pods,svc,pvc -n tagent
kubectl get events -n tagent --sort-by='.lastTimestamp'
```

Check all enabled components and completed setup/migration jobs. Helm readiness does not prove end-to-end monitoring, model capability, notification delivery or safe remediation.

### Access dashboard

Discover actual service names with `kubectl get svc -n tagent`. Assuming the release exposes the proposed `tagent-web` service on port 3000:

```bash
kubectl port-forward -n tagent svc/tagent-web 3000:3000 --address 127.0.0.1
```

Open `http://localhost:3000` on the same machine. Follow the release-specific first administrator bootstrap process, change any temporary credentials and configure authentication. Never assume a default admin password or expose the unauthenticated dashboard publicly.

## 5. Configure the AI model

Model serving is a configurable dependency, not a separate monitoring system. Use a trusted local inference server when confidentiality or offline operation requires it; cloud inference is optional.

| Option | Appropriate use |
|---|---|
| Ollama bundled or external | Development, CPU-friendly small models and customer-controlled local inference |
| vLLM or other approved compatible server | Dedicated inference infrastructure, potentially GPU-backed |
| Cloud model adapter | Approved provider, network reachability, budget and data handling agreement |
| No model / degraded AI | Native monitoring must continue; agent reports AI unavailable and escalates where needed |

### Bundled Ollama (if implemented and enabled)

Discover workload names and container names first:

```bash
kubectl get deploy,sts,pods,svc -n tagent
```

Suppose the chart creates an Ollama StatefulSet called `tagent-ollama` and its main container is the default. Replace with actual names from the release:

```bash
kubectl exec -n tagent statefulset/tagent-ollama -- ollama pull llama3.2:1b
kubectl exec -n tagent statefulset/tagent-ollama -- ollama pull nomic-embed-text
kubectl exec -n tagent statefulset/tagent-ollama -- ollama list
```

For a Deployment use `deployment/<actual-name>` instead. Do not use a broad pod selector that might expand to multiple pods. Confirm model weights are on a durable volume. If the release performs model pre-pull automatically, avoid unnecessary duplicate downloads.

The example 1B language model is only a small development option; validate model tool calling, structured output, context length, reasoning quality, latency and failure behaviour before production. The embedding example is required only when the chosen knowledge implementation uses that compatible model. Changing embedding models may require rebuilding the semantic index.

### External local model or cloud provider

Configure the approved endpoint, model name and secret references using actual release settings or supported model management APIs (see [API reference](api-reference.md)). If Ollama is on the host rather than inside Kubernetes, `localhost` inside a pod is not the host. Use an approved reachable address and secure connection; do not expose an unprotected inference server to the internet.

Use protected secret references for cloud credentials, test connection with an approved sample and configure per-tenant redaction, egress and model budget. Local/cloud model output must always pass independent Tagent policy before an infrastructure action.

## 6. Install on Kind

Use this for a disposable local lab. Docker or another supported Kind provider must have sufficient host resources.

```bash
kind create cluster --name tagent-dev --wait 5m --config - <<'KIND'
kind: Cluster
apiVersion: kind.x-k8s.io/v1alpha4
nodes:
  - role: control-plane
  - role: worker
KIND

kubectl --context kind-tagent-dev get nodes
kubectl --context kind-tagent-dev get storageclass
export TAGENT_CONTEXT=kind-tagent-dev
```

Use the source or published chart procedure in section 4, with a lightweight validated profile. If building local images, load each built image into the named cluster:

```bash
# Replace the example image with an actual built image.
kind load docker-image tagent-dev/api-gateway:local --name tagent-dev
```

Repeat for required images and configure chart references accordingly. Use local images only in isolated development. Configure and verify persistent storage provisioning and an appropriate retention policy before starting data services. Use port-forwarding for the dashboard.

## 7. Install on Minikube

```bash
minikube start -p tagent-dev --cpus=4 --memory=8192 --driver=docker
kubectl --context tagent-dev get nodes
kubectl --context tagent-dev get storageclass
export TAGENT_CONTEXT=tagent-dev
```

Run section 4 using a tested lightweight profile; 8 GiB assigned to Minikube may not fit the full stateful stack plus local inference. Keep at least some memory for the host, choose external inference if necessary and adjust after checking actual scheduling.

```bash
kubectl --context tagent-dev -n tagent get pods,svc,pvc
kubectl --context tagent-dev -n tagent port-forward svc/tagent-web 3000:3000
```

Avoid depending on `minikube service` for a ClusterIP-only dashboard; port-forwarding is the consistent approach. If using a NodePort development service, inspect actual access and bind only to an intended address.

## 8. Install on Amazon EKS

Prefer an existing authorised cluster. Cloud cluster creation incurs charges even if Tagent has no workloads running. Review quota, budget, networking and sizing before creating anything.

### Connect to existing EKS

```bash
aws sts get-caller-identity
aws eks update-kubeconfig --region us-east-1 --name EXISTING_EKS_CLUSTER
kubectl config current-context
kubectl get nodes
kubectl get storageclass
export TAGENT_CONTEXT="$(kubectl config current-context)"
```

### Optional dedicated paid lab cluster

```bash
# Run only after approving costs and selecting a supported node type.
eksctl create cluster --name tagent-lab --region us-east-1 \
  --nodes 2 --node-type m5.xlarge --managed
aws eks update-kubeconfig --region us-east-1 --name tagent-lab
kubectl get nodes
export TAGENT_CONTEXT="$(kubectl config current-context)"
```

Example node type is a planning choice, not a recommendation for every region or workload. For production use approved infrastructure-as-code, private networking, appropriate node groups, durable CSI storage, workload identity and restricted cluster endpoint access. Check quotas and whether the configured storage driver/classes support required features.

Install the all-in-one chart for a single-cluster environment, or only the agent if a central Tagent control plane already exists. Keep the web service ClusterIP; prefer authorised port-forwarding or a private authenticated TLS ingress.

AWS integrations such as EC2/RDS/SQS are configured separately with narrowly scoped workload or cross-account roles. Installing into EKS does not grant visibility into all AWS accounts or resources.

## 9. Install on Google GKE

Use a selected GCP project with billing enabled and required permissions. Confirm `gke-gcloud-auth-plugin` is available where required for kubectl access.

### Existing cluster

```bash
gcloud auth list
gcloud config get-value project
gcloud container clusters get-credentials EXISTING_GKE_CLUSTER \
  --zone us-central1-a --project YOUR_PROJECT_ID
kubectl get nodes
kubectl get storageclass
export TAGENT_CONTEXT="$(kubectl config current-context)"
```

For a regional cluster, use the appropriate `--region` instead of `--zone`.

### Optional dedicated paid Standard cluster

```bash
gcloud container clusters create tagent-lab \
  --project YOUR_PROJECT_ID --zone us-central1-a \
  --num-nodes=2 --machine-type=e2-standard-4
gcloud container clusters get-credentials tagent-lab \
  --zone us-central1-a --project YOUR_PROJECT_ID
kubectl get nodes
export TAGENT_CONTEXT="$(kubectl config current-context)"
```

The GKE Standard example provides node-level control useful for testing collectors. In managed restricted modes such as Autopilot, confirm which node mounts, privileges and collection methods are supported; unsupported signals must appear as coverage gaps. Use provider-supported storage and scoped workload identity. Install section 4 (or section 12 agent-only).

## 10. Install on Azure AKS

### Existing cluster

```bash
az account show
az aks get-credentials --resource-group EXISTING_RESOURCE_GROUP \
  --name EXISTING_AKS_CLUSTER
kubectl get nodes
kubectl get storageclass
export TAGENT_CONTEXT="$(kubectl config current-context)"
```

For Entra-integrated clusters, configure the approved authentication plugin if the environment requires it.

### Optional dedicated paid lab cluster

```bash
az group create --name tagent-lab-rg --location centralindia
az aks create --resource-group tagent-lab-rg --name tagent-lab \
  --node-count 2 --node-vm-size Standard_D4s_v5 --generate-ssh-keys
az aks get-credentials --resource-group tagent-lab-rg --name tagent-lab
kubectl get nodes
export TAGENT_CONTEXT="$(kubectl config current-context)"
```

The location and VM size are examples; verify supported SKUs, quotas, pricing and access policies for the selected subscription. Review storage, pod identity, egress and private endpoint requirements. Install the all-in-one chart or agent as appropriate; do not use broad subscription-level rights for the agent.

## 11. Install on on-premises Kubernetes

Tagent can follow the same Helm workflow on a compatible upstream cluster, RKE2, k3s or other conformant distribution, subject to release testing.

1. Confirm API connectivity and supported Kubernetes version.
2. Provide durable StorageClasses for metadata, telemetry, queue persistence and optional local models.
3. Configure internal DNS, private registry and trust certificates.
4. Select a compatible network policy implementation and ingress/gateway.
5. Enable only supported and approved node collector capabilities.
6. Install all-in-one or enroll the site into the central control plane.
7. Configure local models and authorised local communication routes if required.

If security policy blocks host access or kernel features, keep permitted collection active and document missing host-level telemetry. Do not bypass the customer's pod security restrictions to force full collection.

## 12. Multi-cluster and multi-cloud installation

### Topology

```mermaid
flowchart TB
    U[Single dashboard] --> CP[Central Tagent control plane]
    CP --> DB[(Central native storage)]
    EKS[EKS agent] -->|Outbound authenticated TLS| CP
    AKS[AKS agent] -->|Outbound authenticated TLS| CP
    GKE[GKE agent] -->|Outbound authenticated TLS| CP
    ON[On-prem Kubernetes agent] -->|Outbound authenticated TLS| CP
    VM[VM host collector] -->|Outbound authenticated TLS| CP
    EKS --> AWS[Scoped AWS connector]
    AKS --> AZ[Scoped Azure connector]
    GKE --> GC[Scoped GCP connector]
```

Install the control plane once in a dedicated location chosen for reliability, data residency and reachability. Install an independently enrolled agent in every workload cluster. Tagent does not need a shared cross-cloud kubeconfig or a publicly exposed Kubernetes API in every cluster. Its management connectivity is separate from application networks between clouds.

### Step 1: central control plane

```bash
export CENTRAL_CONTEXT='REPLACE_WITH_MANAGEMENT_CONTEXT'
helm show values tagent/control-plane --version "$TAGENT_VERSION"
helm upgrade --install tagent tagent/control-plane \
  --version "$TAGENT_VERSION" --kube-context "$CENTRAL_CONTEXT" \
  -n tagent --create-namespace -f values-central.yaml \
  --wait --wait-for-jobs --timeout 20m
```

Prepare actual release-compatible `values-central.yaml` for persistent stores, resource sizing, OIDC, private/certified ingress, agent endpoint, optional local models and backup. Advertise a reachable, certificate-valid TLS endpoint, e.g. `https://tagent-control.example.com` (placeholder). The endpoint must be reachable from each authorised agent network; a ClusterIP alone in the management cluster is insufficient for external clusters.

### Step 2: issue scoped enrollment tokens

Use the proposed dashboard fleet onboarding or authenticated `POST /v1/agents/enrollment-tokens` from the [API reference](api-reference.md). Create a distinct short-lived, single-use enrollment proof for each cluster with allowed capabilities (inventory, telemetry, read diagnostics), environment and provider. Do not reuse a single token throughout all clouds.

### Step 3: prepare agent configuration

Example `values-agent.yaml` (proposed keys):

```yaml
controlPlane:
  endpoint: https://tagent-control.example.com
  existingCASecret: tagent-control-ca
enrollment:
  existingSecret: tagent-enrollment
  secretKey: token
agent:
  environment: production
  clusterName: eks-production
  provider: aws
  capabilities:
    - inventory
    - telemetry
    - read_diagnostics
remediation:
  mode: observer
```

Prepare the correct CA trust only if needed by the chosen endpoint and approved PKI; do not disable TLS verification. Create a separate values file per cluster with the actual metadata. Do not duplicate the same registered identity between clusters.

### Step 4: install into a chosen workload cluster

Example using a secure, short-lived token file supplied by the authorised operator, accessible only to that operator. Use the customer's secret manager when available. Configure the same secret name/key that the actual chart supports. No token is placed on the command line or committed to Git.

```bash
export TARGET_CONTEXT='REPLACE_WITH_WORKLOAD_CONTEXT'
kubectl --context "$TARGET_CONTEXT" create namespace tagent \
  --dry-run=client -o yaml | kubectl --context "$TARGET_CONTEXT" apply -f -

# File should have restrictive permissions and contain only the enrollment token.
kubectl --context "$TARGET_CONTEXT" -n tagent create secret generic tagent-enrollment \
  --from-file=token=/secure/path/tagent-enrollment-token

helm show values tagent/agent --version "$TAGENT_VERSION"
helm upgrade --install tagent-agent tagent/agent \
  --version "$TAGENT_VERSION" --kube-context "$TARGET_CONTEXT" \
  -n tagent -f values-agent.yaml --wait --timeout 10m

kubectl --context "$TARGET_CONTEXT" -n tagent get pods
```

This example assumes the enrollment Secret is new; do not overwrite an existing credential until correctly revoking/re-enrolling. Remove temporary token material securely after the release's enrollment process completes. The agent should exchange the proof for a renewable cluster-bound identity and connect outbound over authenticated TLS/mTLS. Revoke lost or untrusted identities centrally.

Repeat with a new context, enrollment proof, configuration and cluster identifier for each EKS, AKS, GKE and on-prem cluster. Start in observer mode. Verify fleet inventory, last heartbeat, signal coverage and tenant boundaries from the single dashboard.

### Networking requirements

| Connection | Typical requirement |
|---|---|
| Agent to central endpoint | Outbound HTTPS or authenticated streaming gRPC over approved TLS endpoint, commonly TCP 443 |
| Agent to Kubernetes API | Local cluster access under scoped RBAC |
| Control plane to data stores | Private service networks only |
| Cloud connectors | Outbound access to explicitly approved provider APIs |
| Local/cloud model | Approved inference service, restricted and authenticated |
| Notification adapters | Approved Slack/email/telephone endpoints or local equivalents |
| Dashboard | Authenticated operator access, preferably private or controlled ingress |

Actual ports and protocols must come from the deployed chart and ingress config. Some gateways need explicit streaming/gRPC compatibility and long-lived-session timeouts. On loss of connectivity, buffer only within enforced local limits, mark signals stale centrally, and fail closed for mutable actions if required policy freshness or valid signed authorisation is unavailable.

## 13. Managed SaaS installation

The future managed edition operates the central control plane on behalf of customers. Customers install only the connector/agent in their workload environment unless using an explicitly dedicated deployment.

1. Create organisation and choose region and permitted data processing settings.
2. Sign in through the supported identity provider and assign administrators.
3. Register a cluster and generate a single-use enrollment token.
4. Install the pinned agent release with the SaaS-provided endpoint and secure secret reference.
5. Verify agent connectivity, tenant, coverage and data retention.
6. Configure cloud identities, local or approved managed model routes, alerts and on-call.
7. Start observer mode; expand permissions only after proving policy and verification controls.

Use the agent installation workflow from section 12. The SaaS endpoint, onboarding workflow, subscription tiers and commercial availability are planned, not currently verified. No requirement to install local ClickHouse or other whole-platform services in every SaaS customer cluster.

## 14. Local development with Docker Compose

This is for development of core services without Kubernetes. It does not automatically offer Kubernetes monitoring of the host unless an authorised cluster agent is connected.

```bash
git clone https://github.com/Tagent-dev/Tagent.git
cd Tagent
test -f docker-compose.dev.yml
docker compose -f docker-compose.dev.yml config --quiet
docker compose -f docker-compose.dev.yml up -d
docker compose -f docker-compose.dev.yml ps
```

Use the documented developer configuration for pinned image versions, local ports, secret references, data volumes and backend dependencies. If the Compose file has an optional Ollama service enabled:

```bash
docker compose -f docker-compose.dev.yml exec ollama ollama pull llama3.2:1b
docker compose -f docker-compose.dev.yml exec ollama ollama pull nomic-embed-text
docker compose -f docker-compose.dev.yml exec ollama ollama list
```

Open the dashboard at the port documented by the project (proposed localhost:3000). Bind development endpoints to loopback only. Avoid mounting the host Docker socket or running a privileged container merely to collect telemetry.

```bash
docker compose -f docker-compose.dev.yml logs --tail=100
# Non-destructive stop:
docker compose -f docker-compose.dev.yml stop
```

See the actual CONTRIBUTING.md for running individual Go, Python and Next.js services. Persistent services may consume significant memory and disk even when idle.

## 15. VMs and non-Kubernetes infrastructure

The planned Tagent host collector extends coverage to authorised EC2, GCE, Azure VM, bare-metal Linux and on-premises systems without needing Kubernetes on every machine.

Recommended deployment flow:

1. Install a verified, signed host collector artefact using the published package or approved site-local gateway.
2. Create a dedicated unprivileged service user and explicitly grant necessary collection capabilities.
3. Provide site/host identity and scoped enrollment credential through protected configuration.
4. Connect outbound to the central endpoint with certificate validation and renewable identity.
5. Enable permitted CPU, memory, disk, process and application telemetry, and approved read-only diagnostics.
6. Verify coverage and apply limits, logging, rotation, update and revocation policies.

No actual DEB, RPM, systemd unit or host installer is assumed to exist yet. Host-level access and eBPF support depend on OS/kernel/runtime and customer approval. Application traces/custom business data may require Tagent instrumentation or compatible direct ingestion.

## 16. Configuration reference

The following is a **proposed values contract**, not a guaranteed match to a released Chart.yaml or values.schema.json. Compare actual `helm show values` and release instructions before use. Helm can silently accept unused keys in some charts; a rendered-manifest review and live checks are necessary.

### Example all-in-one values

```yaml
profile: development

agent:
  enabled: true
  nodeCollector:
    enabled: false

remediation:
  mode: observer          # observer | approval | auto
  killSwitch: true        # mutation disabled until explicit safety review

nightGuardian:
  enabled: false

observability:
  metrics:
    enabled: true
  logs:
    enabled: true
  traces:
    enabled: true
  events:
    enabled: true
  retentionDays: 3

ai:
  provider: ollama
  model: llama3.2:1b
  embeddingModel: nomic-embed-text

ollama:
  enabled: true
  persistence:
    enabled: true
    size: 20Gi

web:
  service:
    type: ClusterIP
  ingress:
    enabled: false

persistence:
  enabled: true

networkPolicy:
  enabled: true
```

Use a separately benchmarked lightweight profile for limited-memory machines; disabling a node collector intentionally reduces coverage. Storage classes and volumes for PostgreSQL, ClickHouse, durable queues and workflow persistence need their own release-specific settings. Do not enable a signal without support or claim complete application traces simply because the flag is true.

| Setting area | Recommended design |
|---|---|
| Installation profile | Development, single-cluster production, central control plane, agent |
| Remediation mode | Observer by default; approval or bounded auto only after assessment |
| Kill switch | Deny mutable operations until readiness checks and explicit enablement |
| Observability | Signal toggles, collection scope, cardinality, sampling, retention and ingestion limits |
| Storage | Persistent volumes, storage classes, external managed alternatives and backup |
| Models | Provider endpoint, model, secret reference, timeout, budget and privacy policy |
| Auth | OIDC/SSO or approved self-hosted auth, token lifecycle and least privilege |
| Networking | Private/default-deny, explicit ingress, TLS, approved egress |
| Notifications | Integration references, on-call rota, time zone and escalation policy |
| Plugins | Signed, compatible releases with explicit capability grants |

The mode naming follows observer (read-only), approval (authorised approval), and auto (bounded pre-authorised actions; called autonomous in architecture.md). Existing releases may use literal keys such as `read-only` or `approval-required`; map them explicitly rather than assuming aliases work. The policy engine must enforce the resolved mode; an unknown mode must fail closed.

## 17. Native observability and onboarding

After installation, an authorised operator should:

1. Sign in and confirm current tenant and cluster.
2. Verify agent registration and heartbeat, expected namespaces and resource inventory.
3. Inspect native CPU/memory metrics, workload health, events and redacted logs.
4. Instrument a selected application for full traces and custom/business metrics if required.
5. Configure authorised cloud accounts and connectors for non-Kubernetes services.
6. Build service ownership and dependency topology with visible evidence/gaps.
7. Create an alert rule, synthetic check and appropriate service-level objective.
8. Trigger a controlled non-production incident and review investigation evidence.
9. Verify a valid notification delivery through a configured test channel.
10. Check that Tagent can still collect and detect incidents during model unavailability.

No separate Prometheus/Grafana/EFK stack should be installed for these tests. Optional standard instrumentation protocols do not require a separate collector. Report unsupported metrics, restricted host data and stale signals explicitly.

## 18. On-call and safe remediation

Configure notification integrations using protected credentials. Use a test contact first, then on-call schedule, primary and secondary responder, time zone, severity rules and escalation intervals. Validate Slack/Teams/email and provider callback signatures; phone/voice alone is not approval.

```mermaid
flowchart LR
    I[Detected incident] --> A[AI investigation]
    I --> N[Night Guardian notification]
    N --> P[Primary responder]
    P --> Q{Explicit acknowledgement?}
    Q -->|No by deadline| B[Backup responder]
    Q -->|Yes| K[Track response]
    A --> R[Typed proposal]
    R --> G[Deterministic policy gate]
    G -->|Allowed exact action| X[Local constrained executor]
    G -->|Denied or uncertain| E[Escalate]
    X --> V[Independent recovery verification]
```

Enable in stages:

| Stage | Requirement |
|---|---|
| Observer | Read-only diagnostics and incident reporting; prove no mutation |
| Approval | Authenticated approver, exact signed parameter/target binding, expiry, local checks and audit |
| Auto | Explicitly reviewed allowlisted action, bounded scope, risk and concurrency limits, independent health verification |

Test denial cases and the kill switch before permitting any write credentials. Do not enable auto remediation solely because an AI model reports 85% confidence (the old example's confidence value is not a safety guarantee). Destructive or high-risk actions must be denied or escalated according to deterministic policy; human accountability remains.

For the morning AI SRE meeting, verify that incident reports, evidence, approval and action receipts are retained under approved privacy settings. The avatar/voice capability is optional and planned, grounded in verified logs rather than fabricated results.

## 19. Production security and high availability

### Production checklist

- Separate Tagent namespace, runtime service accounts and scoped RBAC.
- No default cluster-admin, unnecessary host mounts, blanket cloud permissions or plaintext secrets.
- Authenticate dashboard and REST API; use TLS, network policies and approved ingress.
- Keep stateful stores off public networks. Enable encryption and tested backups.
- Establish customer-specific telemetry retention, redaction and data residency.
- Verify signatures and pin images/Helm release revisions; enforce admission policies.
- Separate read-only collection from constrained execution identity.
- Use workload identity/secret broker, rotate credentials and test revocation.
- Test agent authentication, expiration, action signatures, replay denial and outage behaviour.
- Monitor Tagent itself: ingestion lag, backlog, storage use, agent liveness, AI failures and notification delivery.

For production sizing, use measured ingest rates and concurrency, define RPO/RTO and design redundancy per service and storage engine. Stateless services may use multiple replicas, anti-affinity, topology spread and disruption budgets when supported. Stateful replicas require correct quorum/replication, storage and backup semantics; increasing a replica count alone is not HA. Avoid running production on a single node or single unreplicated datacenter dependency. Validate failover rather than assuming the deployment architecture provides availability guarantees.

## 20. Air-gapped installation

The target is a Tagent deployment that can run with no public internet access when all dependencies, models and communication routes are local. Cloud model APIs and external telephony/Slack/email providers cannot operate without approved connectivity.

### Connected staging environment

1. Obtain the approved release, signed chart and packaged dependencies.
2. Enumerate every image from the fully rendered selected profile, including init containers, hooks, backup/migration jobs, optional plugins and supporting infrastructure. Include all required architectures.
3. Mirror verified immutable image digests into a private registry, or export for a supported offline import method.
4. Download approved inference and embedding model artefacts on a connected trusted machine, verify integrity/licences, and package the supported model-store format.
5. Transfer chart, images, signatures/trust data, models, configuration and offline installation tools through an authorised process.

```bash
helm pull tagent/tagent --version "$TAGENT_VERSION" --destination ./offline
helm template tagent "./offline/tagent-$TAGENT_VERSION.tgz" \
  -n tagent -f values-offline.yaml > rendered-offline.yaml
```

Prepare `values-offline.yaml` against actual chart keys: internal registry references for every container, compatible pull policy, local TLS trust, local inference endpoint, no unapproved egress, local data services. Ensure dependencies are vendored in the chart; do not depend on downloading them during offline installation.

### Offline target

Import images into a trusted registry accessible by all selected cluster nodes, or load every image on each applicable node using the actual runtime tooling. `IfNotPresent` is only useful if the exact referenced image is already available; verify digest and release integrity. Never turn off TLS validation to make a registry work.

Pre-populate Ollama's model store using the approved offline import/restore workflow, correct paths and persistent volume permissions for the selected release. Do not assume copying one model file is enough. Verify language and embedding model availability.

```bash
helm upgrade --install tagent "./offline/tagent-$TAGENT_VERSION.tgz" \
  -n tagent --create-namespace -f values-offline.yaml \
  --wait --wait-for-jobs --timeout 20m
```

Test observability, local investigation and local on-call alternatives with public egress truly blocked. Confirm unsupported external adapters show degraded/unavailable status rather than fake delivery.

## 21. Upgrade, rollback and backup

### Before upgrade

1. Read actual release notes and compatibility matrix for charts, agents, storage and plugins.
2. Export reviewed configuration (redact secrets) and back up metadata, telemetry if required, queue state where supported, certificates and configuration.
3. Prove a restore works in a test environment; capture current image digests and installed revision.
4. Review migration compatibility and signed artefacts; stage upgrade on a non-production or canary deployment.
5. Disable automatic mutable actions during maintenance until verified; coordinate notification and recovery workflows.

```bash
helm history tagent -n tagent
helm status tagent -n tagent
helm repo update
# Define NEXT_VERSION using the reviewed supported release.
helm show values tagent/tagent --version "$NEXT_VERSION"
helm upgrade tagent tagent/tagent --version "$NEXT_VERSION" \
  -n tagent -f values-reviewed.yaml --wait --wait-for-jobs --timeout 20m
```

Use release migration instructions; avoid blindly reusing old values. In a fleet, follow the tested compatibility order for control plane and agents, canary agents per provider and confirm current identity and coverage after upgrade.

### Rollback

```bash
helm history tagent -n tagent
# Only after verifying database and configuration compatibility:
helm rollback tagent PREVIOUS_REVISION -n tagent --wait --timeout 15m
```

Replace PREVIOUS_REVISION with a verified number. Helm rollback does not automatically revert database schema migrations, external changes or lost data. Where migration is irreversible, follow tested application recovery/restore procedures. Re-enable auto mode only after safe readiness and verification pass.

## 22. Troubleshooting

Start with the exact target context and release. Collect only redacted logs and configuration before sharing with support.

```bash
kubectl config current-context
helm list -n tagent
helm status tagent -n tagent
kubectl get pods,svc,pvc -n tagent
kubectl get events -n tagent --sort-by='.lastTimestamp'
kubectl get deployments,statefulsets,daemonsets -n tagent
```

| Problem | Investigation / correction |
|---|---|
| Helm repository 404 | Confirm actual release URL/chart index; use approved source chart if available, not guessed URL |
| Unknown chart values | Inspect actual values and schema, render manifests; confirm keys affect resources |
| Pending pods | Describe pod; check node allocation, taints, PVC binding, storage provisioner |
| ImagePullBackOff | Registry reachability, auth reference, digest/tag, architecture and private CA |
| CrashLoopBackOff | Inspect current and previous logs, config, startup dependencies, init/migration status |
| PVC pending | Verify compatible StorageClass, quota, scheduling constraints and CSI driver |
| AI unavailable | Verify model service, actual model pulled, memory, DNS/TLS and approved endpoint |
| Blank dashboard | Port-forward actual service; check gateway routes, web build config, authentication |
| Agent not registered | Verify token expiry/scope, CA, endpoint routing, certificate and identity |
| Agent registered but no signals | Check authorised coverage, capture method, quotas, clock skew and ingestion rejects |
| Can't access another cloud | Confirm authorised connector and scoped identity for that account; agent coverage is not universal |
| Notification missing | Test integration, channel permission, callback signatures and escalation state |
| Action denied | Review actual policy/mode, target revision, scope and kill-switch; do not bypass denial |
| Stale fleet data | Check outbound connection/buffering and ingestion health; distinguish disconnect from workload failure |

Example per-pod diagnostics:

```bash
kubectl describe pod -n tagent ACTUAL_POD
kubectl logs -n tagent ACTUAL_POD --all-containers --tail=100
# Previous log is available only if a prior container instance exists:
kubectl logs -n tagent ACTUAL_POD -c ACTUAL_CONTAINER --previous --tail=100
kubectl describe pvc -n tagent ACTUAL_PVC
```

Optional `kubectl top pods -n tagent` uses the Kubernetes resource metrics API and requires a functioning Metrics Server or compatible provider. It is not a Tagent prerequisite and does not replace Tagent's native monitoring. Use node/pod allocation and Tagent's health diagnostics when unavailable.

For Compose:

```bash
docker compose -f docker-compose.dev.yml ps
docker compose -f docker-compose.dev.yml logs --tail=100
```

Do not diagnose by turning off authentication, privilege restrictions, TLS verification, or granting cluster-admin. Preserve the incident evidence and escalate when unsure.

## 23. Uninstall and cleanup

### Safe uninstall

1. Confirm target context and ownership. Back up data and export required incident/audit records.
2. Disable auto remediation and drain/reconcile in-flight operations.
3. Revoke agent enrollment identities and cloud/integration grants. Review any ongoing notifications.
4. Uninstall the specific release; verify remaining PVCs, cluster-scoped resources and permissions.
5. Delete storage or namespaces only after explicit retention review; do not delete an application namespace.

```bash
kubectl config current-context
helm list -n tagent
# Choose only the actual installed release:
helm uninstall tagent-agent -n tagent
# OR uninstall the all-in-one/control-plane release after confirming dependencies:
# helm uninstall tagent -n tagent
kubectl get all,pvc,secret -n tagent
```

For an all-in-one install substitute `tagent`. Do not uninstall a central control plane while enrolled customers still depend on it. The namespace and PVCs may remain depending on chart ownership and resource retention policy. A namespace deletion can destroy data; do not automate it as part of the default uninstall.

For local development, `docker compose -f docker-compose.dev.yml down` removes the development deployment but generally keeps named volumes unless explicitly requested to remove them.

### Cloud lab cleanup and costs

Uninstalling Tagent does not remove a managed Kubernetes cluster, node pools, load balancers, disks, snapshots or other independently provisioned resources. Use provider inventory and billing tools to verify remaining resources. For a dedicated disposable lab only, after backing up and confirming the exact account/project/subscription, region and ownership, review the provider's cluster deletion procedure. Do not delete an existing shared cluster or an entire resource group to remove Tagent.

## 24. Installation acceptance checklist

These are future acceptance tests to perform, not completed claims.

- [ ] Release provenance, chart version, image digests and supported platform versions verified.
- [ ] Single-cluster all-in-one installation succeeds; no external monitoring stack required.
- [ ] Native dashboard, metrics, logs and Kubernetes events show fresh authorised data.
- [ ] Custom metrics/traces work with appropriate application instrumentation.
- [ ] AI local/cloud model route is tested with structured output and appropriate data policy.
- [ ] Missing signals and model outage are correctly reported.
- [ ] Multi-cluster enrollment succeeds with unique cluster identities and outbound authentication.
- [ ] At least one provider-tested EKS, AKS, GKE and on-prem profile passes connectivity tests.
- [ ] Observer does not mutate workloads, including when AI or plugin requests mutation.
- [ ] Approval, signed scoped actions, kill switch and recovery verification are independently enforced.
- [ ] Night Guardian primary/backup escalation and acknowledgements pass test contacts.
- [ ] No unsafe or plaintext secret appears in chart values, Git, logs or telemetry.
- [ ] Persistent data survives expected rollout and tested restore.
- [ ] Upgrade compatibility and safe rollback/recovery are tested.
- [ ] Air-gapped profile runs without unexpected public network dependencies.
- [ ] Uninstall revokes access and preserves data according to policy.

## 25. Official platform references

These official references support the general platform CLI workflows and compatibility checks; they do not establish that the Tagent charts have been released or tested.

- [Helm usage, install/upgrade flags](https://helm.sh/docs/intro/using_helm/)
- [Helm upgrade reference](https://helm.sh/docs/helm/helm_upgrade/)
- [Kubernetes version skew policy](https://kubernetes.io/releases/version-skew-policy/)
- [kubectl top requirements](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_top/)
- [Kind quick start](https://kind.sigs.k8s.io/docs/user/quick-start/)
- [Minikube start command](https://minikube.sigs.k8s.io/docs/commands/start/)
- [Amazon EKS eksctl tutorial](https://docs.aws.amazon.com/eks/latest/eksctl/tutorial.html)
- [AWS EKS update-kubeconfig](https://docs.aws.amazon.com/cli/latest/reference/eks/update-kubeconfig.html)
- [Google GKE get-credentials](https://docs.cloud.google.com/sdk/gcloud/reference/container/clusters/get-credentials)
- [Microsoft AKS CLI quickstart](https://learn.microsoft.com/azure/aks/learn/quick-kubernetes-deploy-cli)
- [Docker Compose up](https://docs.docker.com/reference/cli/docker/compose/up/)

---

**Implementation boundary:** Tagent is an open-source-first product design. Its packages, compatibility matrix, configuration schema, sizing and safe onboarding flow must be implemented and tested before this becomes a certified release installation guide. This guide keeps the supplied repository and quick-start conventions while correcting the architectural gaps, default safety, cloud connectivity and production deployment requirements.
