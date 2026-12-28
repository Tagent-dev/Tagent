package auth

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestRequiredPermissionTable(t *testing.T) {
	cases := []struct {
		method, path, want string
		checked            bool
	}{
		{"GET", "/api/v1/pods", PermView, true},
		{"GET", "/api/v1/remediation/history", PermView, true},
		{"POST", "/api/v1/ai/chat", PermView, true},
		{"POST", "/api/v1/rbac/can-i", PermView, true},
		{"POST", "/api/v1/sessions", PermView, true},
		{"DELETE", "/api/v1/sessions/abc", PermView, true},
		{"POST", "/api/v1/remediation/execute", PermRemediate, true},
		{"POST", "/api/v1/remediation/approvals/APR-1/approve", PermRemediate, true},
		{"GET", "/api/v1/remediation/approvals", PermView, true},
		{"POST", "/api/v1/guardian/enable", PermRemediate, true},
		{"PUT", "/api/v1/night-guardian/config", PermRemediate, true},
		{"POST", "/api/v1/chaos/experiments/x/run", PermRemediate, true},
		{"POST", "/api/v1/notify", PermIntegration, true},
		{"PUT", "/api/v1/escalation/config", PermIntegration, true},
		{"PUT", "/api/v1/escalation/workflow", PermIntegration, true},
		{"GET", "/api/v1/escalation/workflow", PermView, true},
		{"POST", "/api/v1/integrations/slack/test", PermIntegration, true},
		{"POST", "/api/v1/escalation/pause", PermIntegration, true},
		{"POST", "/api/v1/escalation/resume", PermIntegration, true},
		{"POST", "/api/v1/integrations/github/send", PermIntegration, true},
		{"POST", "/api/v1/integrations/config/slack", PermIntegration, true},
		{"DELETE", "/api/v1/integrations/config/slack", PermIntegration, true},
		{"GET", "/api/v1/integrations/config/slack", PermView, true},
		{"POST", "/api/v1/knowledge/ingest", PermAlerts, true},
		{"POST", "/api/v1/knowledge/search", PermView, true},
		{"POST", "/api/v1/models/pull", PermAdmin, true},
		{"POST", "/api/v1/models/switch", PermAdmin, true},
		{"POST", "/api/v1/models/test", PermAdmin, true},
		{"DELETE", "/api/v1/models/delete", PermAdmin, true},
		{"POST", "/api/v1/models/cloud/key", PermAdmin, true},
		{"DELETE", "/api/v1/models/cloud/key/openai", PermAdmin, true},
		{"DELETE", "/api/v1/plugins/x", PermAdmin, true},
		{"POST", "/api/v1/cloud/aws/bootstrap", PermAdmin, true},
		{"POST", "/api/v1/cloud/aws/accounts", PermAdmin, true},
		{"POST", "/api/v1/cloud/aws/accounts/prod/stacks", PermAdmin, true},
		{"DELETE", "/api/v1/cloud/aws/accounts/prod/stacks/tagent-prod-bedrock-access", PermAdmin, true},
		{"GET", "/api/v1/cloud/aws/accounts", PermView, true},
		{"POST", "/api/v1/cloud/aws/accounts/self", PermAdmin, true},
		{"GET", "/api/v1/models/providers", PermView, true},
		{"GET", "/api/v1/gpus", PermView, true},
		{"POST", "/api/v1/fleet/clusters", PermAdmin, true},
		// A write nobody has classified must be admin only.
		{"POST", "/api/v1/brand-new-thing", PermAdmin, true},
		// Auth and user routes carry their own checks.
		{"POST", "/api/v1/auth/login", "", false},
		{"GET", "/api/v1/users", "", false},
		{"POST", "/api/v1/users/42/approve", "", false},
	}
	for _, c := range cases {
		got, checked := RequiredPermission(c.method, c.path)
		if got != c.want || checked != c.checked {
			t.Errorf("%s %s: got (%q,%v) want (%q,%v)", c.method, c.path, got, checked, c.want, c.checked)
		}
	}
}

