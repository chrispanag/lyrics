package httpx

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"mime"
	"net/http"
	"net/url"
	"strconv"
)

type ErrorCode string

const (
	CodeBadRequest   ErrorCode = "bad_request"
	CodeValidation   ErrorCode = "validation_failed"
	CodeUnauthorized ErrorCode = "unauthorized"
	CodeForbidden    ErrorCode = "forbidden"
	CodeNotFound     ErrorCode = "not_found"
	CodeNoRoute      ErrorCode = "no_route"
	CodeConflict     ErrorCode = "conflict"
	CodeRateLimited  ErrorCode = "rate_limited"
	CodeUpstream     ErrorCode = "upstream_error"
	CodeInternal     ErrorCode = "internal_error"
)

type APIError struct {
	Status  int               `json:"-"`
	Code    ErrorCode         `json:"code"`
	Message string            `json:"message"`
	Details map[string]string `json:"details,omitempty"`
	cause   error
}

func (e *APIError) Error() string {
	if e.cause != nil {
		return fmt.Sprintf("%s: %s: %v", e.Code, e.Message, e.cause)
	}
	return fmt.Sprintf("%s: %s", e.Code, e.Message)
}

func (e *APIError) Unwrap() error { return e.cause }

func (e *APIError) WithCause(err error) *APIError {
	clone := *e
	clone.cause = err
	return &clone
}

func (e *APIError) WithDetails(details map[string]string) *APIError {
	clone := *e
	clone.Details = details
	return &clone
}

func newErr(status int, code ErrorCode, format string, args ...any) *APIError {
	return &APIError{Status: status, Code: code, Message: fmt.Sprintf(format, args...)}
}

func BadRequest(format string, args ...any) *APIError {
	return newErr(http.StatusBadRequest, CodeBadRequest, format, args...)
}

func Validation(format string, args ...any) *APIError {
	return newErr(http.StatusUnprocessableEntity, CodeValidation, format, args...)
}

func Unauthorized(format string, args ...any) *APIError {
	return newErr(http.StatusUnauthorized, CodeUnauthorized, format, args...)
}

func Forbidden(format string, args ...any) *APIError {
	return newErr(http.StatusForbidden, CodeForbidden, format, args...)
}

func NotFound(format string, args ...any) *APIError {
	return newErr(http.StatusNotFound, CodeNotFound, format, args...)
}

func NoRoute(format string, args ...any) *APIError {
	return newErr(http.StatusNotFound, CodeNoRoute, format, args...)
}

func Conflict(format string, args ...any) *APIError {
	return newErr(http.StatusConflict, CodeConflict, format, args...)
}

func RateLimited(format string, args ...any) *APIError {
	return newErr(http.StatusTooManyRequests, CodeRateLimited, format, args...)
}

func Upstream(format string, args ...any) *APIError {
	return newErr(http.StatusBadGateway, CodeUpstream, format, args...)
}

func Internal(format string, args ...any) *APIError {
	return newErr(http.StatusInternalServerError, CodeInternal, format, args...)
}

type errorEnvelope struct {
	Error *APIError `json:"error"`
}

type ListMeta struct {
	Total  int `json:"total"`
	Limit  int `json:"limit"`
	Offset int `json:"offset"`
}

type ListResponse[T any] struct {
	Data []T      `json:"data"`
	Meta ListMeta `json:"meta"`
}

func NewListResponse[T any](data []T, total, limit, offset int) ListResponse[T] {
	if data == nil {
		data = []T{}
	}
	return ListResponse[T]{Data: data, Meta: ListMeta{Total: total, Limit: limit, Offset: offset}}
}

func JSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	if payload == nil {
		return
	}
	if err := json.NewEncoder(w).Encode(payload); err != nil {
		slog.Error("failed to encode response body", "error", err)
	}
}

func NoContent(w http.ResponseWriter) { w.WriteHeader(http.StatusNoContent) }

type HandlerFunc func(http.ResponseWriter, *http.Request) error

func Handler(fn HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if err := fn(w, r); err != nil {
			WriteError(w, r, err)
		}
	}
}

func WriteError(w http.ResponseWriter, r *http.Request, err error) {
	var apiErr *APIError
	if !errors.As(err, &apiErr) {
		apiErr = Internal("An unexpected error occurred.").WithCause(err)
	}

	logger := slog.With(
		"method", r.Method,
		"path", r.URL.Path,
		"status", apiErr.Status,
		"code", string(apiErr.Code),
	)
	if apiErr.Status >= 500 {
		logger.Error("request failed", "error", apiErr.Error())
	} else {
		logger.Debug("request rejected", "error", apiErr.Error())
	}

	JSON(w, apiErr.Status, errorEnvelope{Error: apiErr})
}

const maxBodyBytes = 1 << 20

func DecodeJSON(w http.ResponseWriter, r *http.Request, dst any) error {
	if ct := r.Header.Get("Content-Type"); ct != "" {
		mediaType, _, err := mime.ParseMediaType(ct)
		if err != nil || mediaType != "application/json" {
			return BadRequest("Content-Type must be application/json.")
		}
	}

	r.Body = http.MaxBytesReader(w, r.Body, maxBodyBytes)
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()

	if err := decoder.Decode(dst); err != nil {
		var maxErr *http.MaxBytesError
		var syntaxErr *json.SyntaxError
		var typeErr *json.UnmarshalTypeError

		switch {
		case errors.As(err, &maxErr):
			return BadRequest("Request body must not exceed %d bytes.", maxBodyBytes)
		case errors.As(err, &syntaxErr):
			return BadRequest("Request body contains malformed JSON at position %d.", syntaxErr.Offset)
		case errors.As(err, &typeErr):
			return BadRequest("Field %q expects a %s value.", typeErr.Field, typeErr.Type)
		case errors.Is(err, io.EOF):
			return BadRequest("Request body must not be empty.")
		default:
			return BadRequest("Request body could not be parsed.").WithCause(err)
		}
	}

	if err := decoder.Decode(&struct{}{}); !errors.Is(err, io.EOF) {
		return BadRequest("Request body must contain exactly one JSON object.")
	}
	return nil
}

const (
	DefaultLimit = 20
	MaxLimit     = 100
)

func Pagination(q url.Values) (limit, offset int) {
	limit, offset = DefaultLimit, 0

	if raw := q.Get("limit"); raw != "" {
		if v, err := strconv.Atoi(raw); err == nil && v > 0 {
			limit = min(v, MaxLimit)
		}
	}
	if raw := q.Get("offset"); raw != "" {
		if v, err := strconv.Atoi(raw); err == nil && v > 0 {
			offset = v
		}
	}
	return limit, offset
}
