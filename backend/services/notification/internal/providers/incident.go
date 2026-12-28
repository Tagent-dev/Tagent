package providers

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"
)

type pagerDutyProvider struct{ providerBase }

func (*pagerDutyProvider) ID() string   { return "pagerduty" }
func (*pagerDutyProvider) Name() string { return "PagerDuty" }
func (p *pagerDutyProvider) Test(ctx context.Context) (Result, error) {
	key := fmt.Sprintf("tagent-test-%d", time.Now().UnixNano())
	trigger, err := p.event(ctx, Message{Title: "Tagent connection test", Body: "PagerDuty integration is configured.", Severity: "info", DedupKey: key}, "trigger")
	if err != nil {
		return trigger, err
	}
	_, err = p.event(ctx, Message{Title: "Tagent connection test resolved", DedupKey: key}, "resolve")
	if err != nil {
		return failed(p.ID(), fmt.Errorf("pagerduty test cleanup failed: %w", err))
	}
	return trigger, nil
}
func (p *pagerDutyProvider) Send(ctx context.Context, message Message) (Result, error) {
	return p.event(ctx, message, "trigger")
}
func (p *pagerDutyProvider) event(ctx context.Context, message Message, action string) (Result, error) {
	credentials, err := p.credentials(ctx, p.ID(), "routing_key")
	if err != nil {
		return failed(p.ID(), err)
	}
	endpoint, err := joinURL(value(credentials, "base_url", "https://events.pagerduty.com"), "v2/enqueue")
	if err != nil {
		return failed(p.ID(), err)
	}
	key := message.DedupKey
	if key == "" {
		key = fmt.Sprintf("tagent-%d", time.Now().UnixNano())
	}
	payload := map[string]any{"routing_key": credentials["routing_key"], "event_action": action, "dedup_key": key}
	if action == "trigger" {
		payload["payload"] = map[string]any{"summary": message.Title, "source": value(message.Metadata, "source", "tagent"), "severity": pagerDutySeverity(message.Severity), "custom_details": map[string]string{"body": message.Body}}
	}
	var response struct {
		DedupKey string `json:"dedup_key"`
		Status   string `json:"status"`
	}
	if err := p.request(ctx, http.MethodPost, endpoint, nil, payload, &response); err != nil {
		return failed(p.ID(), err)
	}
	return result(p.ID(), value(map[string]string{"id": response.DedupKey}, "id", key), 1), nil
}
func pagerDutySeverity(input string) string {
	switch strings.ToLower(input) {
	case "critical", "error":
		return "critical"
	case "warning":
		return "warning"
	case "info":
		return "info"
	default:
		return "error"
	}
}

type opsgenieProvider struct{ providerBase }

func (*opsgenieProvider) ID() string   { return "opsgenie" }
func (*opsgenieProvider) Name() string { return "Opsgenie" }
func (p *opsgenieProvider) Test(ctx context.Context) (Result, error) {
	alias := fmt.Sprintf("tagent-test-%d", time.Now().UnixNano())
	created, err := p.create(ctx, Message{Title: "Tagent connection test", Body: "Opsgenie integration is configured.", DedupKey: alias})
	if err != nil {
		return created, err
	}
	credentials, err := p.credentials(ctx, p.ID(), "api_key")
	if err != nil {
		return failed(p.ID(), err)
	}
	closePath := "v2/alerts/" + url.PathEscape(alias) + "/close"
	endpoint, err := joinURL(value(credentials, "base_url", "https://api.opsgenie.com"), closePath)
	if err != nil {
		return failed(p.ID(), err)
	}
	endpoint += "?identifierType=alias"
	if err := p.request(ctx, http.MethodPost, endpoint, map[string]string{"Authorization": "GenieKey " + credentials["api_key"]}, map[string]string{"note": "Tagent connection test cleanup"}, nil); err != nil {
		return failed(p.ID(), fmt.Errorf("opsgenie test cleanup failed: %w", err))
	}
	return created, nil
}
func (p *opsgenieProvider) Send(ctx context.Context, message Message) (Result, error) {
	return p.create(ctx, message)
}
func (p *opsgenieProvider) create(ctx context.Context, message Message) (Result, error) {
	credentials, err := p.credentials(ctx, p.ID(), "api_key")
	if err != nil {
		return failed(p.ID(), err)
	}
	endpoint, err := joinURL(value(credentials, "base_url", "https://api.opsgenie.com"), "v2/alerts")
	if err != nil {
		return failed(p.ID(), err)
	}
	payload := map[string]any{"message": message.Title, "description": message.Body, "priority": opsgeniePriority(message.Severity)}
	if message.DedupKey != "" {
		payload["alias"] = message.DedupKey
	}
	if credentials["team_id"] != "" {
		payload["responders"] = []map[string]string{{"id": credentials["team_id"], "type": "team"}}
	}
	var response struct {
		RequestID string `json:"requestId"`
	}
	if err := p.request(ctx, http.MethodPost, endpoint, map[string]string{"Authorization": "GenieKey " + credentials["api_key"]}, payload, &response); err != nil {
		return failed(p.ID(), err)
	}
	return result(p.ID(), response.RequestID, 1), nil
}
func opsgeniePriority(input string) string {
	switch strings.ToLower(input) {
	case "critical":
		return "P1"
	case "error":
		return "P2"
	case "warning":
		return "P3"
	default:
		return "P4"
	}
}
