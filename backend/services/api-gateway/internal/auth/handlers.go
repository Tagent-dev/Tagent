package auth

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net/http"
	"net/mail"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
)

const (
	ctxAccountKey  = "tagent.account"
	minPasswordLen = 10
	maxPasswordLen = 72 // bcrypt limit
	maxFieldLen    = 200
)

var validRoles = map[string]bool{"Viewer": true, "Operator": true, "Manager": true}

// Service bundles the store and signer for the HTTP layer.
type Service struct {
	store   *Store
	signer  *Signer
	limiter *loginLimiter
}

// NewService builds the auth service. store may be nil (MongoDB offline):
// every auth route then answers 503 so the UI can show a clear message.
func NewService(store *Store, signer *Signer) *Service {
	return &Service{store: store, signer: signer, limiter: newLoginLimiter(10, 15*time.Minute)}
}

// publicAccount is what the API returns about an account. Never includes hashes.
func publicAccount(a *Account) gin.H {
	return gin.H{
		"id": a.ID, "name": a.Name, "email": a.Email, "phone": a.Phone,
		"company": a.Company, "role": a.Role, "cluster_name": a.ClusterName,
		"is_admin": a.IsAdmin, "permissions": a.Permissions,
		"created_at": a.CreatedAt, "last_login": a.LastLogin,
		"activated": a.HasPassword() && !a.Pending,
		"pending":   a.Pending,
		"job_title": a.JobTitle,
	}
}

func (s *Service) ready(c *gin.Context) bool {
	if s.store == nil || s.signer == nil {
		c.AbortWithStatusJSON(http.StatusServiceUnavailable, gin.H{"error": "login service unavailable: MongoDB is not connected"})
		return false
	}
	return true
}

func noStore(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	c.Next()
}

func (s *Service) session(c *gin.Context, a *Account) {
	tok, err := s.signer.Issue(a)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to issue session"})
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"token":      tok,
		"expires_in": int(s.signer.TTL().Seconds()),
		"account":    publicAccount(a),
	})
}

// RequireAuth validates the Bearer token and loads the account.
func (s *Service) RequireAuth() gin.HandlerFunc {
	return func(c *gin.Context) {
		if !s.ready(c) {
			return
		}
		h := c.GetHeader("Authorization")
		if !strings.HasPrefix(h, "Bearer ") {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": "authentication required"})
			return
		}
		claims, err := s.signer.Verify(strings.TrimPrefix(h, "Bearer "))
		if err != nil {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": err.Error()})
			return
		}
		a, err := s.store.Get(c.Request.Context(), claims.Subject)
		if err != nil {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": "account no longer exists"})
			return
		}
		if a.Pending {
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": ErrPending.Error()})
			return
		}
		c.Set(ctxAccountKey, a)
		c.Next()
	}
}

// RequireAdmin must run after RequireAuth.
func RequireAdmin() gin.HandlerFunc {
	return func(c *gin.Context) {
		a := CurrentAccount(c)
		if a == nil || !a.IsAdmin {
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": "admin access required"})
			return
		}
		c.Next()
	}
}

// CurrentAccount returns the authenticated account, if any.
func CurrentAccount(c *gin.Context) *Account {
	v, ok := c.Get(ctxAccountKey)
	if !ok {
		return nil
	}
	a, _ := v.(*Account)
	return a
}

// EnforceAPI protects every /api/v1 route except the public auth routes.
// Enabled with AUTH_ENFORCE=true.
func (s *Service) EnforceAPI() gin.HandlerFunc {
	require := s.RequireAuth()
	return func(c *gin.Context) {
		p := c.Request.URL.Path
		if !strings.HasPrefix(p, "/api/v1/") || c.Request.Method == http.MethodOptions || isPublicAuthPath(p) {
			c.Next()
			return
		}
		require(c) // sign-in check; loads the account and continues the chain
	}
}

