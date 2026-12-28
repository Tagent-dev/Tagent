// Package host detects the cloud Tagent is installed in and verifies the
// identity the pod already has there. Nothing is configured by the user: the
// provider comes from the nodes' spec.providerID, and the identity comes from
// the default credential chain of that cloud (pod identity first, then the
// node's identity). No keys are read, stored or returned.
package host

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strings"
	"sync"
	"time"

	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes"
)

// Identity is how Tagent authenticates to the host cloud.
type Identity struct {
	Verified  bool   `json:"verified"`
	Source    string `json:"source"`    // pod_identity | node_identity | none
	Principal string `json:"principal"` // role ARN, client ID or service account email (not secret)
	Error     string `json:"error,omitempty"`
	Hint      string `json:"hint,omitempty"`
}

// Host is the auto-detected cloud account of this cluster.
type Host struct {
	Provider     string   `json:"provider"` // aws | azure | gcp | kind | other
	ProviderName string   `json:"provider_name"`
	Service      string   `json:"service"` // EKS, AKS, GKE ...
	AccountID    string   `json:"account_id"`
	AccountLabel string   `json:"account_label"` // "Account", "Subscription", "Project"
	AccountName  string   `json:"account_name,omitempty"`
	Region       string   `json:"region"`
	Zones        []string `json:"zones"`
	Cluster      string   `json:"cluster,omitempty"`
	ResourceGrp  string   `json:"resource_group,omitempty"`
	Nodes        int      `json:"nodes"`
	DetectedFrom string   `json:"detected_from"`
	Identity     Identity `json:"identity"`
	CheckedAt    string   `json:"checked_at"`
}

var (
	azureProviderRe = regexp.MustCompile(`(?i)^azure:///subscriptions/([0-9a-f-]{36})/resourceGroups/([^/]+)/`)
	gceProviderRe   = regexp.MustCompile(`^gce://([^/]+)/([^/]+)/`)
	aksNodeRGRe     = regexp.MustCompile(`(?i)^MC_(.+)_(.+)_([a-z0-9]+)$`)
)

// Detector caches results so the page doesn't call cloud APIs on every load.
type Detector struct {
	Kube kubernetes.Interface
	HTTP *http.Client
	// VerifyAWS returns (accountID, callerARN) for the pod's AWS identity.
	VerifyAWS func(ctx context.Context, region string) (string, string, error)
	TTL       time.Duration

	mu     sync.Mutex
	cached *Host
	at     time.Time
}

func (d *Detector) Get(ctx context.Context, refresh bool) (*Host, error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	ttl := d.TTL
	if ttl == 0 {
		ttl = time.Minute
	}
	if !refresh && d.cached != nil && time.Since(d.at) < ttl {
		return d.cached, nil
	}
	h, err := d.detect(ctx)
	if err != nil {
		return nil, err
	}
	d.cached, d.at = h, time.Now()
	return h, nil
}

func (d *Detector) detect(ctx context.Context) (*Host, error) {
	nodes, err := d.Kube.CoreV1().Nodes().List(ctx, metav1.ListOptions{})
	if err != nil {
		return nil, fmt.Errorf("read nodes: %w", err)
	}
	h := &Host{Provider: "other", ProviderName: "Unknown", Nodes: len(nodes.Items), Zones: []string{}, CheckedAt: time.Now().UTC().Format(time.RFC3339)}
	zones := map[string]bool{}
	for _, n := range nodes.Items {
		if z := n.Labels["topology.kubernetes.io/zone"]; z != "" {
			zones[z] = true
		}
		if r := n.Labels["topology.kubernetes.io/region"]; r != "" && h.Region == "" {
			h.Region = r
		}
	}
	for z := range zones {
		h.Zones = append(h.Zones, z)
	}
	if len(nodes.Items) == 0 {
		h.DetectedFrom = "no nodes"
		h.Identity = Identity{Source: "none", Error: "the cluster reported no nodes"}
		return h, nil
	}
	n := nodes.Items[0]
	pid := n.Spec.ProviderID
	h.DetectedFrom = "node spec.providerID"
	switch {
	case strings.HasPrefix(pid, "aws://"):
		h.Provider, h.ProviderName, h.Service, h.AccountLabel = "aws", "Amazon Web Services", "EKS", "Account"
		h.Cluster = firstLabel(n.Labels, "alpha.eksctl.io/cluster-name", "eks.amazonaws.com/cluster-name")
		d.awsIdentity(ctx, h)
	case strings.HasPrefix(strings.ToLower(pid), "azure://"):
		h.Provider, h.ProviderName, h.Service, h.AccountLabel = "azure", "Microsoft Azure", "AKS", "Subscription"
		if m := azureProviderRe.FindStringSubmatch(pid); m != nil {
			h.AccountID, h.ResourceGrp = strings.ToLower(m[1]), m[2]
			if c := aksNodeRGRe.FindStringSubmatch(m[2]); c != nil {
				h.Cluster = c[2]
			}
		}
		d.azureIdentity(ctx, h)
	case strings.HasPrefix(pid, "gce://"):
		h.Provider, h.ProviderName, h.Service, h.AccountLabel = "gcp", "Google Cloud", "GKE", "Project"
		if m := gceProviderRe.FindStringSubmatch(pid); m != nil {
			h.AccountID = m[1]
			if h.Region == "" {
				h.Region = zoneToRegion(m[2])
			}
		}
		h.Cluster = firstLabel(n.Labels, "cloud.google.com/gke-cluster-name")
		d.gcpIdentity(ctx, h)
	case strings.HasPrefix(pid, "kind://"):
		h.Provider, h.ProviderName, h.Service = "kind", "Local (kind)", "kind"
		parts := strings.Split(strings.TrimPrefix(pid, "kind://"), "/")
		if len(parts) >= 2 {
			h.Cluster = parts[1]
		}
		h.Identity = Identity{Source: "none", Hint: "This cluster runs on a local machine, so there is no cloud account to connect."}
	default:
		h.DetectedFrom = "node spec.providerID (" + scheme(pid) + ")"
		h.Identity = Identity{Source: "none", Hint: "Tagent recognises EKS, AKS and GKE. On other clusters, connect accounts manually."}
	}
	return h, nil
}

