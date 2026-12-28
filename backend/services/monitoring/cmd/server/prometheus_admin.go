package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"sort"
	"time"

	"github.com/gin-gonic/gin"
)

// Prometheus scrape targets and alerting/recording rules, reshaped into the
// same row format the UI uses for Kubernetes resources. Read-only.

var promHTTP = &http.Client{Timeout: 8 * time.Second}

type promRow struct {
	Kind      string `json:"kind"`
	Name      string `json:"name"`
	Namespace string `json:"namespace"`
	Status    string `json:"status"`
	Detail    string `json:"detail"`
	Age       string `json:"age"`
	CreatedAt string `json:"created_at"`
}

func promGet(path string, out interface{}) error {
	resp, err := promHTTP.Get(prometheusURL + path)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("prometheus returned %d", resp.StatusCode)
	}
	return json.NewDecoder(resp.Body).Decode(out)
}

func since(t time.Time) string {
	if t.IsZero() {
		return ""
	}
	d := time.Since(t)
	switch {
	case d < time.Minute:
		return fmt.Sprintf("%ds", int(d.Seconds()))
	case d < time.Hour:
		return fmt.Sprintf("%dm", int(d.Minutes()))
	default:
		return fmt.Sprintf("%dh", int(d.Hours()))
	}
}

func registerPrometheusAdmin(router *gin.Engine) {
	router.GET("/prometheus/targets", func(c *gin.Context) {
		var body struct {
			Data struct {
				ActiveTargets []struct {
					Labels     map[string]string `json:"labels"`
					ScrapePool string            `json:"scrapePool"`
					ScrapeURL  string            `json:"scrapeUrl"`
					Health     string            `json:"health"`
					LastError  string            `json:"lastError"`
					LastScrape time.Time         `json:"lastScrape"`
					Duration   float64           `json:"lastScrapeDuration"`
				} `json:"activeTargets"`
			} `json:"data"`
		}
		if err := promGet("/api/v1/targets", &body); err != nil {
			c.JSON(http.StatusBadGateway, gin.H{"error": "Prometheus not reachable at " + prometheusURL + ": " + err.Error()})
			return
		}
		rows := make([]promRow, 0, len(body.Data.ActiveTargets))
		for _, t := range body.Data.ActiveTargets {
			status := map[string]string{"up": "Up", "down": "Down"}[t.Health]
			if status == "" {
				status = "Unknown"
			}
			detail := t.ScrapeURL
			if t.LastError != "" {
				detail += " · " + t.LastError
			} else if t.Duration > 0 {
				detail += fmt.Sprintf(" · %.0f ms", t.Duration*1000)
			}
			rows = append(rows, promRow{Kind: "Target", Name: t.ScrapePool, Namespace: t.Labels["namespace"], Status: status,
				Detail: detail, Age: since(t.LastScrape), CreatedAt: t.LastScrape.Format(time.RFC3339)})
		}
		sort.Slice(rows, func(i, j int) bool { return rows[i].Name < rows[j].Name })
		c.JSON(http.StatusOK, gin.H{"kind": "targets", "items": rows, "total": len(rows)})
	})

	router.GET("/prometheus/rules", func(c *gin.Context) {
		var body struct {
			Data struct {
				Groups []struct {
					Name  string `json:"name"`
					Rules []struct {
						Name   string            `json:"name"`
						Type   string            `json:"type"`
						State  string            `json:"state"`
						Query  string            `json:"query"`
						Health string            `json:"health"`
						Labels map[string]string `json:"labels"`
						Alerts []interface{}     `json:"alerts"`
					} `json:"rules"`
				} `json:"groups"`
			} `json:"data"`
		}
		if err := promGet("/api/v1/rules", &body); err != nil {
			c.JSON(http.StatusBadGateway, gin.H{"error": "Prometheus not reachable at " + prometheusURL + ": " + err.Error()})
			return
		}
		rows := []promRow{}
		for _, g := range body.Data.Groups {
			for _, r := range g.Rules {
				status := "Recording"
				if r.Type == "alerting" {
					switch r.State {
					case "firing":
						status = "Firing"
					case "pending":
						status = "Pending"
					default:
						status = "Inactive"
					}
				}
				if r.Health == "err" {
					status = "Error"
				}
				detail := r.Query
				if sev := r.Labels["severity"]; sev != "" {
					detail = "severity " + sev + " · " + detail
				}
				rows = append(rows, promRow{Kind: "Rule", Name: r.Name, Namespace: g.Name, Status: status, Detail: detail})
			}
		}
		c.JSON(http.StatusOK, gin.H{"kind": "rules", "items": rows, "total": len(rows)})
	})
}
