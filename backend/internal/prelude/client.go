package prelude

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

var (
	ErrDuplicateIdentifier = errors.New("identifier already in use")
	ErrWeakPassword        = errors.New("password does not meet requirements")
	ErrUpstream            = errors.New("prelude api error")
)

type Client interface {
	CreateUser(ctx context.Context, email string, profile *Profile) (userID string, err error)
	SetPassword(ctx context.Context, userID, password string) error
	DeleteUser(ctx context.Context, userID string) error
}

type Profile struct {
	FirstName string `json:"first_name,omitempty"`
	LastName  string `json:"last_name,omitempty"`
}

type HTTPClient struct {
	baseURL string
	appID   string
	apiKey  string
	http    *http.Client
}

func New(baseURL, appID, apiKey string) *HTTPClient {
	return &HTTPClient{
		baseURL: baseURL,
		appID:   appID,
		apiKey:  apiKey,
		http: &http.Client{
			Timeout: 10 * time.Second,
		},
	}
}

type identifier struct {
	Type  string `json:"type"`
	Value string `json:"value"`
}

type createUserRequest struct {
	Identifiers []identifier `json:"identifiers"`
	Profile     *Profile     `json:"profile,omitempty"`
}

type createUserResponse struct {
	ID string `json:"id"`
}

type apiError struct {
	Code    string `json:"code"`
	Message string `json:"message"`
	Detail  string `json:"detail"`
}

func (c *HTTPClient) CreateUser(ctx context.Context, email string, profile *Profile) (string, error) {
	body := createUserRequest{
		Identifiers: []identifier{{Type: "email_address", Value: email}},
		Profile:     profile,
	}

	var out createUserResponse
	err := c.do(ctx, http.MethodPost,
		fmt.Sprintf("/v2/session/apps/%s/users", url.PathEscape(c.appID)), body, &out)
	if err != nil {
		return "", err
	}
	if out.ID == "" {
		return "", fmt.Errorf("%w: create user returned no id", ErrUpstream)
	}
	return out.ID, nil
}

func (c *HTTPClient) SetPassword(ctx context.Context, userID, password string) error {
	body := struct {
		Password string `json:"password"`
	}{Password: password}

	return c.do(ctx, http.MethodPut,
		fmt.Sprintf("/v2/session/apps/%s/users/%s/password",
			url.PathEscape(c.appID), url.PathEscape(userID)), body, nil)
}

func (c *HTTPClient) DeleteUser(ctx context.Context, userID string) error {
	return c.do(ctx, http.MethodDelete,
		fmt.Sprintf("/v2/session/apps/%s/users/%s",
			url.PathEscape(c.appID), url.PathEscape(userID)), nil, nil)
}

const maxErrorBody = 8 << 10

func (c *HTTPClient) do(ctx context.Context, method, path string, in, out any) error {
	var reader io.Reader
	if in != nil {
		payload, err := json.Marshal(in)
		if err != nil {
			return fmt.Errorf("marshal request: %w", err)
		}
		reader = bytes.NewReader(payload)
	}

	req, err := http.NewRequestWithContext(ctx, method, c.baseURL+path, reader)
	if err != nil {
		return fmt.Errorf("build request: %w", err)
	}
	req.Header.Set("Authorization", "Bearer "+c.apiKey)
	req.Header.Set("Accept", "application/json")
	if in != nil {
		req.Header.Set("Content-Type", "application/json")
	}

	resp, err := c.http.Do(req)
	if err != nil {
		return fmt.Errorf("%w: %w", ErrUpstream, err)
	}
	defer func() {
		_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, maxErrorBody))
		_ = resp.Body.Close()
	}()

	if resp.StatusCode >= 400 {
		return c.classify(resp)
	}
	if out == nil {
		return nil
	}
	if err := json.NewDecoder(resp.Body).Decode(out); err != nil {
		return fmt.Errorf("%w: decode response: %w", ErrUpstream, err)
	}
	return nil
}

type Error struct {
	Kind   error
	Detail string
	Status int
}

func (e *Error) Error() string {
	if e.Detail == "" {
		return e.Kind.Error()
	}
	return e.Kind.Error() + ": " + e.Detail
}

func (e *Error) Unwrap() error { return e.Kind }

func (c *HTTPClient) classify(resp *http.Response) error {
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, maxErrorBody))

	var body apiError
	_ = json.Unmarshal(raw, &body)

	detail := body.Message
	if detail == "" {
		detail = body.Detail
	}

	switch resp.StatusCode {
	case http.StatusConflict:
		return &Error{Kind: ErrDuplicateIdentifier, Detail: detail, Status: resp.StatusCode}
	case http.StatusBadRequest, http.StatusUnprocessableEntity:
		if containsAny(detail+body.Code+string(raw), "already", "duplicate", "exists", "taken") {
			return &Error{Kind: ErrDuplicateIdentifier, Detail: detail, Status: resp.StatusCode}
		}
		if containsAny(detail+body.Code+string(raw), "password", "compliance", "compliancy", "weak") {
			return &Error{Kind: ErrWeakPassword, Detail: detail, Status: resp.StatusCode}
		}
		return fmt.Errorf("%w: %s (status %d)", ErrUpstream, orRaw(detail, raw), resp.StatusCode)
	default:
		return fmt.Errorf("%w: %s (status %d)", ErrUpstream, orRaw(detail, raw), resp.StatusCode)
	}
}

func orRaw(detail string, raw []byte) string {
	if detail != "" {
		return detail
	}
	return string(raw)
}

func containsAny(haystack string, needles ...string) bool {
	lower := strings.ToLower(haystack)
	for _, n := range needles {
		if strings.Contains(lower, n) {
			return true
		}
	}
	return false
}