// Authorize is the role check. Mount it after EnforceAPI so the account is loaded.
// Requests with no signed-in account (public auth routes) pass through.
func (s *Service) Authorize() gin.HandlerFunc {
	return func(c *gin.Context) {
		if CurrentAccount(c) == nil {
			c.Next()
			return
		}
		if !s.guard(c) {
			return
		}
		c.Next()
		s.auditWrite(c)
	}
}

func isPublicAuthPath(p string) bool {
	switch p {
	case "/api/v1/auth/status", "/api/v1/auth/setup", "/api/v1/auth/login", "/api/v1/auth/activate", "/api/v1/auth/signup":
		return true
	}
	return strings.HasPrefix(p, "/api/v1/auth/verify/")
}

// Register mounts all auth and user-management routes.
func (s *Service) Register(r *gin.Engine) {
	g := r.Group("/api/v1", noStore)

	g.GET("/auth/status", s.status)
	g.POST("/auth/setup", s.setup)
	g.POST("/auth/login", s.login)
	g.GET("/auth/verify/:token", s.verifyAccessToken)
	g.POST("/auth/activate", s.activate)
	g.POST("/auth/signup", s.signup)

	authed := g.Group("", s.RequireAuth())
	authed.GET("/auth/me", s.me)
	authed.POST("/auth/logout", s.logout)
	authed.GET("/auth/admin", s.adminInfo)

	admin := authed.Group("", RequireAdmin())
	admin.GET("/users", s.listUsers)
	admin.POST("/users", s.createUser)
	admin.DELETE("/users/:id", s.deleteUser)
	admin.POST("/users/:id/access-link", s.regenerateLink)
	admin.POST("/users/:id/approve", s.approveUser)
	admin.GET("/auth/audit", s.auditLog)
	admin.GET("/settings/workspace", s.getWorkspace)
	admin.PATCH("/settings/workspace", s.patchWorkspace)
	admin.POST("/settings/workspace/reset", s.resetWorkspace)
}

func (s *Service) status(c *gin.Context) {
	if s.store == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"setup_complete": false, "store": "unavailable"})
		return
	}
	exists, err := s.store.AdminExists(c.Request.Context())
	if err != nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"setup_complete": false, "store": "unavailable"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"setup_complete": exists, "store": "mongodb"})
}

type setupRequest struct {
	Name        string `json:"name"`
	Email       string `json:"email"`
	Phone       string `json:"phone"`
	Company     string `json:"company"`
	Role        string `json:"role"`
	ClusterName string `json:"cluster_name"`
	Password    string `json:"password"`
}

func (s *Service) setup(c *gin.Context) {
	if !s.ready(c) {
		return
	}
	var req setupRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid request body"})
		return
	}
	if msg := validateFields(map[string]string{"name": req.Name, "company": req.Company, "role": req.Role}, req.Phone, req.ClusterName); msg != "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": msg})
		return
	}
	if msg := validateEmail(req.Email); msg != "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": msg})
		return
	}
	if msg := validatePassword(req.Password); msg != "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": msg})
		return
	}
	a := &Account{
		Name: strings.TrimSpace(req.Name), Email: req.Email, Phone: strings.TrimSpace(req.Phone),
		Company: strings.TrimSpace(req.Company), Role: strings.TrimSpace(req.Role),
		ClusterName: strings.TrimSpace(req.ClusterName),
	}
	if err := s.store.CreateAdmin(c.Request.Context(), a, req.Password); err != nil {
		if errors.Is(err, ErrAdminExists) {
			c.JSON(http.StatusConflict, gin.H{"error": "an admin account already exists, please sign in"})
			return
		}
		log.Printf("auth: create admin failed: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to create admin account"})
		return
	}
	s.store.Audit(c.Request.Context(), AuditEntry{UserID: a.ID, UserName: a.Name, Action: "admin.setup", IPAddress: c.ClientIP()})
	s.session(c, a)
}

