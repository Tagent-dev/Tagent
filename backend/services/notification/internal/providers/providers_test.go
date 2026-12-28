package providers

import (
	"bufio"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
)

func registryFor(t *testing.T, serverURL string, overrides StaticCredentialSource) *Registry {
	t.Helper()
	base := StaticCredentialSource{
		"slack":     {"bot_token": "slack-secret", "channel": "C123", "base_url": serverURL},
		"teams":     {"webhook_url": serverURL + "/teams"},
		"pagerduty": {"routing_key": "pd-secret", "base_url": serverURL},
		"opsgenie":  {"api_key": "ops-secret", "base_url": serverURL},
		"twilio":    {"account_sid": "AC123", "auth_token": "tw-secret", "from": "+100", "to": "+200,+300", "base_url": serverURL},
		"webhooks":  {"endpoints": serverURL + "/hook1," + serverURL + "/hook2", "secret": "hook-secret"},
		"jira":      {"base_url": serverURL, "email": "user@example.com", "api_token": "jira-secret", "project_key": "OPS"},
		"github":    {"base_url": serverURL, "token": "gh-secret", "owner": "tagent", "repo": "app"},
		"gitlab":    {"base_url": serverURL, "token": "gl-secret", "project_id": "group/app"},
		"email":     {"host": "localhost", "username": "smtp-user", "password": "smtp-secret"},
	}
	for id, values := range overrides {
		base[id] = values
	}
	registry, err := NewRegistry(serverClient(), base)
	if err != nil {
		t.Fatal(err)
	}
	return registry
}

func serverClient() *http.Client { return &http.Client{} }
func allowHTTP(t *testing.T)     { t.Helper(); t.Setenv("ALLOW_INSECURE_INTEGRATION_URLS", "true") }

func TestRegistryHasExactProviders(t *testing.T) {
	registry, err := NewRegistry(&http.Client{}, StaticCredentialSource{})
	if err != nil {
		t.Fatal(err)
	}
	want := []string{"email", "github", "gitlab", "jira", "opsgenie", "pagerduty", "slack", "teams", "twilio", "webhooks"}
	if !reflect.DeepEqual(registry.IDs(), want) {
		t.Fatalf("IDs = %v, want %v", registry.IDs(), want)
	}
}

func TestSlackBotTestAndSend(t *testing.T) {
	allowHTTP(t)
	var paths []string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		paths = append(paths, r.URL.Path)
		if r.Header.Get("Authorization") != "Bearer slack-secret" {
			t.Errorf("authorization header missing")
		}
		if r.URL.Path == "/chat.postMessage" {
			var body map[string]any
			json.NewDecoder(r.Body).Decode(&body)
			if body["channel"] != "C123" || !strings.Contains(body["text"].(string), "Body") {
				t.Errorf("unexpected body: %v", body)
			}
			io.WriteString(w, `{"ok":true,"ts":"1.2"}`)
			return
		}
		io.WriteString(w, `{"ok":true,"user_id":"U1"}`)
	}))
	defer server.Close()
	registry := registryFor(t, server.URL, nil)
	if _, err := registry.Test(context.Background(), "slack"); err != nil {
		t.Fatal(err)
	}
	got, err := registry.Send(context.Background(), "slack", Message{Title: "Title", Body: "Body"})
	if err != nil || got.ExternalID != "1.2" {
		t.Fatalf("result=%+v err=%v", got, err)
	}
	if !reflect.DeepEqual(paths, []string{"/auth.test", "/chat.postMessage"}) {
		t.Fatalf("paths=%v", paths)
	}
}

func TestSlackWebhookAndTeamsCards(t *testing.T) {
	allowHTTP(t)
	seen := map[string]map[string]any{}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body map[string]any
		json.NewDecoder(r.Body).Decode(&body)
		seen[r.URL.Path] = body
		w.WriteHeader(http.StatusOK)
	}))
	defer server.Close()
	registry := registryFor(t, server.URL, StaticCredentialSource{"slack": {"webhook_url": server.URL + "/slack"}})
	if _, err := registry.Send(context.Background(), "slack", Message{Title: "A", Body: "B"}); err != nil {
		t.Fatal(err)
	}
	if _, err := registry.Test(context.Background(), "teams"); err != nil {
		t.Fatal(err)
	}
	if seen["/slack"]["text"] != "A\nB" || seen["/teams"]["@type"] != "MessageCard" {
		t.Fatalf("payloads=%v", seen)
	}
}

