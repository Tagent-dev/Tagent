package auth

import (
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
)

// Permissions used by the gateway. "admin" is held only by admin accounts.
const (
	PermView        = "view"
	PermRemediate   = "execute-remediation"
	PermIntegration = "manage-integrations"
	PermPolicies    = "manage-policies"
	PermAutoscaling = "manage-autoscaling"
	PermCosts       = "view-costs"
	PermAlerts      = "manage-alerts"
	PermAdmin       = "admin"
)

// rolePermissions is what each role can do before any per-user additions.
var rolePermissions = map[string][]string{
	"Viewer":   {PermView},
	"Operator": {PermView, PermRemediate, PermAlerts},
	"Manager":  {PermView, PermRemediate, PermAlerts, PermIntegration, PermPolicies, PermAutoscaling, PermCosts},
}

// EffectivePermissions returns every permission an account holds: its role's,
// plus any granted individually. Admins hold all of them. A pending account holds none.
func EffectivePermissions(a *Account) map[string]bool {
	out := map[string]bool{}
	if a == nil || a.Pending {
		return out
	}
	if a.IsAdmin {
		for _, p := range []string{PermView, PermRemediate, PermIntegration, PermPolicies, PermAutoscaling, PermCosts, PermAlerts, PermAdmin} {
			out[p] = true
		}
		return out
	}
	for _, p := range rolePermissions[a.Role] {
		out[p] = true
	}
	for _, p := range a.Permissions {
		if knownPermissions[p] { // "*" and unknown names are ignored on purpose
			out[p] = true
		}
	}
	return out
}

// readOnlyPosts are POST routes that only read or ask questions. They need "view", like a GET.
var readOnlyPosts = map[string]bool{
	"/api/v1/rbac/can-i":            true,
	"/api/v1/scan":                  true,
	"/api/v1/ai/chat":               true,
	"/api/v1/ai/analyze":            true,
	"/api/v1/ai/rca":                true,
	"/api/v1/briefing/generate":     true,
	"/api/v1/knowledge/search":      true,
	"/api/v1/knowledge/recommend":   true,
	"/api/v1/risks/analyze":         true,
	"/api/v1/predictive/explain":    true,
	"/api/v1/predictive/collect":    true,
	"/api/v1/plugins/run-detectors": true,
	"/api/v1/plugins/analyze":       true,
	"/api/v1/logs/search":           true,
	"/api/v1/reports/generate":      true,
	"/api/v1/reports/generate-all":  true,
	"/api/v1/sessions":              true,
}

// RequiredPermission says what a request needs. Reads need "view". Writes need
// the permission for their area. A write that is not listed here needs admin,
// so a new route is locked down until someone decides who may use it.
// The second result is false for routes that do their own checks (/auth, /users).
func RequiredPermission(method, path string) (string, bool) {
	if strings.HasPrefix(path, "/api/v1/auth/") || path == "/api/v1/users" || strings.HasPrefix(path, "/api/v1/users/") {
		return "", false
	}
	if method == http.MethodGet || method == http.MethodHead || method == http.MethodOptions {
		return PermView, true
	}
	if readOnlyPosts[path] || strings.HasPrefix(path, "/api/v1/sessions/") {
		return PermView, true
	}
	switch {
	case path == "/api/v1/remediation/policy":
		return PermPolicies, true
	case strings.HasPrefix(path, "/api/v1/remediation/"),
		strings.HasPrefix(path, "/api/v1/guardian/"),
		strings.HasPrefix(path, "/api/v1/night-guardian/"),
		strings.HasPrefix(path, "/api/v1/chaos/"):
		return PermRemediate, true
	case path == "/api/v1/notify", strings.HasPrefix(path, "/api/v1/notify/"),
		strings.HasPrefix(path, "/api/v1/escalation/"),
		strings.HasPrefix(path, "/api/v1/integrations/"):
		return PermIntegration, true
	case strings.HasPrefix(path, "/api/v1/knowledge/"):
		return PermAlerts, true // ingest and feedback shape what the AI recommends
	}
	return PermAdmin, true
}

// allowed reports whether the signed-in account may make this request, and what
// permission was needed. It is a plain function so it can be tested without HTTP.
func allowed(a *Account, method, path string) (ok bool, need string) {
	need, checked := RequiredPermission(method, path)
	if !checked {
		return true, ""
	}
	return EffectivePermissions(a)[need], need
}

// guard enforces authorization for a request whose account is already loaded.
// It returns false (after aborting with 403 and auditing the attempt) when the
// account's role does not allow the request. It never calls c.Next().
func (s *Service) guard(c *gin.Context) bool {
	a := CurrentAccount(c)
	ok, need := allowed(a, c.Request.Method, c.Request.URL.Path)
	if ok {
		return true
	}
	if s.store != nil && a != nil {
		s.store.Audit(c.Request.Context(), AuditEntry{UserID: a.ID, UserName: a.Name, Action: "authz.denied",
			Details: c.Request.Method + " " + c.Request.URL.Path + " needs " + need, IPAddress: c.ClientIP()})
	}
	c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": "your role does not allow this action", "required": need})
	return false
}

// auditWrite records a state-changing API call by a signed-in user: who, which
// route pattern, and the response status. It logs the route pattern rather than
// the URL, so ids and query strings do not end up in the audit trail. Reads and
// /auth routes (which write their own entries) are skipped.
func (s *Service) auditWrite(c *gin.Context) {
	m := c.Request.Method
	if m == http.MethodGet || m == http.MethodHead || m == http.MethodOptions || s.store == nil {
		return
	}
	a := CurrentAccount(c)
	if a == nil || strings.HasPrefix(c.Request.URL.Path, "/api/v1/auth/") {
		return
	}
	route := c.FullPath()
	if route == "" {
		route = c.Request.URL.Path
	}
	s.store.Audit(c.Request.Context(), AuditEntry{UserID: a.ID, UserName: a.Name, Action: "api.write",
		Details: m + " " + route + " -> " + http.StatusText(c.Writer.Status()), IPAddress: c.ClientIP()})
}