func (s *Service) login(c *gin.Context) {
	if !s.ready(c) {
		return
	}
	var req struct {
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	if err := c.ShouldBindJSON(&req); err != nil || req.Email == "" || req.Password == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "email and password are required"})
		return
	}
	key := c.ClientIP() + "|" + normalizeEmail(req.Email)
	if wait := s.limiter.blocked(key); wait > 0 {
		c.Header("Retry-After", fmt.Sprintf("%d", int(wait.Seconds())+1))
		c.JSON(http.StatusTooManyRequests, gin.H{"error": "too many failed sign-in attempts, try again later"})
		return
	}
	a, err := s.store.Authenticate(c.Request.Context(), req.Email, req.Password)
	if err != nil {
		if errors.Is(err, ErrPending) {
			c.JSON(http.StatusForbidden, gin.H{"error": "your account is waiting for admin approval"})
			return
		}
		if errors.Is(err, ErrBadCredential) {
			s.limiter.fail(key)
			s.store.Audit(c.Request.Context(), AuditEntry{UserName: normalizeEmail(req.Email), Action: "login.failed", IPAddress: c.ClientIP()})
			c.JSON(http.StatusUnauthorized, gin.H{"error": "invalid email or password"})
			return
		}
		log.Printf("auth: login lookup failed: %v", err)
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "login service unavailable"})
		return
	}
	s.limiter.reset(key)
	s.store.Audit(c.Request.Context(), AuditEntry{UserID: a.ID, UserName: a.Name, Action: "login.success", IPAddress: c.ClientIP()})
	s.session(c, a)
}

func (s *Service) verifyAccessToken(c *gin.Context) {
	if !s.ready(c) {
		return
	}
	a, err := s.store.FindByAccessToken(c.Request.Context(), c.Param("token"))
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"valid": false, "error": "invalid or already used access link"})
		return
	}
	company := ""
	if adm, err := s.store.Admin(c.Request.Context()); err == nil {
		company = adm.Company
	}
	c.JSON(http.StatusOK, gin.H{
		"valid":   true,
		"user":    gin.H{"id": a.ID, "name": a.Name, "email": a.Email, "role": a.Role},
		"company": company,
	})
}

func (s *Service) activate(c *gin.Context) {
	if !s.ready(c) {
		return
	}
	var req struct {
		Token    string `json:"token"`
		Password string `json:"password"`
	}
	if err := c.ShouldBindJSON(&req); err != nil || req.Token == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "token and password are required"})
		return
	}
	if msg := validatePassword(req.Password); msg != "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": msg})
		return
	}
	a, err := s.store.Activate(c.Request.Context(), req.Token, req.Password)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			c.JSON(http.StatusNotFound, gin.H{"error": "invalid or already used access link"})
			return
		}
		log.Printf("auth: activate failed: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to activate account"})
		return
	}
	s.store.Audit(c.Request.Context(), AuditEntry{UserID: a.ID, UserName: a.Name, Action: "account.activated", IPAddress: c.ClientIP()})
	s.session(c, a)
}

func (s *Service) me(c *gin.Context) {
	a := CurrentAccount(c)
	out := publicAccount(a)
	if !a.IsAdmin {
		if adm, err := s.store.Admin(c.Request.Context()); err == nil {
			out["company"] = adm.Company
			out["cluster_name"] = adm.ClusterName
		}
	}
	c.JSON(http.StatusOK, out)
}

func (s *Service) logout(c *gin.Context) {
	a := CurrentAccount(c)
	s.store.Audit(c.Request.Context(), AuditEntry{UserID: a.ID, UserName: a.Name, Action: "logout", IPAddress: c.ClientIP()})
	c.JSON(http.StatusOK, gin.H{"status": "signed out"})
}

func (s *Service) adminInfo(c *gin.Context) {
	adm, err := s.store.Admin(c.Request.Context())
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "no admin configured"})
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"id": adm.ID, "name": adm.Name, "email": adm.Email, "phone": adm.Phone,
		"company": adm.Company, "role": adm.Role, "cluster_name": adm.ClusterName,
	})
}

