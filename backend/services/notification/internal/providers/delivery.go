package providers

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
)

type twilioProvider struct{ providerBase }

func (*twilioProvider) ID() string   { return "twilio" }
func (*twilioProvider) Name() string { return "Twilio" }
func (p *twilioProvider) Test(ctx context.Context) (Result, error) {
	credentials, err := p.credentials(ctx, p.ID(), "account_sid", "auth_token")
	if err != nil {
		return failed(p.ID(), err)
	}
	endpoint, err := joinURL(value(credentials, "base_url", "https://api.twilio.com"), "2010-04-01/Accounts/"+url.PathEscape(credentials["account_sid"])+".json")
	if err != nil {
		return failed(p.ID(), err)
	}
	var response struct {
		SID string `json:"sid"`
	}
	if err := p.formRequest(ctx, http.MethodGet, endpoint, credentials, nil, &response); err != nil {
		return failed(p.ID(), err)
	}
	return result(p.ID(), response.SID, 0), nil
}
func (p *twilioProvider) Send(ctx context.Context, message Message) (Result, error) {
	credentials, err := p.credentials(ctx, p.ID(), "account_sid", "auth_token", "from")
	if err != nil {
		return failed(p.ID(), err)
	}
	recipients := message.To
	if len(recipients) == 0 {
		recipients = splitRecipients(credentials["to"])
	}
	if len(recipients) == 0 {
		return failed(p.ID(), fmt.Errorf("twilio recipient is required"))
	}
	endpoint, err := joinURL(value(credentials, "base_url", "https://api.twilio.com"), "2010-04-01/Accounts/"+url.PathEscape(credentials["account_sid"])+"/Messages.json")
	if err != nil {
		return failed(p.ID(), err)
	}
	body := strings.TrimSpace(message.Title + "\n" + message.Body)
	lastSID := ""
	for _, recipient := range recipients {
		form := url.Values{"From": {credentials["from"]}, "To": {recipient}, "Body": {body}}
		var response struct {
			SID string `json:"sid"`
		}
		if err := p.formRequest(ctx, http.MethodPost, endpoint, credentials, form, &response); err != nil {
			return failed(p.ID(), err)
		}
		lastSID = response.SID
	}
	return result(p.ID(), lastSID, len(recipients)), nil
}
func (p *twilioProvider) formRequest(ctx context.Context, method, endpoint string, credentials map[string]string, form url.Values, out any) error {
	if _, err := secureURL(endpoint); err != nil {
		return err
	}
	requestCtx, cancel := context.WithTimeout(ctx, requestTimeout)
	defer cancel()
	var reader io.Reader
	if form != nil {
		reader = strings.NewReader(form.Encode())
	}
	req, err := http.NewRequestWithContext(requestCtx, method, endpoint, reader)
	if err != nil {
		return fmt.Errorf("create request: %w", err)
	}
	req.SetBasicAuth(credentials["account_sid"], credentials["auth_token"])
	req.Header.Set("Accept", "application/json")
	req.Header.Set("User-Agent", "Tagent-Notification/1.0")
	if form != nil {
		req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	}
	response, err := p.client.Do(req)
	if err != nil {
		return fmt.Errorf("twilio request failed")
	}
	defer response.Body.Close()
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		data, _ := io.ReadAll(io.LimitReader(response.Body, maxErrorBody+1))
		return fmt.Errorf("integration returned HTTP %d: %s", response.StatusCode, sanitizeResponse(data, credentials["account_sid"], credentials["auth_token"]))
	}
	if out != nil {
		if err := json.NewDecoder(io.LimitReader(response.Body, maxSuccessBody)).Decode(out); err != nil {
			return fmt.Errorf("decode integration response: %w", err)
		}
	}
	return nil
}

type webhooksProvider struct{ providerBase }

func (*webhooksProvider) ID() string   { return "webhooks" }
func (*webhooksProvider) Name() string { return "Webhooks" }
func (p *webhooksProvider) Test(ctx context.Context) (Result, error) {
	return p.send(ctx, Message{Title: "Tagent connection test", Body: "Webhook integration is configured."}, "test")
}
func (p *webhooksProvider) Send(ctx context.Context, message Message) (Result, error) {
	return p.send(ctx, message, "notification")
}
func (p *webhooksProvider) send(ctx context.Context, message Message, event string) (Result, error) {
	credentials, err := p.credentials(ctx, p.ID(), "endpoints", "secret")
	if err != nil {
		return failed(p.ID(), err)
	}
	endpoints := splitRecipients(credentials["endpoints"])
	if len(endpoints) == 0 {
		return failed(p.ID(), fmt.Errorf("webhook endpoint is required"))
	}
	payload, err := json.Marshal(map[string]any{"event": event, "message": message})
	if err != nil {
		return failed(p.ID(), fmt.Errorf("encode webhook payload: %w", err))
	}
	signature := hmacSignature(credentials["secret"], payload)
	for _, endpoint := range endpoints {
		if _, err := secureURL(endpoint); err != nil {
			return failed(p.ID(), err)
		}
		requestCtx, cancel := context.WithTimeout(ctx, requestTimeout)
		req, err := http.NewRequestWithContext(requestCtx, http.MethodPost, endpoint, bytes.NewReader(payload))
		if err != nil {
			cancel()
			return failed(p.ID(), fmt.Errorf("create webhook request: %w", err))
		}
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-Tagent-Signature", "sha256="+signature)
		req.Header.Set("X-Tagent-Event", event)
		req.Header.Set("User-Agent", "Tagent-Notification/1.0")
		response, err := p.client.Do(req)
		if err != nil {
			cancel()
			return failed(p.ID(), fmt.Errorf("webhook request failed"))
		}
		if response.StatusCode < 200 || response.StatusCode >= 300 {
			data, _ := io.ReadAll(io.LimitReader(response.Body, maxErrorBody+1))
			response.Body.Close()
			cancel()
			return failed(p.ID(), fmt.Errorf("integration returned HTTP %d: %s", response.StatusCode, sanitizeResponse(data, credentials["secret"])))
		}
		response.Body.Close()
		cancel()
	}
	return result(p.ID(), "", len(endpoints)), nil
}