func TestPagerDutyTestAndSend(t *testing.T) {
	allowHTTP(t)
	var actions []string
	var routingKeys []string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body map[string]any
		json.NewDecoder(r.Body).Decode(&body)
		actions = append(actions, body["event_action"].(string))
		routingKeys = append(routingKeys, body["routing_key"].(string))
		io.WriteString(w, `{"status":"success","dedup_key":"D1"}`)
	}))
	defer server.Close()
	registry := registryFor(t, server.URL, nil)
	if _, err := registry.Test(context.Background(), "pagerduty"); err != nil {
		t.Fatal(err)
	}
	if _, err := registry.Send(context.Background(), "pagerduty", Message{Title: "Down", Body: "Details", DedupKey: "fixed"}); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(actions, []string{"trigger", "resolve", "trigger"}) || strings.Join(routingKeys, "") != "pd-secretpd-secretpd-secret" {
		t.Fatalf("actions=%v keys=%v", actions, routingKeys)
	}
}

func TestOpsgenieTestAndSend(t *testing.T) {
	allowHTTP(t)
	var paths []string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		paths = append(paths, r.URL.RequestURI())
		if r.Header.Get("Authorization") != "GenieKey ops-secret" {
			t.Error("missing GenieKey")
		}
		io.WriteString(w, `{"requestId":"R1"}`)
	}))
	defer server.Close()
	registry := registryFor(t, server.URL, nil)
	if _, err := registry.Test(context.Background(), "opsgenie"); err != nil {
		t.Fatal(err)
	}
	if _, err := registry.Send(context.Background(), "opsgenie", Message{Title: "Alert", Body: "Body"}); err != nil {
		t.Fatal(err)
	}
	if len(paths) != 3 || paths[0] != "/v2/alerts" || !strings.Contains(paths[1], "/close?identifierType=alias") {
		t.Fatalf("paths=%v", paths)
	}
}

func TestTwilioTestAndSMS(t *testing.T) {
	allowHTTP(t)
	var recipients []string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		username, password, ok := r.BasicAuth()
		if !ok || username != "AC123" || password != "tw-secret" {
			t.Error("invalid basic auth")
		}
		if r.Method == http.MethodPost {
			r.ParseForm()
			recipients = append(recipients, r.Form.Get("To"))
			if r.Form.Get("From") != "+100" || !strings.Contains(r.Form.Get("Body"), "Incident") {
				t.Errorf("form=%v", r.Form)
			}
		}
		io.WriteString(w, `{"sid":"AC123"}`)
	}))
	defer server.Close()
	registry := registryFor(t, server.URL, nil)
	if _, err := registry.Test(context.Background(), "twilio"); err != nil {
		t.Fatal(err)
	}
	got, err := registry.Send(context.Background(), "twilio", Message{Title: "Incident", Body: "details"})
	if err != nil || got.Delivered != 2 {
		t.Fatalf("result=%+v err=%v", got, err)
	}
	if !reflect.DeepEqual(recipients, []string{"+200", "+300"}) {
		t.Fatalf("recipients=%v", recipients)
	}
}

func TestWebhookSignatureAndEndpoints(t *testing.T) {
	allowHTTP(t)
	calls := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		body, _ := io.ReadAll(r.Body)
		sum := hmac.New(sha256.New, []byte("hook-secret"))
		sum.Write(body)
		want := "sha256=" + hex.EncodeToString(sum.Sum(nil))
		if r.Header.Get("X-Tagent-Signature") != want {
			t.Errorf("signature=%q want=%q", r.Header.Get("X-Tagent-Signature"), want)
		}
		if r.Header.Get("X-Tagent-Event") != "notification" || r.Header.Get("Content-Type") != "application/json" {
			t.Errorf("headers=%v", r.Header)
		}
	}))
	defer server.Close()
	registry := registryFor(t, server.URL, nil)
	result, err := registry.Send(context.Background(), "webhooks", Message{Title: "A", Body: "B"})
	if err != nil || result.Delivered != 2 || calls != 2 {
		t.Fatalf("result=%+v calls=%d err=%v", result, calls, err)
	}
}

