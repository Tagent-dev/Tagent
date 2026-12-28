package dispatch

import (
	"errors"
	"strings"
	"testing"
	"time"
)

type recorder struct {
	calls []string
	fail  int // fail this many times first
}

func (r *recorder) send(title, body, sev, link string) error {
	r.calls = append(r.calls, title+"|"+body)
	if r.fail > 0 {
		r.fail--
		return errors.New("boom")
	}
	return nil
}

func newD(t *testing.T, senders map[string]Sender, o Options) *Dispatcher {
	t.Helper()
	d, err := New(senders, o)
	if err != nil {
		t.Fatal(err)
	}
	d.sleep = func(time.Duration) {}
	return d
}

func TestRoutingBySeverity(t *testing.T) {
	slack, email := &recorder{}, &recorder{}
	d := newD(t, map[string]Sender{"slack": slack.send, "email": email.send}, Options{})

	d.Send(Message{Title: "t", Body: "b", Severity: "critical"})
	if len(slack.calls) != 1 || len(email.calls) != 1 {
		t.Fatalf("critical goes to both: slack=%d email=%d", len(slack.calls), len(email.calls))
	}
	d.Send(Message{Title: "t", Body: "b", Severity: "low"})
	if len(slack.calls) != 2 || len(email.calls) != 1 {
		t.Fatalf("low goes to slack only: slack=%d email=%d", len(slack.calls), len(email.calls))
	}
}

func TestUnknownSeverityIsDeliveredNotDropped(t *testing.T) {
	slack := &recorder{}
	d := newD(t, map[string]Sender{"slack": slack.send}, Options{})
	d.Send(Message{Title: "t", Body: "b", Severity: "weird"})
	if len(slack.calls) != 1 {
		t.Fatal("an unknown severity must still be delivered")
	}
}

func TestDeduplicationWithinTTLThenAllowedAgain(t *testing.T) {
	slack := &recorder{}
	d := newD(t, map[string]Sender{"slack": slack.send}, Options{DedupTTL: time.Minute})
	clock := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	d.now = func() time.Time { return clock }

	d.Send(Message{Key: "INC-1", Title: "t", Severity: "low"})
	res := d.Send(Message{Key: "INC-1", Title: "t", Severity: "low"})
	if len(slack.calls) != 1 || res[0].Status != Deduped {
		t.Fatalf("second send should be deduplicated: calls=%d %+v", len(slack.calls), res)
	}
	d.Send(Message{Key: "INC-2", Title: "t", Severity: "low"})
	if len(slack.calls) != 2 {
		t.Fatal("a different key is a different notification")
	}
	clock = clock.Add(2 * time.Minute)
	d.Send(Message{Key: "INC-1", Title: "t", Severity: "low"})
	if len(slack.calls) != 3 {
		t.Fatal("after the TTL the same key may be sent again")
	}
	d.Send(Message{Title: "t", Severity: "low"})
	d.Send(Message{Title: "t", Severity: "low"})
	if len(slack.calls) != 5 {
		t.Fatal("messages without a key are never deduplicated")
	}
}

func TestRetryWithBackoffThenSuccess(t *testing.T) {
	slack := &recorder{fail: 2}
	d := newD(t, map[string]Sender{"slack": slack.send}, Options{Attempts: 3, Backoff: time.Second})
	var waits []time.Duration
	d.sleep = func(w time.Duration) { waits = append(waits, w) }

	res := d.Send(Message{Title: "t", Severity: "low"})
	if res[0].Status != Sent || res[0].Attempts != 3 {
		t.Fatalf("should succeed on attempt 3: %+v", res[0])
	}
	if len(waits) != 2 || waits[0] != time.Second || waits[1] != 2*time.Second {
		t.Fatalf("backoff should double: %v", waits)
	}
}