// ----- AWS: default credential chain (IRSA / Pod Identity, then node role via IMDS) -----

func (d *Detector) awsIdentity(ctx context.Context, h *Host) {
	src := "node_identity"
	if os.Getenv("AWS_WEB_IDENTITY_TOKEN_FILE") != "" || os.Getenv("AWS_CONTAINER_CREDENTIALS_FULL_URI") != "" {
		src = "pod_identity"
	}
	h.Identity.Source = src
	if d.VerifyAWS == nil {
		h.Identity.Error = "AWS verification is not configured"
		return
	}
	cx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	acct, arn, err := d.VerifyAWS(cx, h.Region)
	if err != nil {
		h.Identity.Source = "none"
		h.Identity.Error = "No AWS identity reachable from the pod: " + trim(err.Error())
		h.Identity.Hint = "Give the cloud service an IAM role: set cloud.aws.principalArn (IRSA) or create an EKS Pod Identity association for ServiceAccount <release>-cloud."
		return
	}
	h.AccountID, h.Identity.Principal, h.Identity.Verified = acct, arn, true
	if src == "node_identity" {
		h.Identity.Hint = "Using the node's IAM role. For least privilege, give Tagent its own role with IRSA or EKS Pod Identity."
	}
}

// ----- Azure: workload identity token file, else IMDS managed identity -----

func (d *Detector) azureIdentity(ctx context.Context, h *Host) {
	tok, src, principal, err := d.azureToken(ctx)
	h.Identity.Source, h.Identity.Principal = src, principal
	if err != nil {
		h.Identity.Source = "none"
		h.Identity.Error = "No Azure identity reachable from the pod: " + trim(err.Error())
		h.Identity.Hint = "Enable AKS workload identity and set cloud.azure.clientId to a managed identity federated with ServiceAccount <release>-cloud."
		return
	}
	if h.AccountID == "" {
		h.Identity.Error = "subscription could not be read from the node providerID"
		return
	}
	var sub struct {
		DisplayName string `json:"displayName"`
		State       string `json:"state"`
	}
	code, err := d.getJSON(ctx, "https://management.azure.com/subscriptions/"+h.AccountID+"?api-version=2022-12-01",
		map[string]string{"Authorization": "Bearer " + tok}, &sub)
	switch {
	case err != nil:
		h.Identity.Error = "Azure Resource Manager: " + trim(err.Error())
	case code == http.StatusForbidden:
		h.Identity.Error = "The identity works but has no role on this subscription (Reader is enough to show its name)."
		h.Identity.Verified = true // token was issued by Entra for this tenant
	case code != http.StatusOK:
		h.Identity.Error = fmt.Sprintf("Azure Resource Manager returned HTTP %d", code)
	default:
		h.AccountName, h.Identity.Verified = sub.DisplayName, true
	}
	if h.Identity.Verified && src == "node_identity" {
		h.Identity.Hint = "Using the node's managed identity. For least privilege, enable workload identity for Tagent."
	}
}

