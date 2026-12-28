// Package dispatch decides where a notification goes and makes sure it is not
// sent twice, retries failed deliveries, and keeps a record of what happened.
//
// It does not talk to Slack or SMTP itself. The caller supplies a Sender for each
// channel, so this package is testable without a network.
package dispatch

import (
	"errors"
	"fmt"
	"os"
	"sort"
	"strings"
	"sync"
	"text/template"
	"time"
)

// Message is one notification, independent of channel.
type Message struct {
	Key       string // identity for deduplication, e.g. an incident ID. Empty disables dedup.
	Title     string
	Body      string
	Severity  string // critical | high | medium | low
	Link      string
	Kind      string // template name, default "default"
	Namespace string
	Service   string
}

// Sender delivers a rendered message on one channel. Return an error to trigger a retry.
type Sender func(title, body, severity, link string) error

// Status of a delivery.
const (
	Sent    = "sent"
	Failed  = "failed"
	Skipped = "skipped" // no sender for this channel, or filtered out
	Deduped = "deduplicated"
)

// Delivery is one channel attempt (after retries) for one message.
type Delivery struct {
	Key      string    `json:"key,omitempty"`
	Channel  string    `json:"channel"`
	Status   string    `json:"status"`
	Attempts int       `json:"attempts"`
	Error    string    `json:"error,omitempty"`
	Title    string    `json:"title"`
	Severity string    `json:"severity"`
	At       time.Time `json:"at"`
}

// Routes maps a severity to the channels that receive it.
type Routes map[string][]string

// DefaultRoutes: everything goes to Slack; high and critical also email.
func DefaultRoutes() Routes {
	return Routes{
		"critical": {"slack", "email"},
		"high":     {"slack", "email"},
		"medium":   {"slack"},
		"low":      {"slack"},
	}
}

// ParseRoutes reads "critical=slack+email,high=slack+email,medium=slack,low=slack".
// Unknown severities and empty channel lists are errors, so a typo cannot silently
// turn alerts off.
func ParseRoutes(spec string) (Routes, error) {
	r := Routes{}
	for _, part := range strings.Split(spec, ",") {
		part = strings.TrimSpace(part)
		if part == "" {
			continue
		}
		sev, chans, ok := strings.Cut(part, "=")
		sev = strings.ToLower(strings.TrimSpace(sev))
		if !ok || !validSeverity(sev) {
			return nil, fmt.Errorf("bad route %q: want severity=channel+channel with severity critical, high, medium or low", part)
		}
		var list []string
		for _, ch := range strings.Split(chans, "+") {
			if ch = strings.ToLower(strings.TrimSpace(ch)); ch != "" {
				list = append(list, ch)
			}
		}
		if len(list) == 0 {
			return nil, fmt.Errorf("route %q has no channels", part)
		}
		r[sev] = list
	}
	if len(r) == 0 {
		return nil, errors.New("no routes given")
	}
	return r, nil
}

func validSeverity(s string) bool {
	return s == "critical" || s == "high" || s == "medium" || s == "low"
}

// RoutesFromEnv reads NOTIFY_ROUTES, falling back to DefaultRoutes when it is unset.
// A set but invalid value is returned as an error rather than ignored.
func RoutesFromEnv() (Routes, error) {
	spec := strings.TrimSpace(os.Getenv("NOTIFY_ROUTES"))
	if spec == "" {
		return DefaultRoutes(), nil
	}
	return ParseRoutes(spec)
}

// Templates render a Message into the text each channel sends.
var defaultTemplates = map[string]string{
	"default":     "{{.Body}}",
	"incident":    "Incident {{.Key}} in {{.Namespace}}/{{.Service}}\n{{.Body}}",
	"remediation": "{{.Body}}",
}

// Dispatcher routes, dedupes, retries and records.
type Dispatcher struct {
	mu        sync.Mutex
	routes    Routes
	senders   map[string]Sender
	templates map[string]*template.Template
	seen      map[string]time.Time
	dedupTTL  time.Duration
	attempts  int
	backoff   time.Duration
	history   []Delivery
	maxHist   int
	now       func() time.Time
	sleep     func(time.Duration)
}

// Options configures New. Zero values use sensible defaults.
type Options struct {
	Routes   Routes
	DedupTTL time.Duration // default 10m
	Attempts int           // default 3
	Backoff  time.Duration // default 2s, doubled each retry
	History  int           // default 500
}

