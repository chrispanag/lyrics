package store

import (
	"time"

	"github.com/google/uuid"
)

type Role string

const (
	RoleUser        Role = "user"
	RoleContributor Role = "contributor"
	RoleAdmin       Role = "admin"
)

func (r Role) rank() int {
	switch r {
	case RoleUser:
		return 1
	case RoleContributor:
		return 2
	case RoleAdmin:
		return 3
	default:
		return 0
	}
}

func (r Role) AtLeast(other Role) bool { return r.rank() >= other.rank() && r.rank() > 0 }

func (r Role) Valid() bool { return r.rank() > 0 }

type CreditRole string

const (
	CreditComposer CreditRole = "composer"
	CreditLyricist CreditRole = "lyricist"
)

func (c CreditRole) Valid() bool {
	switch c {
	case CreditComposer, CreditLyricist:
		return true
	default:
		return false
	}
}

type User struct {
	ID              uuid.UUID  `json:"id"`
	PreludeUserID   string     `json:"-"`
	Email           string     `json:"email"`
	DisplayName     *string    `json:"display_name"`
	Role            Role       `json:"role"`
	EmailVerifiedAt *time.Time `json:"email_verified_at"`
	AvatarUpdatedAt *time.Time `json:"avatar_updated_at"`
	CreatedAt       time.Time  `json:"created_at"`
	UpdatedAt       time.Time  `json:"updated_at"`
}

func (u User) EmailVerified() bool { return u.EmailVerifiedAt != nil }

type Avatar struct {
	ContentType string
	Image       []byte
	UpdatedAt   time.Time
}

type ArtistProfile struct {
	Bio       string   `json:"bio,omitempty"`
	Nicknames []string `json:"nicknames,omitempty"`
	BirthDate string   `json:"birth_date,omitempty"`
	DeathDate string   `json:"death_date,omitempty"`
}

type Person struct {
	RoleSongCount int `json:"role_song_count,omitempty"`
	ArtistProfile
	PhotoUpdatedAt *time.Time `json:"photo_updated_at,omitempty"`
	Slug           string     `json:"slug"`
	ID             uuid.UUID  `json:"id"`
	Name           string     `json:"name"`
	SongCount      int        `json:"song_count,omitempty"`
	CreatedAt      time.Time  `json:"created_at"`
	UpdatedAt      time.Time  `json:"updated_at"`
}

type Genre struct {
	ID        uuid.UUID `json:"id"`
	Name      string    `json:"name"`
	Slug      string    `json:"slug"`
	SongCount int       `json:"song_count,omitempty"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

type Credit struct {
	PersonSlug string     `json:"person_slug,omitempty"`
	PersonID   uuid.UUID  `json:"person_id"`
	Name       string     `json:"name"`
	Role       CreditRole `json:"role"`
	Position   int        `json:"position"`
}

type RecordingPerformer struct {
	PersonSlug string    `json:"person_slug,omitempty"`
	PersonID   uuid.UUID `json:"person_id"`
	Name       string    `json:"name"`
	Position   int       `json:"position"`
}

type Recording struct {
	ID             uuid.UUID            `json:"id"`
	Label          *string              `json:"label"`
	YouTubeURL     *string              `json:"youtube_url"`
	YouTubeVideoID *string              `json:"youtube_video_id"`
	ReleaseYear    *int                 `json:"release_year"`
	Notes          *string              `json:"notes"`
	IsFirst        bool                 `json:"is_first"`
	Position       int                  `json:"position"`
	Performers     []RecordingPerformer `json:"performers"`
}

type Song struct {
	ID             uuid.UUID   `json:"id"`
	Title          string      `json:"title"`
	Slug           string      `json:"slug"`
	AltTitle       *string     `json:"alt_title"`
	Lyrics         *string     `json:"lyrics,omitempty"`
	Language       string      `json:"language"`
	YouTubeURL     *string     `json:"youtube_url"`
	YouTubeVideoID *string     `json:"youtube_video_id"`
	ReleaseYear    *int        `json:"release_year"`
	Notes          *string     `json:"notes"`
	Credits        []Credit    `json:"credits"`
	Genres         []Genre     `json:"genres"`
	Recordings     []Recording `json:"recordings"`
	CreatedBy      *uuid.UUID  `json:"created_by"`
	UpdatedBy      *uuid.UUID  `json:"updated_by"`
	CreatedAt      time.Time   `json:"created_at"`
	UpdatedAt      time.Time   `json:"updated_at"`

	cardMatch CardMatch

	Snippet *string  `json:"snippet,omitempty"`
	Score   *float64 `json:"score,omitempty"`

	Popularity SongPopularity `json:"popularity"`
}

type SongPopularity struct {
	AnonymousClicks     int `json:"anonymous_clicks"`
	AuthenticatedClicks int `json:"authenticated_clicks"`
	ListAdds            int `json:"list_adds"`
	ListUsers           int `json:"list_users"`
	Score               int `json:"score"`
}

type List struct {
	ID          uuid.UUID `json:"id"`
	OwnerID     uuid.UUID `json:"owner_id"`
	Name        string    `json:"name"`
	Description *string   `json:"description"`
	IsPublic    bool      `json:"is_public"`
	IsDefault   bool      `json:"is_default"`
	ItemCount   int       `json:"item_count"`
	CreatedAt   time.Time `json:"created_at"`
	UpdatedAt   time.Time `json:"updated_at"`

	Songs []Song `json:"songs,omitempty"`
}

type PublicList struct {
	ID        uuid.UUID `json:"id"`
	UpdatedAt time.Time `json:"updated_at"`
}

type CreditedPerson struct {
	Slug string    `json:"slug"`
	ID   uuid.UUID `json:"id"`
}

type SongAddress struct {
	Slug      string    `json:"slug"`
	UpdatedAt time.Time `json:"updated_at"`
}
