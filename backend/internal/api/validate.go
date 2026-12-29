package api

import (
	"net/mail"
	"net/url"
	"regexp"
	"strings"
	"unicode/utf8"
)

const (
	maxTitleLen       = 300
	maxNameLen        = 200
	maxLabelLen       = 200
	maxLyricsLen      = 100_000
	maxNotesLen       = 5_000
	maxDescriptionLen = 1_000
	minPasswordLen    = 8
	maxPasswordLen    = 256

	maxCredits     = 64
	maxPerformers  = 64
	maxRecordings  = 16
	maxGenreRefs   = 32
	maxReorderRefs = 2_000
)

type validationErrors map[string]string

func (v validationErrors) add(field, message string) { v[field] = message }
func (v validationErrors) empty() bool               { return len(v) == 0 }

func normalizeEmail(email string) string {
	return strings.ToLower(strings.TrimSpace(email))
}

func validEmail(email string) bool {
	email = strings.TrimSpace(email)
	if email == "" || len(email) > 320 || strings.ContainsAny(email, " \t\r\n") {
		return false
	}
	addr, err := mail.ParseAddress(email)
	return err == nil && addr.Address == email
}

func validatePassword(password string) string {
	switch {
	case utf8.RuneCountInString(password) < minPasswordLen:
		return "Password must be at least 8 characters."
	case utf8.RuneCountInString(password) > maxPasswordLen:
		return "Password is too long."
	default:
		return ""
	}
}

var youTubeIDPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{11}$`)

func parseYouTubeURL(raw string) (videoID string, ok bool) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return "", false
	}
	if youTubeIDPattern.MatchString(raw) {
		return raw, true
	}

	if !strings.Contains(raw, "//") {
		raw = "https://" + raw
	}

	u, err := url.Parse(raw)
	if err != nil {
		return "", false
	}

	host := strings.TrimPrefix(strings.ToLower(u.Hostname()), "www.")
	switch host {
	case "youtu.be":
		id := strings.Trim(u.Path, "/")
		if youTubeIDPattern.MatchString(id) {
			return id, true
		}
	case "youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com":
		if id := u.Query().Get("v"); youTubeIDPattern.MatchString(id) {
			return id, true
		}
		parts := strings.Split(strings.Trim(u.Path, "/"), "/")
		if len(parts) == 2 {
			switch parts[0] {
			case "embed", "v", "shorts", "live":
				if youTubeIDPattern.MatchString(parts[1]) {
					return parts[1], true
				}
			}
		}
	}
	return "", false
}

var languagePattern = regexp.MustCompile(`^[a-z]{2}$`)

func trimmedPtr(s *string) *string {
	if s == nil {
		return nil
	}
	trimmed := strings.TrimSpace(*s)
	if trimmed == "" {
		return nil
	}
	return &trimmed
}
