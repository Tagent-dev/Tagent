package main

import (
	"testing"
	"time"
)

func TestAlertRowsOrdersFiringFirstAndFillsDetail(t *testing.T) {
	now := time.Now().Add(-5 * time.Minute)
	rows := alertRows([]promAlert{
		{Labels: map[string]string{"alertname": "B", "severity": "warning"}, State: "pending", ActiveAt: now},
		{Labels: map[string]string{"alertname": "A", "namespace": "prod"}, Annotations: map[string]string{"summary": "disk full"}, State: "firing", ActiveAt: now},
		{Labels: map[string]string{}, State: "firing", ActiveAt: now},
	})
	if len(rows) != 3 {
		t.Fatalf("want 3 rows, got %d", len(rows))
	}
	if rows[0].Status != "Firing" || rows[0].Name != "(unnamed alert)" {
		t.Fatalf("firing alerts should come first, sorted by name: %+v", rows)
	}
	if rows[1].Name != "A" || rows[1].Detail != "disk full" || rows[1].Namespace != "prod" {
		t.Fatalf("unexpected second row: %+v", rows[1])
	}
	if rows[2].Status != "Pending" || rows[2].Detail != "severity warning" {
		t.Fatalf("unexpected pending row: %+v", rows[2])
	}
}

func TestAlertRowsEmpty(t *testing.T) {
	if rows := alertRows(nil); rows == nil || len(rows) != 0 {
		t.Fatalf("empty input should give an empty, non-nil slice: %#v", rows)
	}
}
