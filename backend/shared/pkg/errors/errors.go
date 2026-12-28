// Package errors defines the error type services use to say what went wrong and
// which HTTP status it maps to, without leaking internal details to clients.
package errors

import (
	stderrors "errors"
	"fmt"
	"net/http"
)

// Code is a stable, machine-readable error category.
type Code string

const (
	CodeInvalid      Code = "invalid_request"
	CodeUnauthorized Code = "unauthorized"
	CodeForbidden    Code = "forbidden"
	CodeNotFound     Code = "not_found"
	CodeConflict     Code = "conflict"
	CodeRateLimited  Code = "rate_limited"
	CodeUnavailable  Code = "unavailable"
	CodeInternal     Code = "internal"
)

// Error carries a Code, a message that is safe to show to the caller, and the
// underlying cause, which is for logs only.
type Error struct {
	Code    Code
	Message string
	Cause   error
}

func (e *Error) Error() string {
	if e.Cause != nil {
		return fmt.Sprintf("%s: %s: %v", e.Code, e.Message, e.Cause)
	}
	return fmt.Sprintf("%s: %s", e.Code, e.Message)
}

func (e *Error) Unwrap() error { return e.Cause }

// New builds an Error with no cause.
func New(code Code, message string) *Error { return &Error{Code: code, Message: message} }

// Wrap attaches a cause. The cause is logged but never sent to clients.
func Wrap(code Code, message string, cause error) *Error {
	return &Error{Code: code, Message: message, Cause: cause}
}

func Invalid(msg string) *Error      { return New(CodeInvalid, msg) }
func NotFound(msg string) *Error     { return New(CodeNotFound, msg) }
func Forbidden(msg string) *Error    { return New(CodeForbidden, msg) }
func Unauthorized(msg string) *Error { return New(CodeUnauthorized, msg) }
func Conflict(msg string) *Error     { return New(CodeConflict, msg) }
func Unavailable(msg string, cause error) *Error {
	return Wrap(CodeUnavailable, msg, cause)
}

// CodeOf returns the Code of err, or CodeInternal for any other error.
func CodeOf(err error) Code {
	var e *Error
	if stderrors.As(err, &e) {
		return e.Code
	}
	return CodeInternal
}

// HTTPStatus maps a Code to a status code.
func HTTPStatus(c Code) int {
	switch c {
	case CodeInvalid:
		return http.StatusBadRequest
	case CodeUnauthorized:
		return http.StatusUnauthorized
	case CodeForbidden:
		return http.StatusForbidden
	case CodeNotFound:
		return http.StatusNotFound
	case CodeConflict:
		return http.StatusConflict
	case CodeRateLimited:
		return http.StatusTooManyRequests
	case CodeUnavailable:
		return http.StatusServiceUnavailable
	default:
		return http.StatusInternalServerError
	}
}

// Response is the JSON body returned to clients.
type Response struct {
	Error string `json:"error"`
	Code  Code   `json:"code"`
}

// ToResponse returns the status and body for err. For anything that is not an
// *Error the message is generic, so internal details are not exposed.
func ToResponse(err error) (int, Response) {
	var e *Error
	if stderrors.As(err, &e) {
		return HTTPStatus(e.Code), Response{Error: e.Message, Code: e.Code}
	}
	return http.StatusInternalServerError, Response{Error: "internal error", Code: CodeInternal}
}
