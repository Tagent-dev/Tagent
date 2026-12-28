package main

import (
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
)

const maxIntegrationProxyBody = 2 << 20

var integrationProxyClient = &http.Client{Timeout: 20 * time.Second}

// proxyIntegration forwards one request to the notification service with the
// caller's context and a bounded body. Provider errors are safe to return: the
// notification service redacts credentials before producing them.
func proxyIntegration(upstream, path string) gin.HandlerFunc {
	return func(c *gin.Context) {
		var body io.Reader = http.NoBody
		if c.Request.Body != nil {
			data, err := io.ReadAll(io.LimitReader(c.Request.Body, maxIntegrationProxyBody+1))
			if err != nil {
				c.JSON(http.StatusBadRequest, gin.H{"error": "could not read request body"})
				return
			}
			if len(data) > maxIntegrationProxyBody {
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
		if ct := c.GetHeader("Content-Type"); ct != "" {
			req.Header.Set("Content-Type", ct)
		}
		resp, err := integrationProxyClient.Do(req)
		if err != nil {
			c.JSON(http.StatusBadGateway, gin.H{"error": "upstream service is unreachable", "service": upstream})
			return
		}
		defer resp.Body.Close()
		data, err := io.ReadAll(io.LimitReader(resp.Body, maxIntegrationProxyBody+1))
		if err != nil {
			c.JSON(http.StatusBadGateway, gin.H{"error": "invalid response from notification service"})
			return
		}
		if len(data) > maxIntegrationProxyBody {
			c.JSON(http.StatusBadGateway, gin.H{"error": "notification service response is too large"})
			return
		}
		contentType := resp.Header.Get("Content-Type")
		if contentType == "" {
			contentType = "application/json"
		}
		c.Data(resp.StatusCode, contentType, data)
	}
}

func integrationPath(prefix string) func(*gin.Context) string {
	return func(c *gin.Context) string { return prefix + url.PathEscape(c.Param("id")) }
}
