package errors

import (
	stderrors "errors"
	"fmt"
	"net/http"
	"strings"
	"testing"
)

func TestStatusMapping(t *testing.T) {
	cases := map[Code]int{
		CodeInvalid: 400, CodeUnauthorized: 401, CodeForbidden: 403, CodeNotFound: 404,
		CodeConflict: 409, CodeRateLimited: 429, CodeUnavailable: 503, CodeInternal: 500, Code("weird"): 500,
	}
	for c, want := range cases {
		if got := HTTPStatus(c); got != want {
			t.Errorf("%s: got %d want %d", c, got, want)
		}
	}
}

func TestToResponseHidesInternalCause(t *testing.T) {
	cause := stderrors.New("dial tcp 10.0.0.5:5432: connection refused")
	status, body := ToResponse(Unavailable("database is unavailable", cause))
	if status != http.StatusServiceUnavailable || body.Code != CodeUnavailable {
		t.Fatalf("unexpected: %d %+v", status, body)
	}
	if strings.Contains(body.Error, "10.0.0.5") {
		t.Fatalf("cause leaked to client: %q", body.Error)
	}

	status, body = ToResponse(stderrors.New("secret detail"))
	if status != 500 || body.Error != "internal error" {
		t.Fatalf("plain errors must be generic: %d %+v", status, body)
	}
}

func TestWrapPreservesCauseAndSurvivesWrapping(t *testing.T) {
	cause := stderrors.New("boom")
	err := fmt.Errorf("handler: %w", Wrap(CodeNotFound, "no such incident", cause))
	if CodeOf(err) != CodeNotFound {
		t.Fatalf("CodeOf through fmt.Errorf wrap: %v", CodeOf(err))
	}
	if !stderrors.Is(err, cause) {
		t.Fatal("cause should be reachable with errors.Is")
	}
	if CodeOf(stderrors.New("x")) != CodeInternal {
		t.Fatal("unknown errors are internal")
	}
}