func TestJiraTestAndCreateIssue(t *testing.T) {
	allowHTTP(t)
	var paths []string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		paths = append(paths, r.URL.Path)
		user, password, ok := r.BasicAuth()
		if !ok || user != "user@example.com" || password != "jira-secret" {
			t.Error("invalid basic auth")
		}
		if r.Method == http.MethodPost {
			var body map[string]any
			json.NewDecoder(r.Body).Decode(&body)
			fields := body["fields"].(map[string]any)
			if fields["summary"] != "Issue" {
				t.Errorf("payload=%v", body)
			}
			io.WriteString(w, `{"key":"OPS-7"}`)
			return
		}
		io.WriteString(w, `{}`)
	}))
	defer server.Close()
	registry := registryFor(t, server.URL, nil)
	if _, err := registry.Test(context.Background(), "jira"); err != nil {
		t.Fatal(err)
	}
	got, err := registry.Send(context.Background(), "jira", Message{Title: "Issue", Body: "Details"})
	if err != nil || got.ExternalID != "OPS-7" {
		t.Fatalf("result=%+v err=%v", got, err)
	}
	want := []string{"/rest/api/3/myself", "/rest/api/3/project/OPS", "/rest/api/3/issue"}
	if !reflect.DeepEqual(paths, want) {
		t.Fatalf("paths=%v", paths)
	}
}

func TestGitHubTestAndCreateIssue(t *testing.T) {
	allowHTTP(t)
	var methods []string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		methods = append(methods, r.Method+" "+r.URL.Path)
		if r.Header.Get("Authorization") != "Bearer gh-secret" || r.Header.Get("X-GitHub-Api-Version") == "" {
			t.Errorf("headers=%v", r.Header)
		}
		if r.Method == http.MethodPost {
			io.WriteString(w, `{"number":42}`)
		} else {
			io.WriteString(w, `{}`)
		}
	}))
	defer server.Close()
	registry := registryFor(t, server.URL, nil)
	if _, err := registry.Test(context.Background(), "github"); err != nil {
		t.Fatal(err)
	}
	got, err := registry.Send(context.Background(), "github", Message{Title: "Issue", Body: "Body"})
	if err != nil || got.ExternalID != "42" {
		t.Fatalf("result=%+v err=%v", got, err)
	}
	if !reflect.DeepEqual(methods, []string{"GET /repos/tagent/app", "POST /repos/tagent/app/issues"}) {
		t.Fatalf("methods=%v", methods)
	}
}

func TestGitLabTestAndCreateIssue(t *testing.T) {
	allowHTTP(t)
	var paths []string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		paths = append(paths, r.URL.Path)
		if r.Header.Get("PRIVATE-TOKEN") != "gl-secret" {
			t.Error("missing token")
		}
		if r.Method == http.MethodPost {
			io.WriteString(w, `{"iid":9}`)
		} else {
			io.WriteString(w, `{}`)
		}
	}))
	defer server.Close()
	registry := registryFor(t, server.URL, nil)
	if _, err := registry.Test(context.Background(), "gitlab"); err != nil {
		t.Fatal(err)
	}
	got, err := registry.Send(context.Background(), "gitlab", Message{Title: "Issue", Body: "Body"})
	if err != nil || got.ExternalID != "9" {
		t.Fatalf("result=%+v err=%v", got, err)
	}
	if !reflect.DeepEqual(paths, []string{"/api/v4/projects/group/app", "/api/v4/projects/group/app/issues"}) {
		t.Fatalf("paths=%v", paths)
	}
}

func TestHTTPSRequired(t *testing.T) {
	t.Setenv("ALLOW_INSECURE_INTEGRATION_URLS", "false")
	registry := registryFor(t, "http://example.test", StaticCredentialSource{"teams": {"webhook_url": "http://example.test/hook"}})
	_, err := registry.Send(context.Background(), "teams", Message{Title: "A"})
	if err == nil || !strings.Contains(err.Error(), "must use HTTPS") {
		t.Fatalf("err=%v", err)
	}
}

