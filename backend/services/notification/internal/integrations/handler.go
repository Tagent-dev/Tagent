package integrations

import (
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/tagent-ai/tagent/backend/services/notification/internal/providers"
)

func RegisterRoutes(router *gin.Engine, service *Service) {
	g := router.Group("/integrations")
	g.GET("", func(c *gin.Context) {
		items := service.List(c.Request.Context())
		connected := 0
		for _, item := range items {
			if item.Configured {
				connected++
			}
		}
		c.JSON(http.StatusOK, gin.H{"integrations": items, "total": len(items), "connected": connected})
	})
	// Register health before /:id so "health" is not treated as an ID.
	g.GET("/health", func(c *gin.Context) {
		items := service.List(c.Request.Context())
		healthy, configured := 0, 0
		for _, item := range items {
			if item.Configured {
				configured++
			}
			if item.Health == "healthy" {
				healthy++
			}
		}
		c.JSON(http.StatusOK, gin.H{"total_integrations": len(items), "configured": configured, "healthy": healthy, "unhealthy": configured - healthy})
	})
	g.GET("/:id", func(c *gin.Context) {
		item := service.state(c.Request.Context(), c.Param("id"))
		if item == nil {
			c.JSON(http.StatusNotFound, gin.H{"error": "integration not found"})
			return
		}
		c.JSON(http.StatusOK, item)
	})
	g.POST("/:id/test", func(c *gin.Context) {
		item := service.state(c.Request.Context(), c.Param("id"))
		if item == nil {
			c.JSON(http.StatusNotFound, gin.H{"error": "integration not found"})
			return
		}
		if !item.Configured {
			c.JSON(http.StatusBadRequest, gin.H{"error": "integration is not configured"})
			return
		}
		result, err := service.Test(c.Request.Context(), item.ID)
		if err != nil {
			c.JSON(http.StatusBadGateway, gin.H{"id": item.ID, "status": "failed", "health": "unhealthy", "error": err.Error()})
			return
		}
		c.JSON(http.StatusOK, gin.H{"id": item.ID, "status": result.Status, "health": "healthy", "message": item.Name + " connection test passed", "external_id": result.ExternalID})
	})
	g.POST("/:id/send", func(c *gin.Context) {
		var message providers.Message
		if err := c.ShouldBindJSON(&message); err != nil || message.Title == "" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "title is required"})
			return
		}
		result, err := service.Send(c.Request.Context(), c.Param("id"), message)
		if err != nil {
			c.JSON(http.StatusBadGateway, gin.H{"status": "failed", "error": err.Error()})
			return
		}
		c.JSON(http.StatusOK, result)
	})
}
