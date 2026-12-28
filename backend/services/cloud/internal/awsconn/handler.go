package awsconn

import (
	"context"
	"errors"
	"net/http"
	"net/url"
	"time"

	"github.com/gin-gonic/gin"
)

// Handler serves the AWS account API. PrincipalARN is the Tagent pod's IAM role
// (non-secret deployment config) that created roles will trust.
type Handler struct {
	Store        Store
	Manager      Manager
	PrincipalARN string
	// TemplateURL is the S3 HTTPS URL of the published connector template.
	// When set, the UI can open the CloudFormation console in one click.
	TemplateURL string
	// SelfRoleARN is a role in the cluster's own AWS account that Tagent may
	// assume directly ("same account" mode, no connector stack).
	SelfRoleARN string
}

func (h Handler) Register(r gin.IRoutes) {
	r.POST("/aws/bootstrap", h.bootstrap)
	r.POST("/aws/accounts/self", h.connectSelf)
	r.GET("/aws/accounts", h.list)
	r.POST("/aws/accounts", h.connect)
	r.DELETE("/aws/accounts/:name", h.remove)
	r.GET("/aws/accounts/:name/stacks", h.stacks)
	r.POST("/aws/accounts/:name/stacks", h.createStack)
	r.DELETE("/aws/accounts/:name/stacks/:stack", h.deleteStack)
}

func ctx(c *gin.Context) (context.Context, context.CancelFunc) {
	return context.WithTimeout(c.Request.Context(), 30*time.Second)
}

func fail(c *gin.Context, code int, msg string) { c.JSON(code, gin.H{"error": msg}) }

// bootstrap gives the user what they need to deploy the connector stack once.
func (h Handler) bootstrap(c *gin.Context) {
	if h.PrincipalARN == "" {
		fail(c, http.StatusServiceUnavailable, "Tagent has no AWS pod identity; set cloud.aws.principalArn in Helm values")
		return
	}
	id, err := NewExternalID()
	if err != nil {
		fail(c, http.StatusInternalServerError, "could not generate external id")
		return
	}
	region := c.Query("region")
	if !regionRe.MatchString(region) {
		region = "us-east-1"
	}
	c.JSON(http.StatusOK, gin.H{
		"external_id":        id,
		"principal_arn":      h.PrincipalARN,
		"connector_template": ConnectorTemplate,
		// Empty when no hosted template is configured; the UI then offers download only.
		"launch_url":   QuickCreateURL(h.TemplateURL, region, h.PrincipalARN, id),
		"same_account": h.SelfRoleARN != "",
	})
}