func TestErrorIsCappedSanitizedAndContainsNoCredentials(t *testing.T) {
	allowHTTP(t)
	secret := "top-secret-token"
	response := secret + "\n\x00" + strings.Repeat("x", maxErrorBody*2)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { http.Error(w, response, http.StatusUnauthorized) }))
	defer server.Close()
	registry := registryFor(t, server.URL, StaticCredentialSource{"github": {"base_url": server.URL, "token": secret, "owner": "o", "repo": "r"}})
	_, err := registry.Test(context.Background(), "github")
	if err == nil {
		t.Fatal("expected error")
	}
	if strings.Contains(err.Error(), secret) || strings.ContainsAny(err.Error(), "\n\r\x00") {
		t.Fatalf("unsafe error: %q", err)
	}
	if len(err.Error()) > maxErrorBody+100 {
		t.Fatalf("error too long: %d", len(err.Error()))
	}
}

func TestCredentialSourceErrorDoesNotExposeStoredSecret(t *testing.T) {
	secret := "credential-value"
	registry, _ := NewRegistry(&http.Client{}, errorCredentialSource{secret: secret})
	_, err := registry.Test(context.Background(), "slack")
	if err == nil || strings.Contains(err.Error(), secret) {
		t.Fatalf("err=%v", err)
	}
}

type errorCredentialSource struct{ secret string }

func (e errorCredentialSource) Credentials(context.Context, string) (map[string]string, error) {
	return nil, fmt.Errorf("credential backend unavailable")
}

func TestEmailTestAndSend(t *testing.T) {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()
	var messages []string
	done := make(chan struct{})
	go func() {
		defer close(done)
		for i := 0; i < 2; i++ {
			connection, acceptErr := listener.Accept()
			if acceptErr != nil {
				return
			}
			handleSMTPConnection(connection, &messages)
		}
	}()
	port := fmt.Sprintf("%d", listener.Addr().(*net.TCPAddr).Port)
	credentials := StaticCredentialSource{"email": {"host": "127.0.0.1", "port": port, "username": "smtp-user", "password": "smtp-secret", "from": "from@example.com", "to": "one@example.com, two@example.com", "allow_insecure": "true"}}
	registry, err := NewRegistry(&http.Client{}, credentials)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := registry.Test(context.Background(), "email"); err != nil {
		t.Fatal(err)
	}
	got, err := registry.Send(context.Background(), "email", Message{Title: "Subject", Body: "Email body"})
	if err != nil || got.Delivered != 2 {
		t.Fatalf("result=%+v err=%v", got, err)
	}
	<-done
	if len(messages) != 1 || !strings.Contains(messages[0], "Subject: Subject") || !strings.Contains(messages[0], "Email body") {
		t.Fatalf("messages=%q", messages)
	}
}

func handleSMTPConnection(connection net.Conn, messages *[]string) {
	defer connection.Close()
	reader := bufio.NewReader(connection)
	writer := bufio.NewWriter(connection)
	writeSMTP(writer, "220 localhost ESMTP")
	inData := false
	var data strings.Builder
	for {
		line, err := reader.ReadString('\n')
		if err != nil {
			return
		}
		trimmed := strings.TrimRight(line, "\r\n")
		if inData {
			if trimmed == "." {
				*messages = append(*messages, data.String())
				inData = false
				writeSMTP(writer, "250 queued")
			} else {
				data.WriteString(line)
			}
			continue
		}
		upper := strings.ToUpper(trimmed)
		switch {
		case strings.HasPrefix(upper, "EHLO") || strings.HasPrefix(upper, "HELO"):
			writeSMTP(writer, "250-localhost")
			writeSMTP(writer, "250 AUTH PLAIN")
		case strings.HasPrefix(upper, "AUTH PLAIN"):
			writeSMTP(writer, "235 authenticated")
		case strings.HasPrefix(upper, "MAIL FROM"), strings.HasPrefix(upper, "RCPT TO"):
			writeSMTP(writer, "250 ok")
		case upper == "DATA":
			inData = true
			writeSMTP(writer, "354 end with dot")
		case upper == "QUIT":
			writeSMTP(writer, "221 bye")
			return
		default:
			writeSMTP(writer, "250 ok")
		}
	}
}
func writeSMTP(writer *bufio.Writer, line string) {
	_, _ = writer.WriteString(line + "\r\n")
	_ = writer.Flush()
}
