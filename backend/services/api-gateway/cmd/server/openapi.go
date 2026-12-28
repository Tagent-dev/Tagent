package main

import (
	"net/http"
	"regexp"
	"sort"
	"strings"

	"github.com/gin-gonic/gin"
)

// OpenAPI document generated from the routes the gateway actually registers, so
// it cannot drift from the code. It lists paths, methods, path parameters and
// whether sign-in is needed. Request and response bodies are not described.
//
// Served at GET /openapi.json (outside /api/v1, so it needs no sign-in) and
// GET /docs (a small page that renders it with the public Swagger UI).

var ginParam = regexp.MustCompile(`:([A-Za-z0-9_]+)`)
var ginWildcard = regexp.MustCompile(`\*([A-Za-z0-9_]+)`)

func publicAPIPath(p string) bool {
	switch p {
	case "/api/v1/auth/status", "/api/v1/auth/setup", "/api/v1/auth/login", "/api/v1/auth/activate", "/api/v1/auth/signup":
		return true
	}
	return strings.HasPrefix(p, "/api/v1/auth/verify/")
}

func buildOpenAPI(routes gin.RoutesInfo, version string) map[string]any {
	paths := map[string]map[string]any{}
	for _, r := range routes {
		if r.Path == "/openapi.json" || r.Path == "/docs" {
			continue
		}
		path := ginWildcard.ReplaceAllString(ginParam.ReplaceAllString(r.Path, "{$1}"), "{$1}")
		op := map[string]any{
			"summary":   strings.ToUpper(r.Method) + " " + path,
			"responses": map[string]any{"200": map[string]any{"description": "OK"}},
		}
		var params []map[string]any
		for _, m := range regexp.MustCompile(`\{([A-Za-z0-9_]+)\}`).FindAllStringSubmatch(path, -1) {
			params = append(params, map[string]any{"name": m[1], "in": "path", "required": true, "schema": map[string]any{"type": "string"}})
		}
		if len(params) > 0 {
			op["parameters"] = params
		}
		if strings.HasPrefix(r.Path, "/api/v1/") && !publicAPIPath(r.Path) {
			op["security"] = []map[string][]string{{"bearerAuth": {}}}
		} else {
			op["security"] = []map[string][]string{}
		}
		if paths[path] == nil {
			paths[path] = map[string]any{}
		}
		paths[path][strings.ToLower(r.Method)] = op
	}

	keys := make([]string, 0, len(paths))
	for k := range paths {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	ordered := make(map[string]any, len(paths))
	for _, k := range keys {
		ordered[k] = paths[k]
	}

	return map[string]any{
		"openapi": "3.0.3",
		"info": map[string]any{
			"title":       "Tagent API Gateway",
			"version":     version,
			"description": "Routes served by the gateway. Send a session token as `Authorization: Bearer <token>`.",
		},
		"paths": ordered,
		"components": map[string]any{"securitySchemes": map[string]any{
			"bearerAuth": map[string]any{"type": "http", "scheme": "bearer"},
		}},
	}
}

const docsPage = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Tagent API</title>
<link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css"></head>
<body><div id="ui"></div>
<script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
<script>window.ui = SwaggerUIBundle({ url: "/openapi.json", dom_id: "#ui" });</script>
</body></html>`

func registerOpenAPI(router *gin.Engine, version string) {
	router.GET("/openapi.json", func(c *gin.Context) {
		c.JSON(http.StatusOK, buildOpenAPI(router.Routes(), version))
	})
	router.GET("/docs", func(c *gin.Context) {
		c.Data(http.StatusOK, "text/html; charset=utf-8", []byte(docsPage))
	})
}
