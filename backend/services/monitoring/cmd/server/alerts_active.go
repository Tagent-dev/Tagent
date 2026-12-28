package main

import (
	"fmt"
	"net/http"
	"sort"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
)

// Active alerts (firing and pending) from Prometheus, in the same row shape as
// the other Prometheus pages. Read-only: silences and acknowledgements need an
// Alertmanager and are not part of this endpoint.

type promAlert struct {
	Labels      map[string]string `json:"labels"`
	Annotations map[string]string `json:"annotations"`
	State       string            `json:"state"`
	ActiveAt    time.Time         `json:"activeAt"`
}

var alertStateRank = map[string]int{"firing": 0, "pending": 1}

func alertRows(alerts []promAlert) []promRow {
	rows := make([]promRow, 0, len(alerts))
	for _, a := range alerts {
		status := "Pending"
		if a.State == "firing" {
			status = "Firing"
		}
		name := a.Labels["alertname"]
		if name == "" {
			name = "(unnamed alert)"
		}
		parts := []string{}
		if sev := a.Labels["severity"]; sev != "" {
			parts = append(parts, "severity "+sev)
		}
		if msg := firstNonEmpty(a.Annotations["summary"], a.Annotations["description"], a.Annotations["message"]); msg != "" {
			parts = append(parts, msg)
		}
		if len(parts) == 0 {
			parts = append(parts, fmt.Sprintf("%d label(s)", len(a.Labels)))
		}
		rows = append(rows, promRow{Kind: "Alert", Name: name, Namespace: a.Labels["namespace"], Status: status,
			Detail: strings.Join(parts, " · "), Age: since(a.ActiveAt), CreatedAt: a.ActiveAt.Format(time.RFC3339)})
	}
	sort.SliceStable(rows, func(i, j int) bool {
		ri, rj := alertStateRank[strings.ToLower(rows[i].Status)], alertStateRank[strings.ToLower(rows[j].Status)]
		if ri != rj {
			return ri < rj
		}
		return rows[i].Name < rows[j].Name
	})
	return rows
}

func firstNonEmpty(vals ...string) string {
	for _, v := range vals {
		if strings.TrimSpace(v) != "" {
			return v
		}
	}
	return ""
}

func registerActiveAlerts(router *gin.Engine) {
	router.GET("/prometheus/alerts", func(c *gin.Context) {
		var body struct {
			Data struct {
				Alerts []promAlert `json:"alerts"`
			} `json:"data"`
		}
		if err := promGet("/api/v1/alerts", &body); err != nil {
			c.JSON(http.StatusBadGateway, gin.H{"error": "Prometheus not reachable at " + prometheusURL + ": " + err.Error()})
			return
		}
		rows := alertRows(body.Data.Alerts)
		c.JSON(http.StatusOK, gin.H{"kind": "alerts", "items": rows, "total": len(rows)})
	})
}
