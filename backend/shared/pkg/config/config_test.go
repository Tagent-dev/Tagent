package config

import (
	"strings"
	"testing"
	"time"
)

func TestStringFallsBackWhenBlank(t *testing.T) {
	t.Setenv("T_URL", "   ")
	if got := String("T_URL", "http://x"); got != "http://x" {
		t.Fatalf("got %q", got)
	}
	t.Setenv("T_URL", " http://y ")
	if got := String("T_URL", "http://x"); got != "http://y" {
		t.Fatalf("got %q", got)
	}
}

func TestTypedReaders(t *testing.T) {
	t.Setenv("T_N", "42")
	t.Setenv("T_B", "Yes")
	t.Setenv("T_D", "90s")
	if n, err := Int("T_N", 1); err != nil || n != 42 {
		t.Fatalf("int: %d %v", n, err)
	}
	if b, err := Bool("T_B", false); err != nil || !b {
		t.Fatalf("bool: %v %v", b, err)
	}
	if d, err := Duration("T_D", time.Second); err != nil || d != 90*time.Second {
		t.Fatalf("duration: %v %v", d, err)
	}
}

func TestBadValuesAreErrorsNotSilent(t *testing.T) {
	t.Setenv("T_N", "forty")
	t.Setenv("T_B", "maybe")
	t.Setenv("T_D", "soon")
	if _, err := Int("T_N", 1); err == nil {
		t.Fatal("expected int error")
	}
	if _, err := Bool("T_B", false); err == nil {
		t.Fatal("expected bool error")
	}
	if _, err := Duration("T_D", 0); err == nil {
		t.Fatal("expected duration error")
	}
}

func TestLoaderReportsEveryProblemAtOnce(t *testing.T) {
	t.Setenv("T_N", "x")
	var l Loader
	l.Required("T_MISSING_ONE")
	l.Required("T_MISSING_TWO")
	l.Int("T_N", 0)
	err := l.Err()
	if err == nil {
		t.Fatal("expected errors")
	}
	for _, want := range []string{"T_MISSING_ONE", "T_MISSING_TWO", "T_N"} {
		if !strings.Contains(err.Error(), want) {
			t.Errorf("error should mention %s: %v", want, err)
		}
	}
	var ok Loader
	if ok.Err() != nil {
		t.Fatal("empty loader must have no error")
	}
}
