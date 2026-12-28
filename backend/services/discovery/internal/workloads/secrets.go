package workloads

import (
	"context"
	"encoding/json"
	"fmt"
	"sort"
	"strings"

	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes"
)

// Secrets: names, types, key counts and age only. Secret values never reach
// this service. The API server is asked for the "Table" representation of the
// list, which carries a summary row per Secret (Name, Type, Data count, Age)
// and no data. The permission is opt-in (rbac.secrets.enabled in the Helm chart).

const secretsNotEnabled = "Secrets are not enabled. Set rbac.secrets.enabled=true in the Helm values to let Tagent list Secret names and types. Values are never read."

// SecretsResult is the response for the Secrets page.
type SecretsResult struct {
	Enabled bool
	Message string
	Items   []Item
}

// ListSecrets returns one row per Secret. When the service account is not
// allowed to list Secrets it returns Enabled=false instead of an error.
func ListSecrets(ctx context.Context, c kubernetes.Interface, namespace string) (SecretsResult, error) {
	return listSecretTable(ctx, c, namespace, "", secretRows)
}

// ListHelmReleases lists Helm releases. Helm stores each release revision as a
// Secret labelled owner=helm; only those labels are read, never the release data.
func ListHelmReleases(ctx context.Context, c kubernetes.Interface, namespace string) (SecretsResult, error) {
	return listSecretTable(ctx, c, namespace, "owner=helm", helmRows)
}

func listSecretTable(ctx context.Context, c kubernetes.Interface, namespace, selector string, rows func(*metav1.Table) []Item) (SecretsResult, error) {
	rc := c.CoreV1().RESTClient()
	if rc == nil {
		return SecretsResult{}, fmt.Errorf("kubernetes client does not support raw requests")
	}
	req := rc.Get().Resource("secrets").
		SetHeader("Accept", "application/json;as=Table;g=meta.k8s.io;v=v1")
	if namespace != "" {
		req = req.Namespace(namespace)
	}
	if selector != "" {
		req = req.Param("labelSelector", selector)
	}
	var table metav1.Table
	if err := req.Do(ctx).Into(&table); err != nil {
		if apierrors.IsForbidden(err) {
			return SecretsResult{Enabled: false, Message: secretsNotEnabled, Items: []Item{}}, nil
		}
		return SecretsResult{}, err
	}
	return SecretsResult{Enabled: true, Items: rows(&table)}, nil
}

// secretRows maps the API server's Table onto Items. Only the Type, Data and
// Age columns are read, found by name so a column reorder cannot misalign them.
func secretRows(t *metav1.Table) []Item {
	col := map[string]int{}
	for i, d := range t.ColumnDefinitions {
		col[strings.ToLower(d.Name)] = i
	}
	cell := func(row metav1.TableRow, name string) string {
		i, ok := col[name]
		if !ok || i >= len(row.Cells) || row.Cells[i] == nil {
			return ""
		}
		return fmt.Sprint(row.Cells[i])
	}

	out := make([]Item, 0, len(t.Rows))
	for _, r := range t.Rows {
		var meta metav1.PartialObjectMetadata
		name, ns := cell(r, "name"), ""
		if m, ok := rowMeta(r); ok {
			meta = m
			name, ns = m.Name, m.Namespace
		}
		typ := cell(r, "type")
		keys := cell(r, "data")
		detail := typ
		if keys != "" {
			detail = fmt.Sprintf("%s · %s key(s)", typ, keys)
		}
		out = append(out, Item{
			Kind: "Secret", Name: name, Namespace: ns, Status: friendlySecretType(typ),
			Detail: detail, Age: age(meta.CreationTimestamp.Time), CreatedAt: meta.CreationTimestamp.Time,
		})
	}
	return out
}

// friendlySecretType shortens the well-known Secret types for the status column.
func friendlySecretType(t string) string {
	switch t {
	case "Opaque":
		return "Opaque"
	case "kubernetes.io/service-account-token":
		return "SA token"
	case "kubernetes.io/dockerconfigjson", "kubernetes.io/dockercfg":
		return "Registry"
	case "kubernetes.io/tls":
		return "TLS"
	case "kubernetes.io/basic-auth", "kubernetes.io/ssh-auth":
		return "Auth"
	case "":
		return "Unknown"
	}
	if strings.HasPrefix(t, "helm.sh/") {
		return "Helm release"
	}
	return "Other"
}

// helmRows turns Helm release Secrets into one row per release (latest revision),
// using only the labels Helm sets: name, version (revision) and status.
func helmRows(t *metav1.Table) []Item {
	latest := map[string]Item{}
	rev := map[string]int{}
	for _, r := range t.Rows {
		m, ok := rowMeta(r)
		if !ok {
			continue
		}
		name := m.Labels["name"]
		if name == "" {
			continue
		}
		n := 0
		fmt.Sscanf(m.Labels["version"], "%d", &n)
		key := m.Namespace + "/" + name
		if prev, seen := rev[key]; seen && prev >= n {
			continue
		}
		rev[key] = n
		status := m.Labels["status"]
		if status == "" {
			status = "unknown"
		}
		latest[key] = Item{Kind: "HelmRelease", Name: name, Namespace: m.Namespace, Status: status,
			Detail: fmt.Sprintf("revision %d", n), Age: age(m.CreationTimestamp.Time), CreatedAt: m.CreationTimestamp.Time}
	}
	out := make([]Item, 0, len(latest))
	for _, it := range latest {
		out = append(out, it)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Namespace != out[j].Namespace {
			return out[i].Namespace < out[j].Namespace
		}
		return out[i].Name < out[j].Name
	})
	return out
}

// rowMeta returns the object metadata attached to a Table row. A decoded table
// holds the raw JSON of each row's PartialObjectMetadata, so it is parsed here.
func rowMeta(r metav1.TableRow) (metav1.PartialObjectMetadata, bool) {
	if m, ok := r.Object.Object.(*metav1.PartialObjectMetadata); ok && m != nil {
		return *m, true
	}
	if len(r.Object.Raw) == 0 {
		return metav1.PartialObjectMetadata{}, false
	}
	var m metav1.PartialObjectMetadata
	if err := json.Unmarshal(r.Object.Raw, &m); err != nil {
		return metav1.PartialObjectMetadata{}, false
	}
	return m, true
}
