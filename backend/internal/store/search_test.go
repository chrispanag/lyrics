package store

import "testing"

func TestBuildTSQuery(t *testing.T) {
	tests := []struct {
		name  string
		input string
		want  string
	}{
		{"empty", "", ""},
		{"whitespace only", "   \t\n ", ""},
		{"single term", "θαλασσα", `'θαλασσα':*`},
		{"two terms", "αγαπη μου", `'αγαπη':* & 'μου':*`},
		{"collapses repeated spaces", "a    b", `'a':* & 'b':*`},
		{"keeps accents for the SQL side to normalize", "Θάλασσα", `'Θάλασσα':*`},

		{"tsquery operators are inert", "a&b|c!d", `'a&b|c!d':*`},
		{"parentheses are inert", "(a)", `'(a)':*`},
		{"phrase operator is inert", "a<->b", `'a<->b':*`},

		{"single quote is escaped", "don't", `'don''t':*`},

		{"trailing backslash is escaped", `a\`, `'a\\':*`},
		{"embedded backslash is escaped", `AC\DC`, `'AC\\DC':*`},
		{"backslash and quote together", `a\'b`, `'a\\''b':*`},
		{"quote injection attempt", `x' | 'y`, `'x''':* & '''y':*`},

		{"punctuation-only term dropped", "αγαπη ...", `'αγαπη':*`},
		{"all terms unusable", "... ---", ""},

		{"capital sigma before punctuation", "ΦΩΣ! μου", "('ΦΩΣ!':* | 'ΦΩς!':*) & 'μου':*"},
		{"typed sigma still permits prefixes", "φωσ", "('φωσ':* | 'φως':*)"},
		{"final sigma accepts uppercase source words", "φως", "('φως':* | 'φωσ')"},
		{"digits are searchable", "1960", `'1960':*`},
		{"mixed scripts", "rock ρεμπετικο", `'rock':* & 'ρεμπετικο':*`},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := BuildTSQuery(tt.input); got != tt.want {
				t.Errorf("BuildTSQuery(%q)\n got: %q\nwant: %q", tt.input, got, tt.want)
			}
		})
	}
}

func TestSlugify(t *testing.T) {
	tests := []struct {
		name  string
		input string
		want  string
	}{
		{"ascii", "Rock", "rock"},
		{"spaces become dashes", "Classic Rock", "classic-rock"},
		{"accents folded", "Café Music", "cafe-music"},
		{"punctuation collapses", "Rock & Roll!", "rock-roll"},
		{"leading and trailing trimmed", "  --Rock--  ", "rock"},

		{"greek transliterated", "Έντεχνο", "entechno"},
		{"greek two words", "Λαϊκό Τραγούδι", "laiko-tragoydi"},
		{"greek final sigma", "Ρεμπέτικος", "rempetikos"},

		{"mixed scripts", "Greek Ρεμπέτικο", "greek-rempetiko"},
		{"digits preserved", "Rock 1960", "rock-1960"},
		{"no usable characters", "!!!", ""},
		{"empty", "", ""},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := Slugify(tt.input); got != tt.want {
				t.Errorf("Slugify(%q) = %q, want %q", tt.input, got, tt.want)
			}
		})
	}
}

func TestRoleAtLeast(t *testing.T) {
	tests := []struct {
		have Role
		want Role
		ok   bool
	}{
		{RoleAdmin, RoleAdmin, true},
		{RoleAdmin, RoleContributor, true},
		{RoleAdmin, RoleUser, true},
		{RoleContributor, RoleContributor, true},
		{RoleContributor, RoleUser, true},
		{RoleContributor, RoleAdmin, false},
		{RoleUser, RoleUser, true},
		{RoleUser, RoleContributor, false},
		{RoleUser, RoleAdmin, false},

		{"", RoleUser, false},
		{"", "", false},
		{"superuser", RoleUser, false},
	}

	for _, tt := range tests {
		if got := tt.have.AtLeast(tt.want); got != tt.ok {
			t.Errorf("Role(%q).AtLeast(%q) = %v, want %v", tt.have, tt.want, got, tt.ok)
		}
	}
}

func TestOneEdit(t *testing.T) {
	for _, tc := range []struct {
		a, b string
		want bool
	}{
		{"nik", "nick", true},
		{"arms", "armz", true},
		{"hord", "cord", true},
		{"thalas", "thalasa", true},
		{"secret", "secert", true},
		{"chord", "chord", false},
		{"night", "thing", false},
		{"abcd", "bcda", false},
		{"abc", "abcde", false},
	} {
		if oneEdit(tc.a, tc.b) != tc.want || oneEdit(tc.b, tc.a) != tc.want {
			t.Errorf("oneEdit(%q,%q) should be %t in both directions", tc.a, tc.b, tc.want)
		}
	}
}
