// Package config reads service settings from environment variables.
//
// It replaces the copy of envOr that every service carries. Required settings
// are collected so a service can report every missing one at startup instead of
// failing on the first.
package config

import (
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"
)

// String returns the variable, or fallback when it is unset or blank.
func String(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}

// Int returns the variable as an int, or fallback when unset. A value that is
// set but not a number is an error, so typos are not silently ignored.
func Int(key string, fallback int) (int, error) {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		return fallback, nil
	}
	n, err := strconv.Atoi(v)
	if err != nil {
		return fallback, fmt.Errorf("%s must be a whole number, got %q", key, v)
	}
	return n, nil
}

// Bool accepts 1/0, true/false, yes/no, on/off (any case).
func Bool(key string, fallback bool) (bool, error) {
	v := strings.ToLower(strings.TrimSpace(os.Getenv(key)))
	switch v {
	case "":
		return fallback, nil
	case "1", "true", "yes", "on":
		return true, nil
	case "0", "false", "no", "off":
		return false, nil
	}
	return fallback, fmt.Errorf("%s must be true or false, got %q", key, v)
}

// Duration parses values such as "30s" or "5m".
func Duration(key string, fallback time.Duration) (time.Duration, error) {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		return fallback, nil
	}
	d, err := time.ParseDuration(v)
	if err != nil {
		return fallback, fmt.Errorf("%s must be a duration like 30s or 5m, got %q", key, v)
	}
	return d, nil
}

// Loader collects errors across several reads.
type Loader struct{ errs []error }

// Required reads a variable that must be set.
func (l *Loader) Required(key string) string {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		l.errs = append(l.errs, fmt.Errorf("%s is required", key))
	}
	return v
}

// Int, Bool and Duration read optional values and remember any parse error.
func (l *Loader) Int(key string, fallback int) int {
	v, err := Int(key, fallback)
	l.add(err)
	return v
}

func (l *Loader) Bool(key string, fallback bool) bool {
	v, err := Bool(key, fallback)
	l.add(err)
	return v
}

func (l *Loader) Duration(key string, fallback time.Duration) time.Duration {
	v, err := Duration(key, fallback)
	l.add(err)
	return v
}

func (l *Loader) add(err error) {
	if err != nil {
		l.errs = append(l.errs, err)
	}
}

// Err returns every problem found, joined, or nil.
func (l *Loader) Err() error { return errors.Join(l.errs...) }
