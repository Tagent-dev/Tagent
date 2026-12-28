package logger

import (
	"bytes"
	"context"
	"encoding/json"
	"log/slog"
	"strings"
	"testing"
)

func TestNewWritesJSONWithServiceName(t *testing.T) {
	var buf bytes.Buffer
	l := New(Options{Service: "discovery", Output: &buf})
	l.Info("scan done", "pods", 12)

	var rec map[string]any
	if err := json.Unmarshal(buf.Bytes(), &rec); err != nil {
		t.Fatalf("output is not JSON: %v\n%s", err, buf.String())
	}
	if rec["service"] != "discovery" || rec["msg"] != "scan done" || rec["pods"] != float64(12) {
		t.Fatalf("unexpected record: %v", rec)
	}
}

func TestLevelFilteringAndTextFormat(t *testing.T) {
	var buf bytes.Buffer
	l := New(Options{Level: "warn", Format: "text", Output: &buf})
	l.Info("hidden")
	l.Warn("shown")
	out := buf.String()
	if strings.Contains(out, "hidden") || !strings.Contains(out, "shown") {
		t.Fatalf("level filter failed: %q", out)
	}
	if strings.HasPrefix(strings.TrimSpace(out), "{") {
		t.Fatalf("expected text output, got JSON: %q", out)
	}
}

func TestParseLevel(t *testing.T) {
	cases := map[string]slog.Level{"debug": slog.LevelDebug, "WARNING": slog.LevelWarn, "error": slog.LevelError, "": slog.LevelInfo, "nope": slog.LevelInfo}
	for in, want := range cases {
		if got := ParseLevel(in); got != want {
			t.Errorf("%q: got %v want %v", in, got, want)
		}
	}
}

func TestContextRoundTrip(t *testing.T) {
	var buf bytes.Buffer
	l := New(Options{Output: &buf}).With("request_id", "r1")
	FromContext(WithContext(context.Background(), l)).Info("hello")
	if !strings.Contains(buf.String(), "r1") {
		t.Fatalf("request-scoped field lost: %s", buf.String())
	}
	if FromContext(context.Background()) == nil {
		t.Fatal("FromContext must never return nil")
	}
}
