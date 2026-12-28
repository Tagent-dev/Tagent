package providers

import (
	"context"
	"fmt"
	"net/http"
	"strings"
)

type slackProvider struct{ providerBase }

func (*slackProvider) ID() string   { return "slack" }
func (*slackProvider) Name() string { return "Slack" }

func (p *slackProvider) Test(ctx context.Context) (Result, error) {
	credentials, err := p.credentials(ctx, p.ID())
	if err != nil {
		return failed(p.ID(), err)
	}
	if credentials["webhook_url"] != "" {
		return p.sendWebhook(ctx, credentials, Message{Title: "Tagent connection test", Body: "Slack integration is configured."})
	}
	if strings.TrimSpace(credentials["bot_token"]) == "" {
		return failed(p.ID(), fmt.Errorf("slack credential %q or %q is required", "webhook_url", "bot_token"))
	}
	endpoint, err := joinURL(value(credentials, "base_url", "https://slack.com/api"), "auth.test")
	if err != nil {
		return failed(p.ID(), err)
	}
	var response struct {
		OK     bool   `json:"ok"`
		Error  string `json:"error"`
		UserID string `json:"user_id"`
	}
	err = p.request(ctx, http.MethodPost, endpoint, map[string]string{"Authorization": "Bearer " + credentials["bot_token"]}, struct{}{}, &response)
	if err == nil && !response.OK {
		err = fmt.Errorf("slack API rejected request: %s", sanitizeResponse([]byte(response.Error)))
	}
	if err != nil {
		return failed(p.ID(), err)
	}
	return result(p.ID(), response.UserID, 0), nil
}

func (p *slackProvider) Send(ctx context.Context, message Message) (Result, error) {
	credentials, err := p.credentials(ctx, p.ID())
	if err != nil {
		return failed(p.ID(), err)
	}
	if credentials["webhook_url"] != "" {
		return p.sendWebhook(ctx, credentials, message)
	}
	if strings.TrimSpace(credentials["bot_token"]) == "" || strings.TrimSpace(credentials["channel"]) == "" {
		return failed(p.ID(), fmt.Errorf("slack bot_token and channel are required"))
	}
	endpoint, err := joinURL(value(credentials, "base_url", "https://slack.com/api"), "chat.postMessage")
	if err != nil {
		return failed(p.ID(), err)
	}
	payload := map[string]any{"channel": credentials["channel"], "text": message.Title + "\n" + message.Body}
	var response struct {
		OK    bool   `json:"ok"`
		Error string `json:"error"`
		TS    string `json:"ts"`
	}
	err = p.request(ctx, http.MethodPost, endpoint, map[string]string{"Authorization": "Bearer " + credentials["bot_token"]}, payload, &response)
	if err == nil && !response.OK {
		err = fmt.Errorf("slack API rejected request: %s", sanitizeResponse([]byte(response.Error)))
	}
	if err != nil {
		return failed(p.ID(), err)
	}
	return result(p.ID(), response.TS, 1), nil
}

func (p *slackProvider) sendWebhook(ctx context.Context, credentials map[string]string, message Message) (Result, error) {
	payload := map[string]string{"text": message.Title + "\n" + message.Body}
	if err := p.request(ctx, http.MethodPost, credentials["webhook_url"], nil, payload, nil); err != nil {
		return failed(p.ID(), err)
	}
	return result(p.ID(), "", 1), nil
}

type teamsProvider struct{ providerBase }

func (*teamsProvider) ID() string   { return "teams" }
func (*teamsProvider) Name() string { return "Microsoft Teams" }
func (p *teamsProvider) Test(ctx context.Context) (Result, error) {
	return p.send(ctx, Message{Title: "Tagent connection test", Body: "Microsoft Teams integration is configured."})
}
func (p *teamsProvider) Send(ctx context.Context, message Message) (Result, error) {
	return p.send(ctx, message)
}
func (p *teamsProvider) send(ctx context.Context, message Message) (Result, error) {
	credentials, err := p.credentials(ctx, p.ID(), "webhook_url")
	if err != nil {
		return failed(p.ID(), err)
	}
	payload := map[string]any{"@type": "MessageCard", "@context": "https://schema.org/extensions", "summary": message.Title, "themeColor": teamsColor(message.Severity), "title": message.Title, "text": message.Body}
	if err := p.request(ctx, http.MethodPost, credentials["webhook_url"], nil, payload, nil); err != nil {
		return failed(p.ID(), err)
	}
	return result(p.ID(), "", 1), nil
}
func teamsColor(severity string) string {
	switch strings.ToLower(severity) {
	case "critical", "error":
		return "DC2626"
	case "warning":
		return "D97706"
	default:
		return "4F46E5"
	}
}
