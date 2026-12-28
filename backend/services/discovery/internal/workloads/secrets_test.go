package workloads

import (
	"encoding/json"
	"strings"
	"testing"

	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/runtime"
)

func tableWith(cols []string, rows ...metav1.TableRow) *metav1.Table {
	t := &metav1.Table{}
	for _, c := range cols {
		t.ColumnDefinitions = append(t.ColumnDefinitions, metav1.TableColumnDefinition{Name: c})
	}
	t.Rows = rows
	return t
}

func TestSecretRowsReadsNamedColumnsOnly(t *testing.T) {
	obj := &metav1.PartialObjectMetadata{ObjectMeta: metav1.ObjectMeta{Name: "db-creds", Namespace: "prod"}}
	tbl := tableWith([]string{"Name", "Type", "Data", "Age"},
		metav1.TableRow{Cells: []interface{}{"db-creds", "Opaque", int64(3), "5d"}, Object: runtime.RawExtension{Object: obj}})

	items := secretRows(tbl)
	if len(items) != 1 {
		t.Fatalf("want 1 item, got %d", len(items))
	}
	it := items[0]
	if it.Name != "db-creds" || it.Namespace != "prod" || it.Status != "Opaque" {
		t.Fatalf("unexpected item: %+v", it)
	}
	if !strings.Contains(it.Detail, "3 key(s)") {
		t.Fatalf("detail should show the key count, got %q", it.Detail)
	}
}

func TestSecretRowsSurvivesColumnReorderAndMissingCells(t *testing.T) {
	tbl := tableWith([]string{"Age", "Type", "Name"},
		metav1.TableRow{Cells: []interface{}{"1h", "kubernetes.io/tls"}})
	items := secretRows(tbl)
	if len(items) != 1 || items[0].Status != "TLS" {
		t.Fatalf("type should be read by column name: %+v", items)
	}
}

func TestSecretRowsNeverContainsData(t *testing.T) {
	// A row only ever carries the summary cells; confirm nothing beyond Detail is populated.
	tbl := tableWith([]string{"Name", "Type", "Data", "Age"},
		metav1.TableRow{Cells: []interface{}{"x", "Opaque", int64(1), "1d"}})
	it := secretRows(tbl)[0]
	if it.Labels != nil || it.Ready != nil {
		t.Fatalf("unexpected fields set: %+v", it)
	}
}

func TestFriendlySecretType(t *testing.T) {
	cases := map[string]string{
		"": "Unknown", "Opaque": "Opaque", "helm.sh/release.v1": "Helm release",
		"kubernetes.io/dockerconfigjson": "Registry", "custom/type": "Other",
	}
	for in, want := range cases {
		if got := friendlySecretType(in); got != want {
			t.Errorf("%q: got %q want %q", in, got, want)
		}
	}
}

func rawMeta(t *testing.T, name, ns string, labels map[string]string) runtime.RawExtension {
	t.Helper()
	b, err := json.Marshal(metav1.PartialObjectMetadata{ObjectMeta: metav1.ObjectMeta{Name: name, Namespace: ns, Labels: labels}})
	if err != nil {
		t.Fatal(err)
	}
	return runtime.RawExtension{Raw: b}
}

func TestSecretRowsDecodesRawRowObjects(t *testing.T) {
	// The API server returns each row's metadata as raw JSON.
	tbl := tableWith([]string{"Name", "Type", "Data", "Age"},
		metav1.TableRow{Cells: []interface{}{"tls-cert", "kubernetes.io/tls", int64(2), "2d"}, Object: rawMeta(t, "tls-cert", "web", nil)})
	it := secretRows(tbl)[0]
	if it.Name != "tls-cert" || it.Namespace != "web" || it.Status != "TLS" {
		t.Fatalf("raw row object was not decoded: %+v", it)
	}
}

func TestHelmRowsKeepsLatestRevisionOnly(t *testing.T) {
	tbl := tableWith([]string{"Name"},
		metav1.TableRow{Object: rawMeta(t, "sh.helm.release.v1.app.v1", "prod", map[string]string{"name": "app", "version": "1", "status": "superseded"})},
		metav1.TableRow{Object: rawMeta(t, "sh.helm.release.v1.app.v3", "prod", map[string]string{"name": "app", "version": "3", "status": "deployed"})},
		metav1.TableRow{Object: rawMeta(t, "sh.helm.release.v1.app.v2", "prod", map[string]string{"name": "app", "version": "2", "status": "superseded"})},
		metav1.TableRow{Object: rawMeta(t, "sh.helm.release.v1.db.v1", "data", map[string]string{"name": "db", "version": "1", "status": "failed"})},
	)
	items := helmRows(tbl)
	if len(items) != 2 {
		t.Fatalf("want one row per release, got %d: %+v", len(items), items)
	}
	// Sorted by namespace: data/db first.
	if items[0].Name != "db" || items[0].Status != "failed" {
		t.Fatalf("unexpected first row: %+v", items[0])
	}
	if items[1].Name != "app" || items[1].Status != "deployed" || items[1].Detail != "revision 3" {
		t.Fatalf("latest revision should win: %+v", items[1])
	}
}
