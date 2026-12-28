package main

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestIntegrationProxyPreservesMethodQueryBodyAndStatus(t *testing.T) {
	gin.SetMode(gin.TestMode)
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.URL.Path != "/integrations/github/test" || r.URL.RawQuery != "dry=true" {
			t.Errorf("request: %s %s?%s", r.Method, r.URL.Path, r.URL.RawQuery)
		}
		body, _ := io.ReadAll(r.Body)
		if string(body) != `{"a":"b"}` {
			t.Errorf("body %q", body)
		}
		if r.Header.Get("Content-Type") != "application/json" {
			t.Errorf("content-type %q", r.Header.Get("Content-Type"))
		}
		w.Header().Set("Content-Type", "application/problem+json")
		w.WriteHeader(http.StatusTeapot)
		io.WriteString(w, `{"error":"test"}`)
	}))
	defer upstream.Close()
	r := gin.New()
	r.POST("/x", proxyIntegration(upstream.URL, "/integrations/github/test"))
	w := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/x?dry=true", strings.NewReader(`{"a":"b"}`))
	req.Header.Set("Content-Type", "application/json")
	r.ServeHTTP(w, req)
	if w.Code != http.StatusTeapot || w.Header().Get("Content-Type") != "application/problem+json" || w.Body.String() != `{"error":"test"}` {
		t.Fatalf("response: %d %s %s", w.Code, w.Header(), w.Body.String())
	}
}

func TestIntegrationProxyRejectsLargeRequest(t *testing.T) {
	gin.SetMode(gin.TestMode)
	called := false
	upstream := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { called = true }))
	defer upstream.Close()
	r := gin.New()
	r.POST("/x", proxyIntegration(upstream.URL, "/x"))
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/x", strings.NewReader(strings.Repeat("x", maxIntegrationProxyBody+1))))
	if w.Code != http.StatusRequestEntityTooLarge || called {
		t.Fatalf("code=%d called=%v", w.Code, called)
	}
}
