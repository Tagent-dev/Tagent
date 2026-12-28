package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	appsv1 "k8s.io/api/apps/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes/fake"

	"github.com/tagent-ai/tagent/backend/services/remediation/internal/approvals"
)

func approvalRouter() *gin.Engine {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.POST("/execute", executeAction)
	r.GET("/approvals", listApprovals)
	r.POST("/approvals/:id/approve", approveRequest)
	r.POST("/approvals/:id/reject", rejectRequest)
	return r
}

func call(r *gin.Engine, method, path, user, body string) (int, map[string]any) {
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	if user != "" {
		req.Header.Set("X-Tagent-User", user)
	}
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	var out map[string]any
	_ = json.Unmarshal(w.Body.Bytes(), &out)
	return w.Code, out
}

func setupApproval(t *testing.T) *gin.Engine {
	t.Helper()
	resetTestState()
	mode = "approval-required"
	guardianConfig = GuardianConfig{ProtectedNamespace: "kube-system"}
	approvalQueue = approvals.New(time.Hour, 50)
	replicas := int32(2)
	client = fake.NewSimpleClientset(&appsv1.Deployment{
		ObjectMeta: metav1.ObjectMeta{Namespace: "prod", Name: "api"},
		Spec:       appsv1.DeploymentSpec{Replicas: &replicas},
	})
	return approvalRouter()
}

func replicasNow(t *testing.T) int32 {
	t.Helper()
	d, err := client.AppsV1().Deployments("prod").Get(context.Background(), "api", metav1.GetOptions{})
	if err != nil {
		t.Fatal(err)
	}
	return *d.Spec.Replicas
}

const scaleBody = `{"action":"scale-deployment","namespace":"prod","target":"api","reason":"load"}`

func TestApprovalRequiredQueuesInsteadOfRunning(t *testing.T) {
	r := setupApproval(t)
	code, out := call(r, "POST", "/execute", "alice@x.io", scaleBody)
	if code != http.StatusAccepted || out["status"] != "pending-approval" {
		t.Fatalf("expected 202 pending-approval, got %d %v", code, out)
	}
	if replicasNow(t) != 2 {
		t.Fatal("nothing may change before approval")
	}
}

func TestDryRunStillPreviewsWithoutQueueing(t *testing.T) {
	r := setupApproval(t)
	code, out := call(r, "POST", "/execute", "alice@x.io", `{"action":"scale-deployment","namespace":"prod","target":"api","dry_run":true}`)
	if code != 200 || out["status"] != "dry-run" {
		t.Fatalf("dry run should preview directly: %d %v", code, out)
	}
	if n := len(approvalQueue.List("")); n != 0 {
		t.Fatalf("a dry run must not queue anything, queue has %d", n)
	}
}

func TestSecondPersonApprovesAndTheActionRuns(t *testing.T) {
	r := setupApproval(t)
	_, out := call(r, "POST", "/execute", "alice@x.io", scaleBody)
	id := out["approval"].(map[string]any)["id"].(string)

	if code, _ := call(r, "POST", "/approvals/"+id+"/approve", "alice@x.io", ""); code != http.StatusForbidden {
		t.Fatalf("self-approval must be refused, got %d", code)
	}
	if replicasNow(t) != 2 {
		t.Fatal("a refused approval must not run the action")
	}

	code, res := call(r, "POST", "/approvals/"+id+"/approve", "bob@x.io", "")
	if code != 200 {
		t.Fatalf("approve: %d %v", code, res)
	}
	if replicasNow(t) != 3 {
		t.Fatalf("approved scale should have run, replicas=%d", replicasNow(t))
	}
	if code, _ := call(r, "POST", "/approvals/"+id+"/approve", "carol@x.io", ""); code != http.StatusConflict {
		t.Fatalf("an approved request cannot be approved again, got %d", code)
	}
	if replicasNow(t) != 3 {
		t.Fatal("a repeat approval must not run the action twice")
	}
}

func TestRejectedRequestNeverRuns(t *testing.T) {
	r := setupApproval(t)
	_, out := call(r, "POST", "/execute", "alice@x.io", scaleBody)
	id := out["approval"].(map[string]any)["id"].(string)

	if code, _ := call(r, "POST", "/approvals/"+id+"/reject", "bob@x.io", `{"note":"not now"}`); code != 200 {
		t.Fatalf("reject: %d", code)
	}
	if code, _ := call(r, "POST", "/approvals/"+id+"/approve", "carol@x.io", ""); code != http.StatusConflict {
		t.Fatalf("a rejected request cannot be approved, got %d", code)
	}
	if replicasNow(t) != 2 {
		t.Fatal("a rejected request must never run")
	}
	if code, _ := call(r, "POST", "/approvals/APR-missing/approve", "bob@x.io", ""); code != http.StatusNotFound {
		t.Fatalf("unknown id should be 404, got %d", code)
	}
}
