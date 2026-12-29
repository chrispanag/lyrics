package main

import (
	"errors"
	"net/url"
	"regexp"
	"sort"
	"strings"

	"github.com/christos/lyrics/backend/internal/store"
)

type record struct {
	SourceID    string            `json:"source_id,omitempty"`
	Title       string            `json:"title"`
	AltTitle    *string           `json:"alt_title,omitempty"`
	Lyrics      string            `json:"lyrics,omitempty"`
	Language    string            `json:"language,omitempty"`
	YouTubeURL  *string           `json:"youtube_url,omitempty"`
	ReleaseYear *int              `json:"release_year,omitempty"`
	Notes       *string           `json:"notes,omitempty"`
	Credits     []credit          `json:"credits,omitempty"`
	Genres      []string          `json:"genres,omitempty"`
	Recordings  []recordingRecord `json:"recordings,omitempty"`
}

type credit struct {
	Name     string `json:"name"`
	Role     string `json:"role"`
	Position *int   `json:"position,omitempty"`
}

type recordingRecord struct {
	Label       *string     `json:"label,omitempty"`
	YouTubeURL  *string     `json:"youtube_url,omitempty"`
	ReleaseYear *int        `json:"release_year,omitempty"`
	Notes       *string     `json:"notes,omitempty"`
	IsFirst     *bool       `json:"is_first,omitempty"`
	Performers  []performer `json:"performers,omitempty"`
}

type performer struct {
	Name     string `json:"name"`
	Position *int   `json:"position,omitempty"`
}

type song struct {
	sourceID   string
	title      string
	altTitle   *string
	lyrics     string
	language   string
	notes      *string
	credits    []resolvedCredit
	genres     []string
	recordings []resolvedRecording
}

type resolvedCredit struct {
	name     string
	role     store.CreditRole
	position int
}

type resolvedRecording struct {
	label          *string
	youTubeURL     *string
	youTubeVideoID *string
	releaseYear    *int
	notes          *string
	isFirst        bool
	position       int
	performers     []resolvedPerformer
}

type resolvedPerformer struct {
	name     string
	position int
}

const defaultLanguage = "el"

var languageAliases = map[string]string{
	"gr": "el", "gre": "el", "ell": "el", "greek": "el",
	"ελληνικα": "el", "ελληνικά": "el",
	"eng": "en", "english": "en", "αγγλικα": "en", "αγγλικά": "en",
}

var twoLetter = regexp.MustCompile(`^[a-z]{2}$`)

func normalizeLanguage(raw string) (code string, exact bool) {
	s := strings.ToLower(strings.TrimSpace(raw))
	if s == "" {
		return defaultLanguage, true
	}
	if mapped, ok := languageAliases[s]; ok {
		return mapped, true
	}
	if i := strings.IndexAny(s, "-_"); i > 0 {
		s = s[:i]
	}
	if twoLetter.MatchString(s) {
		return s, true
	}
	return defaultLanguage, false
}

type creditClass int

const (
	classComposer creditClass = iota
	classLyricist
	classPerformer
)

func (c creditClass) creditRole() store.CreditRole {
	if c == classLyricist {
		return store.CreditLyricist
	}
	return store.CreditComposer
}

var rawRoleAliases = map[string]creditClass{
	"artist":     classPerformer,
	"performer":  classPerformer,
	"singer":     classPerformer,
	"vocals":     classPerformer,
	"ερμηνευτής": classPerformer,
	"ερμηνεία":   classPerformer,
	"composer":   classComposer,
	"music":      classComposer,
	"μουσική":    classComposer,
	"συνθέτης":   classComposer,
	"songwriter": classLyricist,
	"lyricist":   classLyricist,
	"lyrics":     classLyricist,
	"writer":     classLyricist,
	"στίχοι":     classLyricist,
	"στιχουργός": classLyricist,
}

var roleAliases = func() map[string]creditClass {
	m := make(map[string]creditClass, len(rawRoleAliases))
	for k, v := range rawRoleAliases {
		m[foldKey(k)] = v
	}
	return m
}()

const fallbackRole = classPerformer

