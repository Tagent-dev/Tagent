package main

import (
	"bytes"
	"strings"
	"testing"
)

func TestRenderReportPDFIsAPDF(t *testing.T) {
	out, err := renderReportPDF(&Report{
		Title: "checkout-api CrashLoopBackOff", Severity: "high", Service: "checkout-api", Namespace: "prod",
		Summary: "The pod restarted 7 times.", RootCause: "Bad config.", Resolution: "Rolled back.",
		CreatedAt: "2026-12-16", Duration: "42m", IncidentID: "INC-0001",
	})
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.HasPrefix(out, []byte("%PDF-")) {
		t.Fatalf("output does not start with the PDF header: %q", out[:min(8, len(out))])
	}
	if !bytes.Contains(out, []byte("%%EOF")) {
		t.Fatal("PDF is not terminated")
	}
	if len(out) < 800 {
		t.Fatalf("PDF is suspiciously small: %d bytes", len(out))
	}
}

func TestRenderReportPDFHandlesEmptyAndLongInput(t *testing.T) {
	if _, err := renderReportPDF(&Report{}); err != nil {
		t.Fatalf("an empty report should still render: %v", err)
	}
	long := strings.Repeat("A long unbroken sentence about a failing pod. ", 600)
	out, err := renderReportPDF(&Report{Title: "Long", Summary: long, RootCause: long})
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Count(out, []byte("/Type /Page\n"))+bytes.Count(out, []byte("/Type /Page ")) < 2 && !bytes.Contains(out, []byte("/Count 2")) {
		// Content this long must flow onto more than one page.
		if !bytes.Contains(out, []byte("/Count 3")) && !bytes.Contains(out, []byte("/Count 4")) {
			t.Fatal("long content did not paginate")
		}
	}
}

func TestLatin1ReplacesUnsupportedCharacters(t *testing.T) {
	got := latin1("caf\u00e9 \u201Cquoted\u201D \u2014 \u4e2d\u6587 ok")
	if strings.ContainsRune(got, '\u4e2d') {
		t.Fatalf("CJK must not pass through: %q", got)
	}
	if !strings.Contains(got, "??") || !strings.Contains(got, "\"quoted\"") || !strings.Contains(got, " - ") {
		t.Fatalf("unexpected result: %q", got)
	}
	if got[3] != 0xE9 {
		t.Fatalf("the e-acute must be a single ISO-8859-1 byte, got %#x", got[3])
	}
}
