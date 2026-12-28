package providers

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"
)

const (
	requestTimeout = 10 * time.Second
	maxErrorBody   = 2048
	maxSuccessBody = 1 << 20
)

type providerBase struct {
	client *http.Client
	source CredentialSource
}

func (b providerBase) credentials(ctx context.Context, id string, required ...string) (map[string]string, error) {
	values, err := b.source.Credentials(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("%s credentials are unavailable", id)
	}
	for _, key := range required {
		if strings.TrimSpace(values[key]) == "" {
			return nil, fmt.Errorf("%s credential %q is required", id, key)
		}
	}
	return values, nil
}

func secureURL(raw string) (*url.URL, error) {
	parsed, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || parsed.Host == "" {
		return nil, fmt.Errorf("invalid integration URL")
	}
	if parsed.User != nil {
		return nil, fmt.Errorf("integration URL must not contain user information")
	}
	if parsed.Scheme != "https" && !(parsed.Scheme == "http" && os.Getenv("ALLOW_INSECURE_INTEGRATION_URLS") == "true") {
		return nil, fmt.Errorf("integration URL must use HTTPS")
	}
	return parsed, nil
}

func joinURL(baseURL, path string) (string, error) {
	parsed, err := secureURL(baseURL)
	if err != nil {
		return "", err
	}
	escapedPath := strings.TrimRight(parsed.EscapedPath(), "/") + "/" + strings.TrimLeft(path, "/")
	decodedPath, err := url.PathUnescape(escapedPath)
	if err != nil {
		return "", fmt.Errorf("invalid integration URL path")
	}
	parsed.Path = decodedPath
	parsed.RawPath = escapedPath
	parsed.RawQuery = ""
	parsed.Fragment = ""
	return parsed.String(), nil
}

func (b providerBase) request(ctx context.Context, method, endpoint string, headers map[string]string, payload any, out any) error {
	if _, err := secureURL(endpoint); err != nil {
		return err
	}
	var body io.Reader
	if payload != nil {
		encoded, err := json.Marshal(payload)
		if err != nil {
			return fmt.Errorf("encode request: %w", err)
		}
		body = bytes.NewReader(encoded)
	}
	requestCtx, cancel := context.WithTimeout(ctx, requestTimeout)
	defer cancel()
	req, err := http.NewRequestWithContext(requestCtx, method, endpoint, body)
	if err != nil {
		return fmt.Errorf("create request: %w", err)
	}
	if payload != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("User-Agent", "Tagent-Notification/1.0")
	for key, value := range headers {
		req.Header.Set(key, value)
	}
	response, err := b.client.Do(req)
	if err != nil {
		var netErr net.Error
		if errors.As(err, &netErr) && netErr.Timeout() {
			return fmt.Errorf("integration request timed out")
		}
		return fmt.Errorf("integration request failed")
	}
	defer response.Body.Close()
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		data, _ := io.ReadAll(io.LimitReader(response.Body, maxErrorBody+1))
		secrets := responseSecrets(endpoint, headers, payload)
		return fmt.Errorf("integration returned HTTP %d: %s", response.StatusCode, sanitizeResponse(data, secrets...))
	}
	if out != nil {
		decoder := json.NewDecoder(io.LimitReader(response.Body, maxSuccessBody))
		if err := decoder.Decode(out); err != nil && !errors.Is(err, io.EOF) {
			return fmt.Errorf("decode integration response: %w", err)
		}
	}
	return nil
}

func sanitizeResponse(data []byte, secrets ...string) string {
	text := strings.Map(func(r rune) rune {
		if r == '\n' || r == '\r' || r == '\t' {
			return ' '
		}
		if r < 32 || r == 127 {
			return -1
		}
		return r
	}, string(data))
	text = strings.Join(strings.Fields(text), " ")
	for _, secret := range secrets {
		if secret != "" {
			text = strings.ReplaceAll(text, secret, "[REDACTED]")
		}
	}
	if len(text) > maxErrorBody {
		text = text[:maxErrorBody] + "..."
	}
	if text == "" {
		return "empty response"
	}
	return text
}

func hmacSignature(secret string, payload []byte) string {
	mac := hmac.New(sha256.New, []byte(secret))
	_, _ = mac.Write(payload)
	return hex.EncodeToString(mac.Sum(nil))
}

func value(values map[string]string, key, fallback string) string {
	if strings.TrimSpace(values[key]) != "" {
		return strings.TrimSpace(values[key])
	}
	return fallback
}

func result(id string, externalID string, delivered int) Result {
	return Result{ProviderID: id, Status: StatusSucceeded, ExternalID: externalID, Delivered: delivered}
}

func failed(id string, err error) (Result, error) {
	return Result{ProviderID: id, Status: StatusFailed}, err
}

func responseSecrets(endpoint string, headers map[string]string, payload any) []string {
	secrets := make([]string, 0, len(headers)*2+4)
	for _, headerValue := range headers {
		secrets = append(secrets, headerValue)
		if fields := strings.Fields(headerValue); len(fields) > 1 {
			secrets = append(secrets, fields[len(fields)-1])
		}
		if strings.HasPrefix(headerValue, "Basic ") {
			decoded, err := base64.StdEncoding.DecodeString(strings.TrimPrefix(headerValue, "Basic "))
			if err == nil {
				parts := strings.SplitN(string(decoded), ":", 2)
				secrets = append(secrets, parts...)
			}
		}
	}
	if parsed, err := url.Parse(endpoint); err == nil {
		for _, part := range strings.Split(strings.Trim(parsed.Path, "/"), "/") {
			if len(part) >= 8 {
				secrets = append(secrets, part)
			}
		}
	}
	collectSensitivePayloadValues(payload, "", &secrets)
	return secrets
}

func collectSensitivePayloadValues(payload any, key string, secrets *[]string) {
	sensitive := strings.Contains(strings.ToLower(key), "key") || strings.Contains(strings.ToLower(key), "token") || strings.Contains(strings.ToLower(key), "secret")
	switch typed := payload.(type) {
	case map[string]any:
		for childKey, child := range typed {
			collectSensitivePayloadValues(child, childKey, secrets)
		}
	case map[string]string:
		for childKey, child := range typed {
			collectSensitivePayloadValues(child, childKey, secrets)
		}
	case string:
		if sensitive && typed != "" {
			*secrets = append(*secrets, typed)
		}
	}
}