func (s *Service) listUsers(c *gin.Context) {
	members, err := s.store.ListMembers(c.Request.Context())
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to list users"})
		return
	}
	out := make([]gin.H, 0, len(members))
	for i := range members {
		out = append(out, publicAccount(&members[i]))
	}
	c.JSON(http.StatusOK, gin.H{"users": out, "total": len(out)})
}

func (s *Service) createUser(c *gin.Context) {
	var req struct {
		Name        string   `json:"name"`
		Email       string   `json:"email"`
		Phone       string   `json:"phone"`
		Role        string   `json:"role"`
		Permissions []string `json:"permissions"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid request body"})
		return
	}
	if req.Role == "" {
		req.Role = "Viewer"
	}
	if !validRoles[req.Role] {
		c.JSON(http.StatusBadRequest, gin.H{"error": "role must be Viewer, Operator or Manager"})
		return
	}
	if msg := validateFields(map[string]string{"name": req.Name}, req.Phone, ""); msg != "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": msg})
		return
	}
	if msg := validateEmail(req.Email); msg != "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": msg})
		return
	}
	perms := sanitizePermissions(req.Permissions)
	a := &Account{Name: strings.TrimSpace(req.Name), Email: req.Email, Phone: strings.TrimSpace(req.Phone), Role: req.Role, Permissions: perms}
	token, err := s.store.CreateMember(c.Request.Context(), a)
	if err != nil {
		if errors.Is(err, ErrDuplicate) {
			c.JSON(http.StatusConflict, gin.H{"error": "an account with this email already exists"})
			return
		}
		log.Printf("auth: create user failed: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to create user"})
		return
	}
	actor := CurrentAccount(c)
	s.store.Audit(c.Request.Context(), AuditEntry{UserID: actor.ID, UserName: actor.Name, Action: "user.created", Details: a.Email + " as " + a.Role, IPAddress: c.ClientIP()})
	// The raw token is returned exactly once; only its hash is stored.
	c.JSON(http.StatusCreated, gin.H{
		"status": "created", "user": publicAccount(a),
		"token": token, "access_link": "/access/" + token,
	})
}

func (s *Service) regenerateLink(c *gin.Context) {
	token, err := s.store.RegenerateAccessToken(c.Request.Context(), c.Param("id"))
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			c.JSON(http.StatusNotFound, gin.H{"error": "user not found"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to create access link"})
		return
	}
	actor := CurrentAccount(c)
	s.store.Audit(c.Request.Context(), AuditEntry{UserID: actor.ID, UserName: actor.Name, Action: "user.link_regenerated", Details: c.Param("id"), IPAddress: c.ClientIP()})
	c.JSON(http.StatusOK, gin.H{"token": token, "access_link": "/access/" + token})
}

func (s *Service) deleteUser(c *gin.Context) {
	if err := s.store.DeleteMember(c.Request.Context(), c.Param("id")); err != nil {
		if errors.Is(err, ErrNotFound) {
			c.JSON(http.StatusNotFound, gin.H{"error": "user not found"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to delete user"})
		return
	}
	actor := CurrentAccount(c)
	s.store.Audit(c.Request.Context(), AuditEntry{UserID: actor.ID, UserName: actor.Name, Action: "user.deleted", Details: c.Param("id"), IPAddress: c.ClientIP()})
	c.JSON(http.StatusOK, gin.H{"status": "deleted", "id": c.Param("id")})
}

func (s *Service) auditLog(c *gin.Context) {
	entries, err := s.store.RecentAudit(c.Request.Context(), 100)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to read audit log"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"logs": entries})
}

// ===== validation =====

func validateEmail(e string) string {
	e = strings.TrimSpace(e)
	if e == "" || len(e) > 254 {
		return "a valid email address is required"
	}
	addr, err := mail.ParseAddress(e)
	if err != nil || addr.Address != e || !strings.Contains(e[strings.LastIndex(e, "@")+1:], ".") {
		return "a valid email address is required"
	}
	return ""
}

func validatePassword(p string) string {
	n := utf8.RuneCountInString(p)
	if n < minPasswordLen {
		return fmt.Sprintf("password must be at least %d characters", minPasswordLen)
	}
	if len(p) > maxPasswordLen {
		return fmt.Sprintf("password must be at most %d bytes", maxPasswordLen)
	}
	return ""
}

func validateFields(required map[string]string, optional ...string) string {
	for name, v := range required {
		v = strings.TrimSpace(v)
		if v == "" {
			return name + " is required"
		}
		if len(v) > maxFieldLen {
			return name + " is too long"
		}
	}
	for _, v := range optional {
		if len(v) > maxFieldLen {
			return "field is too long"
		}
	}
	return ""
}

var knownPermissions = map[string]bool{
	"view": true, "execute-remediation": true, "manage-integrations": true, "manage-policies": true,
	"manage-autoscaling": true, "view-costs": true, "manage-alerts": true,
}

func sanitizePermissions(in []string) []string {
	out := []string{"view"}
	seen := map[string]bool{"view": true}
	for _, p := range in {
		if knownPermissions[p] && !seen[p] {
			seen[p] = true
			out = append(out, p)
		}
	}
	return out
}

// ===== brute-force protection (in-memory, per gateway replica) =====

type loginLimiter struct {
	mu     sync.Mutex
	max    int
	window time.Duration
	hits   map[string][]time.Time
}

func newLoginLimiter(max int, window time.Duration) *loginLimiter {
	return &loginLimiter{max: max, window: window, hits: map[string][]time.Time{}}
}

func (l *loginLimiter) prune(key string, now time.Time) []time.Time {
	kept := l.hits[key][:0]
	for _, t := range l.hits[key] {
		if now.Sub(t) < l.window {
			kept = append(kept, t)
		}
	}
	if len(kept) == 0 {
		delete(l.hits, key)
		return nil
	}
	l.hits[key] = kept
	return kept
}

func (l *loginLimiter) blocked(key string) time.Duration {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := time.Now()
	h := l.prune(key, now)
	if len(h) >= l.max {
		return l.window - now.Sub(h[0])
	}
	return 0
}

func (l *loginLimiter) fail(key string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.hits[key] = append(l.hits[key], time.Now())
}

func (l *loginLimiter) reset(key string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	delete(l.hits, key)
}

// Shutdown closes the store.
func (s *Service) Shutdown(ctx context.Context) {
	if s.store != nil {
		_ = s.store.Close(ctx)
	}
}

// signup: public self-registration. Creates a pending Viewer account; it
// cannot sign in until an admin approves it. Job title is free text and
// never controls permissions. Rate-limited with the same limiter as login.
func (s *Service) signup(c *gin.Context) {
	if !s.ready(c) {
		return
	}
	key := "signup|" + c.ClientIP()
	if wait := s.limiter.blocked(key); wait > 0 {
		c.Header("Retry-After", fmt.Sprintf("%d", int(wait.Seconds())+1))
		c.JSON(http.StatusTooManyRequests, gin.H{"error": "too many sign-up attempts, try again later"})
		return
	}
	s.limiter.fail(key) // every attempt counts toward the window

	var req struct {
		Name     string `json:"name"`
		Email    string `json:"email"`
		Company  string `json:"company"`
		JobTitle string `json:"job_title"`
		Password string `json:"password"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid request body"})
		return
	}
	if msg := validateFields(map[string]string{"name": req.Name, "company": req.Company}, req.JobTitle); msg != "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": msg})
		return
	}
	if msg := validateEmail(req.Email); msg != "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": msg})
		return
	}
	if msg := validatePassword(req.Password); msg != "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": msg})
		return
	}
	if exists, err := s.store.AdminExists(c.Request.Context()); err == nil && !exists {
		c.JSON(http.StatusConflict, gin.H{"error": "no admin yet: create the admin account first"})
		return
	}
	a := &Account{Name: strings.TrimSpace(req.Name), Email: req.Email, Company: strings.TrimSpace(req.Company), JobTitle: strings.TrimSpace(req.JobTitle)}
	if err := s.store.CreateSignup(c.Request.Context(), a, req.Password); err != nil {
		if errors.Is(err, ErrDuplicate) {
			c.JSON(http.StatusConflict, gin.H{"error": "an account with this email already exists"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to create account"})
		return
	}
	s.store.Audit(c.Request.Context(), AuditEntry{UserID: a.ID, UserName: a.Name, Action: "signup.pending", Details: a.Email, IPAddress: c.ClientIP()})
	c.JSON(http.StatusCreated, gin.H{"status": "pending", "message": "Account created. An admin must approve it before you can sign in."})
}

func (s *Service) approveUser(c *gin.Context) {
	var req struct {
		Role string `json:"role"`
	}
	_ = c.ShouldBindJSON(&req)
	if req.Role != "" && !validRoles[req.Role] {
		c.JSON(http.StatusBadRequest, gin.H{"error": "role must be Viewer, Operator or Manager"})
		return
	}
	a, err := s.store.Approve(c.Request.Context(), c.Param("id"), req.Role)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			c.JSON(http.StatusNotFound, gin.H{"error": "no pending account with this id"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to approve account"})
		return
	}
	actor := CurrentAccount(c)
	s.store.Audit(c.Request.Context(), AuditEntry{UserID: actor.ID, UserName: actor.Name, Action: "user.approved", Details: a.Email + " as " + a.Role, IPAddress: c.ClientIP()})
	c.JSON(http.StatusOK, gin.H{"status": "approved", "user": publicAccount(a)})
}

func (s *Service) getWorkspace(c *gin.Context) {
	w, err := s.store.Workspace(c.Request.Context())
	if err != nil {
		log.Printf("settings: workspace read failed: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to load workspace settings"})
		return
	}
	c.Header("ETag", fmt.Sprintf("\"%d\"", w.Version))
	c.JSON(http.StatusOK, w)
}
func (s *Service) patchWorkspace(c *gin.Context) {
	var p WorkspacePatch
	if err := c.ShouldBindJSON(&p); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid request body"})
		return
	}
	a := CurrentAccount(c)
	w, err := s.store.UpdateWorkspace(c.Request.Context(), p, a.ID)
	if err != nil {
		if errors.Is(err, ErrVersionConflict) {
			c.JSON(http.StatusConflict, gin.H{"error": err.Error()})
			return
		}
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	s.store.Audit(c.Request.Context(), AuditEntry{UserID: a.ID, UserName: a.Name, Action: "workspace.updated", Details: fmt.Sprintf("version %d", w.Version), IPAddress: c.ClientIP()})
	c.Header("ETag", fmt.Sprintf("\"%d\"", w.Version))
	c.JSON(http.StatusOK, w)
}
func (s *Service) resetWorkspace(c *gin.Context) {
	var req struct {
		Version int64 `json:"version"`
	}
	if err := c.ShouldBindJSON(&req); err != nil || req.Version < 1 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "version is required"})
		return
	}
	a := CurrentAccount(c)
	w, err := s.store.ResetWorkspace(c.Request.Context(), req.Version, a.ID)
	if err != nil {
		if errors.Is(err, ErrVersionConflict) {
			c.JSON(http.StatusConflict, gin.H{"error": err.Error()})
			return
		}
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	s.store.Audit(c.Request.Context(), AuditEntry{UserID: a.ID, UserName: a.Name, Action: "workspace.reset", Details: fmt.Sprintf("version %d", w.Version), IPAddress: c.ClientIP()})
	c.JSON(http.StatusOK, w)
}