func TestEffectivePermissionsByRole(t *testing.T) {
	viewer := EffectivePermissions(&Account{Role: "Viewer"})
	if !viewer[PermView] || viewer[PermRemediate] || viewer[PermAdmin] {
		t.Fatalf("viewer: %v", viewer)
	}
	op := EffectivePermissions(&Account{Role: "Operator"})
	if !op[PermRemediate] || op[PermIntegration] || op[PermAdmin] {
		t.Fatalf("operator: %v", op)
	}
	mgr := EffectivePermissions(&Account{Role: "Manager"})
	if !mgr[PermIntegration] || !mgr[PermCosts] || mgr[PermAdmin] {
		t.Fatalf("manager: %v", mgr)
	}
	admin := EffectivePermissions(&Account{IsAdmin: true})
	if !admin[PermAdmin] || !admin[PermRemediate] {
		t.Fatalf("admin: %v", admin)
	}
}

func TestPendingAndNilAccountsHoldNothing(t *testing.T) {
	if len(EffectivePermissions(nil)) != 0 {
		t.Fatal("nil account must hold nothing")
	}
	if len(EffectivePermissions(&Account{Role: "Manager", Pending: true, IsAdmin: true})) != 0 {
		t.Fatal("a pending account must hold nothing, whatever its fields say")
	}
}

func TestIndividualGrantsAddToRoleButStarDoesNot(t *testing.T) {
	a := EffectivePermissions(&Account{Role: "Viewer", Permissions: []string{"view", "view-costs", "bogus", "*"}})
	if !a[PermCosts] {
		t.Fatal("an individual grant should apply")
	}
	if a["bogus"] || a[PermAdmin] || a[PermRemediate] {
		t.Fatalf("unknown or wildcard grants must not escalate: %v", a)
	}
}

func TestReadsNeverNeedMoreThanView(t *testing.T) {
	for _, m := range []string{http.MethodGet, http.MethodHead, http.MethodOptions} {
		if got, _ := RequiredPermission(m, "/api/v1/anything"); got != PermView {
			t.Errorf("%s needs %q", m, got)
		}
	}
}

func TestAuthorizeMiddlewareOverHTTP(t *testing.T) {
	gin.SetMode(gin.TestMode)
	svc := &Service{} // no store: the audit trail is skipped, the decision is still enforced

	build := func(acct *Account) *gin.Engine {
		r := gin.New()
		r.Use(func(c *gin.Context) {
			if acct != nil {
				c.Set(ctxAccountKey, acct)
			}
			c.Next()
		})
		r.Use(svc.Authorize())
		ok := func(c *gin.Context) { c.String(200, "ran") }
		r.GET("/api/v1/pods", ok)
		r.POST("/api/v1/remediation/execute", ok)
		r.POST("/api/v1/models/pull", ok)
		return r
	}
	do := func(r *gin.Engine, method, path string) int {
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest(method, path, nil))
		return w.Code
	}

	viewer := build(&Account{Role: "Viewer"})
	if do(viewer, "GET", "/api/v1/pods") != 200 {
		t.Error("viewer should read")
	}
	if do(viewer, "POST", "/api/v1/remediation/execute") != 403 {
		t.Error("viewer must not remediate")
	}

	op := build(&Account{Role: "Operator"})
	if do(op, "POST", "/api/v1/remediation/execute") != 200 {
		t.Error("operator should remediate")
	}
	if do(op, "POST", "/api/v1/models/pull") != 403 {
		t.Error("operator must not manage models")
	}

	if do(build(&Account{IsAdmin: true}), "POST", "/api/v1/models/pull") != 200 {
		t.Error("admin should manage models")
	}
	// No account loaded (a public route): the role check steps aside.
	if do(build(nil), "GET", "/api/v1/pods") != 200 {
		t.Error("requests with no account pass through; sign-in is EnforceAPI's job")
	}
}
