package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestOpenAPIListsRealRoutes(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.GET("/health", func(c *gin.Context) {})
	r.GET("/api/v1/incidents/:id", func(c *gin.Context) {})
	r.POST("/api/v1/auth/login", func(c *gin.Context) {})
	r.GET("/api/v1/files/*path", func(c *gin.Context) {})
	registerOpenAPI(r, "test")

	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/openapi.json", nil))
	if w.Code != http.StatusOK {
		t.Fatalf("status %d", w.Code)
	}
	var doc struct {
		OpenAPI string                               `json:"openapi"`
		Paths   map[string]map[string]map[string]any `json:"paths"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &doc); err != nil {
		t.Fatal(err)
	}
	if doc.OpenAPI != "3.0.3" {
		t.Fatalf("version %q", doc.OpenAPI)
	}

	inc := doc.Paths["/api/v1/incidents/{id}"]["get"]
	if inc == nil {
		t.Fatalf("gin :id should become {id}; paths: %v", keys(doc.Paths))
	}
	if inc["parameters"] == nil {
		t.Fatal("path parameter missing")
	}
	if sec, _ := inc["security"].([]any); len(sec) != 1 {
		t.Fatalf("a protected route must require bearerAuth: %v", inc["security"])
	}
	if sec, _ := doc.Paths["/api/v1/auth/login"]["post"]["security"].([]any); len(sec) != 0 {
		t.Fatalf("login is public: %v", sec)
	}
	if sec, _ := doc.Paths["/health"]["get"]["security"].([]any); len(sec) != 0 {
		t.Fatalf("health is public: %v", sec)
	}
	if doc.Paths["/api/v1/files/{path}"] == nil {
		t.Fatalf("wildcard route missing: %v", keys(doc.Paths))
	}
	if doc.Paths["/openapi.json"] != nil {
		t.Fatal("the spec should not list itself")
	}
}

func keys(m map[string]map[string]map[string]any) []string {
	out := []string{}
	for k := range m {
		out = append(out, k)
	}
	return out
}
