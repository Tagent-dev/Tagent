// Package logger builds the structured logger every Tagent service uses.
//
// Output is JSON by default (what log collectors expect) and can be switched to
// human-readable text with LOG_FORMAT=text for local development. The level
// comes from LOG_LEVEL (debug, info, warn, error; default info).
package logger

import (
	"context"
	"io"
	"log/slog"
	"os"
	"strings"
)

// Options configures New. Zero values fall back to the environment, then to defaults.
type Options struct {
	Service string    // added to every record as "service"
	Level   string    // debug | info | warn | error
	Format  string    // json | text
	Output  io.Writer // defaults to os.Stdout
}

// New returns a logger that tags every record with the service name.
func New(opts Options) *slog.Logger {
	if opts.Level == "" {
		opts.Level = os.Getenv("LOG_LEVEL")
	}
	if opts.Format == "" {
		opts.Format = os.Getenv("LOG_FORMAT")
	}
	if opts.Output == nil {
		opts.Output = os.Stdout
	}

	ho := &slog.HandlerOptions{Level: ParseLevel(opts.Level)}
	var h slog.Handler
	if strings.EqualFold(opts.Format, "text") {
		h = slog.NewTextHandler(opts.Output, ho)
	} else {
		h = slog.NewJSONHandler(opts.Output, ho)
	}
	l := slog.New(h)
	if opts.Service != "" {
		l = l.With("service", opts.Service)
	}
	return l
}

// ParseLevel maps a level name to slog.Level. Unknown names mean info.
func ParseLevel(s string) slog.Level {
	switch strings.ToLower(strings.TrimSpace(s)) {
	case "debug":
		return slog.LevelDebug
	case "warn", "warning":
		return slog.LevelWarn
	case "error":
		return slog.LevelError
	default:
		return slog.LevelInfo
	}
}

type ctxKey struct{}

// WithContext stores a logger in ctx, for request-scoped fields such as request IDs.
func WithContext(ctx context.Context, l *slog.Logger) context.Context {
	return context.WithValue(ctx, ctxKey{}, l)
}

// FromContext returns the logger stored by WithContext, or the default logger.
func FromContext(ctx context.Context) *slog.Logger {
	if l, ok := ctx.Value(ctxKey{}).(*slog.Logger); ok && l != nil {
		return l
	}
	return slog.Default()
}