// New builds a Dispatcher with the given channel senders.
func New(senders map[string]Sender, o Options) (*Dispatcher, error) {
	if o.Routes == nil {
		o.Routes = DefaultRoutes()
	}
	if o.DedupTTL <= 0 {
		o.DedupTTL = 10 * time.Minute
	}
	if o.Attempts <= 0 {
		o.Attempts = 3
	}
	if o.Backoff <= 0 {
		o.Backoff = 2 * time.Second
	}
	if o.History <= 0 {
		o.History = 500
	}
	d := &Dispatcher{
		routes: o.Routes, senders: senders, templates: map[string]*template.Template{}, seen: map[string]time.Time{},
		dedupTTL: o.DedupTTL, attempts: o.Attempts, backoff: o.Backoff, maxHist: o.History,
		now: time.Now, sleep: time.Sleep,
	}
	for name, text := range defaultTemplates {
		if err := d.SetTemplate(name, text); err != nil {
			return nil, err
		}
	}
	return d, nil
}

// SetTemplate adds or replaces a template. It is parsed now so a mistake fails at startup.
func (d *Dispatcher) SetTemplate(name, text string) error {
	t, err := template.New(name).Option("missingkey=error").Parse(text)
	if err != nil {
		return fmt.Errorf("template %q: %w", name, err)
	}
	d.templates[name] = t
	return nil
}

func (d *Dispatcher) render(m Message) string {
	t := d.templates[m.Kind]
	if t == nil {
		t = d.templates["default"]
	}
	var sb strings.Builder
	if err := t.Execute(&sb, m); err != nil {
		return m.Body // a broken template must never swallow the alert
	}
	return sb.String()
}

// duplicate reports whether key was already sent within the TTL, and records it.
func (d *Dispatcher) duplicate(key string) bool {
	if key == "" {
		return false
	}
	now := d.now()
	for k, t := range d.seen {
		if now.Sub(t) >= d.dedupTTL {
			delete(d.seen, k)
		}
	}
	if _, ok := d.seen[key]; ok {
		return true
	}
	d.seen[key] = now
	return false
}

// channelsFor returns the channels for a severity. An unknown severity is treated
// as "high" so a mislabeled alert is delivered rather than dropped.
func (d *Dispatcher) channelsFor(sev string) []string {
	sev = strings.ToLower(sev)
	if c, ok := d.routes[sev]; ok {
		return c
	}
	if c, ok := d.routes["high"]; ok {
		return c
	}
	return nil
}

// Send routes m and delivers it, retrying each failed channel. It returns one
// Delivery per channel. A duplicate within the TTL is recorded and not sent.
func (d *Dispatcher) Send(m Message) []Delivery {
	d.mu.Lock()
	dup := d.duplicate(m.Key)
	chans := d.channelsFor(m.Severity)
	body := d.render(m)
	d.mu.Unlock()

	var out []Delivery
	for _, ch := range chans {
		dl := Delivery{Key: m.Key, Channel: ch, Title: m.Title, Severity: m.Severity, At: d.now().UTC()}
		switch {
		case dup:
			dl.Status = Deduped
		case d.senders[ch] == nil:
			dl.Status, dl.Error = Skipped, "channel not configured"
		default:
			dl.Status, dl.Attempts, dl.Error = d.deliver(d.senders[ch], m, body)
		}
		out = append(out, dl)
	}
	d.record(out)
	return out
}

func (d *Dispatcher) deliver(send Sender, m Message, body string) (status string, attempts int, errMsg string) {
	wait := d.backoff
	var err error
	for attempts = 1; attempts <= d.attempts; attempts++ {
		if err = send(m.Title, body, m.Severity, m.Link); err == nil {
			return Sent, attempts, ""
		}
		if attempts < d.attempts {
			d.sleep(wait)
			wait *= 2
		}
	}
	return Failed, d.attempts, err.Error()
}

func (d *Dispatcher) record(items []Delivery) {
	d.mu.Lock()
	defer d.mu.Unlock()
	d.history = append(d.history, items...)
	if over := len(d.history) - d.maxHist; over > 0 {
		d.history = d.history[over:]
	}
}

// History returns recent deliveries, newest first.
func (d *Dispatcher) History() []Delivery {
	d.mu.Lock()
	defer d.mu.Unlock()
	out := make([]Delivery, len(d.history))
	copy(out, d.history)
	sort.SliceStable(out, func(i, j int) bool { return out[i].At.After(out[j].At) })
	return out
}