func normalizeRole(raw string) (creditClass, bool) {
	if strings.TrimSpace(raw) == "" {
		return fallbackRole, false
	}
	if r, ok := roleAliases[foldKey(raw)]; ok {
		return r, true
	}
	return fallbackRole, false
}

const (
	minReleaseYear = 1000
	maxReleaseYear = 2200
)

var youTubeIDPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{11}$`)

func youTubeVideoID(raw string) string {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return ""
	}
	if youTubeIDPattern.MatchString(raw) {
		return raw
	}

	u, err := url.Parse(raw)
	if err != nil {
		return ""
	}
	host := strings.TrimPrefix(strings.ToLower(u.Hostname()), "www.")

	var candidate string
	switch {
	case host == "youtu.be":
		candidate = strings.TrimPrefix(u.Path, "/")
	case strings.HasSuffix(host, "youtube.com"), strings.HasSuffix(host, "youtube-nocookie.com"):
		if v := u.Query().Get("v"); v != "" {
			candidate = v
		} else {
			parts := strings.Split(strings.Trim(u.Path, "/"), "/")
			if len(parts) >= 2 {
				switch parts[0] {
				case "embed", "v", "shorts", "live":
					candidate = parts[1]
				}
			}
		}
	default:
		return ""
	}

	if youTubeIDPattern.MatchString(candidate) {
		return candidate
	}
	return ""
}

func foldKey(s string) string {
	if k := store.Slugify(s); k != "" {
		return k
	}
	return strings.ToLower(strings.TrimSpace(s))
}

func slugFor(name string) string { return store.Slugify(name) }

func normalizeText(s string) string {
	s = strings.ReplaceAll(s, "\r\n", "\n")
	s = strings.ReplaceAll(s, "\r", "\n")
	return strings.TrimSpace(s)
}

func (r record) clean(w *warnings) (*song, error) {
	title := normalizeText(r.Title)
	if title == "" {
		return nil, errors.New("title is empty")
	}

	s := &song{
		sourceID: strings.TrimSpace(r.SourceID),
		title:    title,
		altTitle: optionalText(r.AltTitle),
		lyrics:   normalizeText(r.Lyrics),
		notes:    optionalText(r.Notes),
	}

	if s.altTitle != nil && foldKey(*s.altTitle) == foldKey(title) {
		s.altTitle = nil
	}

	lang, exact := normalizeLanguage(r.Language)
	if !exact {
		w.add("language %q not recognized, stored as %q", strings.TrimSpace(r.Language), lang)
	}
	s.language = lang

	credits, performers := cleanCredits(r.Credits, w)
	s.credits = credits
	s.genres = cleanGenres(r.Genres, w)
	s.recordings = r.cleanRecordings(performers, w)
	return s, nil
}

func (r record) cleanRecordings(performers []resolvedPerformer, w *warnings) []resolvedRecording {
	if len(r.Recordings) > 0 {
		if len(performers) > 0 {
			w.add("record carries both explicit recordings and %d performer credit(s); the credits were dropped",
				len(performers))
		}
		if strings.TrimSpace(derefOr(r.YouTubeURL)) != "" {
			w.add("record carries both explicit recordings and a record-level youtube_url; the link was dropped")
		}
		if r.ReleaseYear != nil {
			w.add("record carries both explicit recordings and a record-level release_year; the year was dropped")
		}
		out := make([]resolvedRecording, 0, len(r.Recordings))
		firstTaken := false
		for i, rec := range r.Recordings {
			cleaned := resolvedRecording{
				label:      optionalText(rec.Label),
				notes:      optionalText(rec.Notes),
				position:   i,
				performers: cleanPerformers(rec.Performers, w),
			}
			cleaned.youTubeURL, cleaned.youTubeVideoID = cleanVideo(rec.YouTubeURL, w)
			cleaned.releaseYear = cleanYear(rec.ReleaseYear, w)
			if rec.IsFirst != nil && *rec.IsFirst {
				if firstTaken {
					w.add("more than one recording marked as the first; kept the earliest such")
				} else {
					firstTaken = true
					cleaned.isFirst = true
				}
			}
			out = append(out, cleaned)
		}
		return out
	}

	link, videoID := cleanVideo(r.YouTubeURL, w)
	year := cleanYear(r.ReleaseYear, w)
	if len(performers) == 0 && link == nil && year == nil {
		return nil
	}
	return []resolvedRecording{{
		youTubeURL:     link,
		youTubeVideoID: videoID,
		releaseYear:    year,
		isFirst:        true,
		performers:     performers,
	}}
}

func cleanVideo(raw *string, w *warnings) (link, videoID *string) {
	trimmed := strings.TrimSpace(derefOr(raw))
	if trimmed == "" {
		return nil, nil
	}
	link = &trimmed
	if id := youTubeVideoID(trimmed); id != "" {
		videoID = &id
	} else {
		w.add("youtube_url %q yields no video id", trimmed)
	}
	return link, videoID
}

func cleanYear(year *int, w *warnings) *int {
	if year == nil {
		return nil
	}
	if y := *year; y >= minReleaseYear && y <= maxReleaseYear {
		return &y
	}
	w.add("release_year %d outside %d-%d, stored as NULL", *year, minReleaseYear, maxReleaseYear)
	return nil
}

func cleanPerformers(in []performer, w *warnings) []resolvedPerformer {
	seen := make(map[string]bool, len(in))
	out := make([]resolvedPerformer, 0, len(in))

	for _, p := range in {
		name := normalizeText(p.Name)
		if name == "" {
			w.add("performer with a blank name dropped")
			continue
		}
		key := foldKey(name)
		if seen[key] {
			continue
		}
		seen[key] = true

		pos := len(out)
		if p.Position != nil && *p.Position >= 0 {
			pos = *p.Position
		}
		out = append(out, resolvedPerformer{name: name, position: pos})
	}
	return out
}

func cleanCredits(in []credit, w *warnings) ([]resolvedCredit, []resolvedPerformer) {
	seen := make(map[string]bool, len(in))
	perRole := make(map[store.CreditRole]int, 2)
	credits := make([]resolvedCredit, 0, len(in))
	var performers []performer

	for _, c := range in {
		name := normalizeText(c.Name)
		if name == "" {
			w.add("credit with a blank name dropped (role %q)", strings.TrimSpace(c.Role))
			continue
		}
		class, known := normalizeRole(c.Role)
		if !known {
			w.add("credit role %q not recognized, treated as a performer", strings.TrimSpace(c.Role))
		}

		if class == classPerformer {
			performers = append(performers, performer{Name: name, Position: c.Position})
			continue
		}

		role := class.creditRole()
		key := foldKey(name) + "\x00" + string(role)
		if seen[key] {
			continue
		}
		seen[key] = true

		pos := perRole[role]
		if c.Position != nil && *c.Position >= 0 {
			pos = *c.Position
		}
		perRole[role]++

		credits = append(credits, resolvedCredit{name: name, role: role, position: pos})
	}
	return credits, cleanPerformers(performers, w)
}

func cleanGenres(in []string, w *warnings) []string {
	seen := make(map[string]bool, len(in))
	out := make([]string, 0, len(in))

	for _, raw := range in {
		name := normalizeText(raw)
		if name == "" {
			continue
		}
		slug := store.Slugify(name)
		if slug == "" {
			w.add("genre %q yields no usable slug, association dropped", name)
			continue
		}
		if seen[slug] {
			continue
		}
		seen[slug] = true
		out = append(out, name)
	}
	return out
}

func fingerprint(title string, creditNames []string) string {
	folded := make([]string, 0, len(creditNames))
	seen := make(map[string]bool, len(creditNames))
	for _, n := range creditNames {
		k := foldKey(n)
		if k != "" && !seen[k] {
			seen[k] = true
			folded = append(folded, k)
		}
	}
	sort.Strings(folded)
	return foldKey(title) + "\x1f" + strings.Join(folded, "|")
}

func (s *song) fingerprint() string {
	names := make([]string, 0, len(s.credits))
	for _, c := range s.credits {
		names = append(names, c.name)
	}
	for _, r := range s.recordings {
		for _, p := range r.performers {
			names = append(names, p.name)
		}
	}
	return fingerprint(s.title, names)
}

func optionalText(p *string) *string {
	s := normalizeText(derefOr(p))
	if s == "" {
		return nil
	}
	return &s
}

func derefOr(p *string) string {
	if p == nil {
		return ""
	}
	return *p
}