func (d *Detector) azureToken(ctx context.Context) (token, source, principal string, err error) {
	file, client, tenant := os.Getenv("AZURE_FEDERATED_TOKEN_FILE"), os.Getenv("AZURE_CLIENT_ID"), os.Getenv("AZURE_TENANT_ID")
	if file != "" && client != "" && tenant != "" {
		assertion, rerr := os.ReadFile(file)
		if rerr != nil {
			return "", "pod_identity", client, rerr
		}
		authority := strings.TrimRight(envOr("AZURE_AUTHORITY_HOST", "https://login.microsoftonline.com/"), "/")
		form := url.Values{
			"grant_type": {"client_credentials"}, "client_id": {client}, "scope": {"https://management.azure.com/.default"},
			"client_assertion_type": {"urn:ietf:params:oauth:client-assertion-type:jwt-bearer"}, "client_assertion": {strings.TrimSpace(string(assertion))},
		}
		var out struct {
			AccessToken string `json:"access_token"`
			Error       string `json:"error_description"`
		}
		code, perr := d.postForm(ctx, authority+"/"+url.PathEscape(tenant)+"/oauth2/v2.0/token", form, &out)
		if perr != nil {
			return "", "pod_identity", client, perr
		}
		if code != http.StatusOK || out.AccessToken == "" {
			return "", "pod_identity", client, fmt.Errorf("Entra token exchange failed (HTTP %d) %s", code, firstLine(out.Error))
		}
		return out.AccessToken, "pod_identity", client, nil
	}
	var out struct {
		AccessToken string `json:"access_token"`
		ClientID    string `json:"client_id"`
	}
	q := "http://169.254.169.254/metadata/identity/oauth2/token?api-version=2018-02-01&resource=" + url.QueryEscape("https://management.azure.com/")
	if client != "" {
		q += "&client_id=" + url.QueryEscape(client)
	}
	code, gerr := d.getJSON(ctx, q, map[string]string{"Metadata": "true"}, &out)
	if gerr != nil {
		return "", "none", "", gerr
	}
	if code != http.StatusOK || out.AccessToken == "" {
		return "", "none", "", fmt.Errorf("instance metadata returned HTTP %d", code)
	}
	return out.AccessToken, "node_identity", out.ClientID, nil
}

// ----- GCP: metadata server (GKE Workload Identity or the node service account) -----

func (d *Detector) gcpIdentity(ctx context.Context, h *Host) {
	md := func(path string) (string, error) {
		req, _ := http.NewRequestWithContext(ctx, http.MethodGet, "http://metadata.google.internal/computeMetadata/v1/"+path, nil)
		req.Header.Set("Metadata-Flavor", "Google")
		r, err := d.client().Do(req)
		if err != nil {
			return "", err
		}
		defer r.Body.Close()
		b, _ := io.ReadAll(io.LimitReader(r.Body, 8192))
		if r.StatusCode != http.StatusOK {
			return "", fmt.Errorf("metadata %s: HTTP %d", path, r.StatusCode)
		}
		return strings.TrimSpace(string(b)), nil
	}
	email, err := md("instance/service-accounts/default/email")
	if err != nil {
		h.Identity = Identity{Source: "none", Error: "No Google identity reachable from the pod: " + trim(err.Error()),
			Hint: "Enable GKE Workload Identity and set cloud.gcp.serviceAccount to a Google service account bound to ServiceAccount <release>-cloud."}
		return
	}
	if _, err := md("instance/service-accounts/default/token"); err != nil {
		h.Identity = Identity{Source: "none", Principal: email, Error: "metadata server did not issue a token: " + trim(err.Error())}
		return
	}
	h.Identity = Identity{Verified: true, Principal: email, Source: "pod_identity"}
	if strings.HasSuffix(email, "-compute@developer.gserviceaccount.com") {
		h.Identity.Source = "node_identity"
		h.Identity.Hint = "Using the node's default compute service account. For least privilege, enable Workload Identity for Tagent."
	}
	if p, err := md("project/project-id"); err == nil && p != "" {
		h.AccountID = p
	}
	if c, err := md("instance/attributes/cluster-name"); err == nil && c != "" {
		h.Cluster = c
	}
}

// ----- helpers -----

func (d *Detector) client() *http.Client {
	if d.HTTP != nil {
		return d.HTTP
	}
	return &http.Client{Timeout: 5 * time.Second}
}

func (d *Detector) getJSON(ctx context.Context, u string, headers map[string]string, out any) (int, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return 0, err
	}
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	r, err := d.client().Do(req)
	if err != nil {
		return 0, err
	}
	defer r.Body.Close()
	_ = json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(out)
	return r.StatusCode, nil
}

func (d *Detector) postForm(ctx context.Context, u string, form url.Values, out any) (int, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, u, strings.NewReader(form.Encode()))
	if err != nil {
		return 0, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	r, err := d.client().Do(req)
	if err != nil {
		return 0, err
	}
	defer r.Body.Close()
	_ = json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(out)
	return r.StatusCode, nil
}

func firstLabel(l map[string]string, keys ...string) string {
	for _, k := range keys {
		if v := l[k]; v != "" {
			return v
		}
	}
	return ""
}

func zoneToRegion(z string) string {
	if i := strings.LastIndex(z, "-"); i > 0 && len(z)-i <= 2 {
		return z[:i]
	}
	return z
}

func scheme(pid string) string {
	if i := strings.Index(pid, "://"); i > 0 {
		return pid[:i]
	}
	if pid == "" {
		return "empty"
	}
	return "unrecognised"
}

func envOr(k, d string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return d
}

func firstLine(s string) string { return strings.SplitN(strings.TrimSpace(s), "\n", 2)[0] }

// trim keeps error text short and free of request IDs or tokens.
func trim(s string) string {
	s = firstLine(s)
	if len(s) > 220 {
		s = s[:220] + "…"
	}
	return s
}

// ErrNoKube is returned when the service has no Kubernetes client.
var ErrNoKube = errors.New("kubernetes client is not configured")
