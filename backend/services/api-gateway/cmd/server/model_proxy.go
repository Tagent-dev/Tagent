package main

import (
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
)

const maxModelProxyBody = 2 << 20

var modelProxyClient = &http.Client{Timeout: 2 * time.Hour}

// proxyModel forwards model-management requests with caller cancellation and
// bounded request/response bodies. Pull starts may take longer than normal API writes.
func proxyModel(upstream, path string) gin.HandlerFunc {
	return func(c *gin.Context) {
		var body io.Reader = http.NoBody
		if c.Request.Body != nil {
			data, err := io.ReadAll(io.LimitReader(c.Request.Body, maxModelProxyBody+1))
			if err != nil {
				c.JSON(http.StatusBadRequest, gin.H{"error": "could not read request body"})
				return
			}
			if len(data) > maxModelProxyBody {
				c.JSON(http.StatusRequestEntityTooLarge, gin.H{"error": "request body is too large"})
				return
			}
			body = strings.NewReader(string(data))
		}
		target := strings.TrimRight(upstream, "/") + path
		if c.Request.URL.RawQuery != "" {
			target += "?" + c.Request.URL.RawQuery
		}
		req, err := http.NewRequestWithContext(c.Request.Context(), c.Request.Method, target, body)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "could not create upstream request"})
			return
		}
		req.Header.Set("Content-Type", "application/json")
		resp, err := modelProxyClient.Do(req)
		if err != nil {
			c.JSON(http.StatusBadGateway, gin.H{"error": "AI engine is unreachable"})
			return
		}
		defer resp.Body.Close()
		data, err := io.ReadAll(io.LimitReader(resp.Body, maxModelProxyBody+1))
		if err != nil || len(data) > maxModelProxyBody {
			c.JSON(http.StatusBadGateway, gin.H{"error": "invalid response from AI engine"})
			return
		}
		c.Data(resp.StatusCode, "application/json", data)
	}
}