// connectSelf registers the pod's own role (same AWS account as the cluster).
// No connector stack and no External ID exchange with the user: Tagent creates
// one internally so stacks it deploys still require it.
func (h Handler) connectSelf(c *gin.Context) {
	if h.SelfRoleARN == "" {
		fail(c, http.StatusServiceUnavailable, "same-account mode needs cloud.aws.selfRoleArn in Helm values")
		return
	}
	var req struct {
		Name   string `json:"name"`
		Region string `json:"region"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusBadRequest, "invalid request body")
		return
	}
	id, err := NewExternalID()
	if err != nil {
		fail(c, http.StatusInternalServerError, "could not generate external id")
		return
	}
	a := Account{Name: req.Name, RoleARN: h.SelfRoleARN, ExternalID: id, Region: req.Region}
	if err := a.Validate(); err != nil {
		fail(c, http.StatusBadRequest, err.Error())
		return
	}
	cx, cancel := ctx(c)
	defer cancel()
	if err := h.Manager.Verify(cx, a); err != nil {
		fail(c, http.StatusBadGateway, err.Error())
		return
	}
	if err := h.Store.Save(cx, a); err != nil {
		if errors.Is(err, ErrExists) {
			fail(c, http.StatusConflict, "an account with this name already exists")
			return
		}
		fail(c, http.StatusServiceUnavailable, "credential storage is unavailable")
		return
	}
	c.JSON(http.StatusCreated, gin.H{"status": "connected", "name": a.Name, "account_id": a.AccountID(), "mode": "same_account"})
}

func (h Handler) list(c *gin.Context) {
	cx, cancel := ctx(c)
	defer cancel()
	accts, err := h.Store.List(cx)
	if err != nil {
		fail(c, http.StatusServiceUnavailable, "credential storage is unavailable")
		return
	}
	out := make([]gin.H, 0, len(accts))
	for _, a := range accts {
		out = append(out, gin.H{"name": a.Name, "account_id": a.AccountID(), "role_arn": a.RoleARN, "region": a.Region, "created_at": a.CreatedAt})
	}
	c.JSON(http.StatusOK, gin.H{"accounts": out, "total": len(out)})
}

type connectReq struct {
	Name       string `json:"name"`
	RoleARN    string `json:"role_arn"`
	ExternalID string `json:"external_id"`
	Region     string `json:"region"`
}

func (h Handler) connect(c *gin.Context) {
	var req connectReq
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusBadRequest, "invalid request body")
		return
	}
	a := Account{Name: req.Name, RoleARN: req.RoleARN, ExternalID: req.ExternalID, Region: req.Region}
	if err := a.Validate(); err != nil {
		fail(c, http.StatusBadRequest, err.Error())
		return
	}
	cx, cancel := ctx(c)
	defer cancel()
	if err := h.Manager.Verify(cx, a); err != nil {
		fail(c, http.StatusBadGateway, err.Error())
		return
	}
	if err := h.Store.Save(cx, a); err != nil {
		if errors.Is(err, ErrExists) {
			fail(c, http.StatusConflict, "an account with this name already exists")
			return
		}
		fail(c, http.StatusServiceUnavailable, "credential storage is unavailable")
		return
	}
	c.JSON(http.StatusCreated, gin.H{"status": "connected", "name": a.Name, "account_id": a.AccountID()})
}

func (h Handler) account(c *gin.Context) (Account, context.Context, context.CancelFunc, bool) {
	cx, cancel := ctx(c)
	a, err := h.Store.Get(cx, c.Param("name"))
	if errors.Is(err, ErrNotFound) {
		cancel()
		fail(c, http.StatusNotFound, "account not found")
		return a, nil, nil, false
	}
	if err != nil {
		cancel()
		fail(c, http.StatusServiceUnavailable, "credential storage is unavailable")
		return a, nil, nil, false
	}
	return a, cx, cancel, true
}

func (h Handler) stacks(c *gin.Context) {
	a, cx, cancel, ok := h.account(c)
	if !ok {
		return
	}
	defer cancel()
	list, err := h.Manager.List(cx, a)
	if err != nil {
		fail(c, http.StatusBadGateway, err.Error())
		return
	}
	c.JSON(http.StatusOK, gin.H{"stacks": list, "total": len(list)})
}

func (h Handler) createStack(c *gin.Context) {
	var req struct {
		Kind string `json:"kind"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusBadRequest, "invalid request body")
		return
	}
	a, cx, cancel, ok := h.account(c)
	if !ok {
		return
	}
	defer cancel()
	st, err := h.Manager.Create(cx, a, req.Kind, h.PrincipalARN)
	if err != nil {
		fail(c, http.StatusBadGateway, err.Error())
		return
	}
	c.JSON(http.StatusAccepted, st)
}

func (h Handler) deleteStack(c *gin.Context) {
	a, cx, cancel, ok := h.account(c)
	if !ok {
		return
	}
	defer cancel()
	name, _ := url.PathUnescape(c.Param("stack"))
	if err := h.Manager.Delete(cx, a, name); err != nil {
		fail(c, http.StatusBadGateway, err.Error())
		return
	}
	c.JSON(http.StatusAccepted, gin.H{"status": "deleting", "stack": name})
}

// remove disconnects the account. It refuses while Tagent stacks still exist so
// nothing is orphaned; delete the stacks first.
func (h Handler) remove(c *gin.Context) {
	a, cx, cancel, ok := h.account(c)
	if !ok {
		return
	}
	defer cancel()
	list, err := h.Manager.List(cx, a)
	if err != nil {
		fail(c, http.StatusBadGateway, err.Error())
		return
	}
	if len(list) > 0 {
		fail(c, http.StatusConflict, "delete this account's stacks before disconnecting it")
		return
	}
	if err := h.Store.Delete(cx, a.Name); err != nil {
		fail(c, http.StatusServiceUnavailable, "credential storage is unavailable")
		return
	}
	c.JSON(http.StatusOK, gin.H{"status": "disconnected"})
}