func TestGivesUpAfterMaxAttemptsAndRecordsTheError(t *testing.T) {
	slack := &recorder{fail: 99}
	d := newD(t, map[string]Sender{"slack": slack.send}, Options{Attempts: 3})
	res := d.Send(Message{Title: "t", Severity: "low"})
	if res[0].Status != Failed || res[0].Attempts != 3 || res[0].Error != "boom" || len(slack.calls) != 3 {
		t.Fatalf("unexpected: %+v calls=%d", res[0], len(slack.calls))
	}
}

func TestOneChannelFailingDoesNotBlockTheOther(t *testing.T) {
	slack, email := &recorder{fail: 99}, &recorder{}
	d := newD(t, map[string]Sender{"slack": slack.send, "email": email.send}, Options{Attempts: 2})
	res := d.Send(Message{Title: "t", Severity: "critical"})
	status := map[string]string{}
	for _, r := range res {
		status[r.Channel] = r.Status
	}
	if status["slack"] != Failed || status["email"] != Sent {
		t.Fatalf("channels are independent: %v", status)
	}
}

func TestUnconfiguredChannelIsSkippedNotFailed(t *testing.T) {
	slack := &recorder{}
	d := newD(t, map[string]Sender{"slack": slack.send}, Options{})
	res := d.Send(Message{Title: "t", Severity: "critical"}) // routes to slack and email
	var email Delivery
	for _, r := range res {
		if r.Channel == "email" {
			email = r
		}
	}
	if email.Status != Skipped || email.Attempts != 0 {
		t.Fatalf("a channel with no sender is skipped: %+v", email)
	}
}

func TestTemplates(t *testing.T) {
	slack := &recorder{}
	d := newD(t, map[string]Sender{"slack": slack.send}, Options{})
	d.Send(Message{Key: "INC-9", Title: "t", Body: "crashing", Severity: "low", Kind: "incident", Namespace: "prod", Service: "api"})
	if !strings.Contains(slack.calls[0], "Incident INC-9 in prod/api") {
		t.Fatalf("incident template not applied: %s", slack.calls[0])
	}
	if err := d.SetTemplate("bad", "{{.Nope"); err == nil {
		t.Fatal("a template that does not parse must be rejected up front")
	}
	if err := d.SetTemplate("broken", "{{.Missing}}"); err != nil {
		t.Fatal(err)
	}
	d.Send(Message{Title: "t", Body: "fallback body", Severity: "low", Kind: "broken"})
	if !strings.HasSuffix(slack.calls[1], "fallback body") {
		t.Fatalf("a template that fails at render time must fall back to the plain body: %s", slack.calls[1])
	}
}

func TestParseRoutes(t *testing.T) {
	r, err := ParseRoutes("critical=slack+email, low=slack")
	if err != nil || len(r["critical"]) != 2 || r["low"][0] != "slack" {
		t.Fatalf("%v %v", r, err)
	}
	for _, bad := range []string{"", "urgent=slack", "critical=", "critical", "high=+"} {
		if _, err := ParseRoutes(bad); err == nil {
			t.Errorf("%q should be rejected", bad)
		}
	}
}

func TestRoutesFromEnv(t *testing.T) {
	t.Setenv("NOTIFY_ROUTES", "")
	if r, err := RoutesFromEnv(); err != nil || len(r["critical"]) != 2 {
		t.Fatalf("unset should give defaults: %v %v", r, err)
	}
	t.Setenv("NOTIFY_ROUTES", "typo")
	if _, err := RoutesFromEnv(); err == nil {
		t.Fatal("an invalid value must be an error, not silently ignored")
	}
}

func TestHistoryIsBoundedAndNewestFirst(t *testing.T) {
	slack := &recorder{}
	d := newD(t, map[string]Sender{"slack": slack.send}, Options{History: 3})
	clock := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	for i := 0; i < 5; i++ {
		clock = clock.Add(time.Second)
		c := clock
		d.now = func() time.Time { return c }
		d.Send(Message{Title: string(rune('a' + i)), Severity: "low"})
	}
	h := d.History()
	if len(h) != 3 || h[0].Title != "e" || h[2].Title != "c" {
		t.Fatalf("keep the 3 newest, newest first: %+v", h)
	}
}
