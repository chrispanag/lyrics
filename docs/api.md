# API

The [OpenAPI contract](../contracts/openapi.json) covers the minimum public song detail response.

All routes are under `/api/v1`. Errors use
`{"error": {"code", "message", "details"}}`; collections use
`{"data": [...], "meta": {"total", "limit", "offset"}}`.

Every public collection — browse, search, and a list’s songs —
omits `lyrics`: no such view renders the body, and it outweighs the rest of a
page several times over. A search hit carries a highlighted `snippet` instead.
`GET /songs/{id}` and the create/update responses include it. The field is
absent rather than empty, so a song with no lyrics recorded stays
distinguishable from one whose body simply was not asked for.

For catalog rows and quick search, `GET /songs?view=card` returns the same
ordering, filters and pagination with a compact display payload. Each row has
`id`, `slug`, `title`, `language`, `release_year`, `byline` and `genres` (id,
slug and name), plus a search snippet when available. The byline starts with
the first recording's performers and includes each name once. Search cards
can also return `matched_title` (boolean), `matched_alt_title` (text) and
`matched_credits` (names from any recording or work credit). When a matched
name appears in the byline, `remaining_byline` contains the other names
or an empty string if all matched. A card omits the excerpt when the query
matches only metadata. Omit `view` to get the full summary with recordings,
credits and popularity.

The first unfiltered card search page may also include a top-level `artist`
with `id`, `slug`, `name` and `song_count`. This counts distinct songs the
artist wrote or performed on any recording, independently of `meta.total`.
The link requires an exact name or a unique credited prefix match across
the query. It skips queries with fewer than three letters or digits, pure
numbers and more than six words. A nickname may find an artist even if the
song list is empty.

A song is addressed by its **slug** — `/songs/to-tragoydi-tis-agapis` — and every
path segment naming a song accepts either that or the UUID, which is what links
shared before slugs existed carry. That is `GET`, `PATCH` and `DELETE` on
`/songs/{id}`, plus `/songs/{id}/lists` and the `{songID}` a list holds; the
`{id}` of a list, a person or a genre is a UUID and only a UUID. The slug is
derived from the title when the song is created and never recomputed, so
correcting a title cannot move a bookmarked URL; it is read-only, absent from
every write shape, and a payload naming it is refused along with any other
unknown field.

Every other relation is on every read, `recordings` included. A song has 0..n of
them — one performance each, with its own performers, YouTube link, year, label
and notes — and they arrive **already ordered, first recording first** (marked
first, else the earliest year, else position). Clients read `recordings[0]`
rather than re-deriving that.

The song's own `youtube_url`, `youtube_video_id` and `release_year` are
read-only copies of that first recording's, maintained by trigger. They are what
the year filters and sorting below read, and they are **not writable**: a
create or update carries its link and year inside `recordings`, and a payload
naming them at the top level is a 400 rather than a silently ignored field.
Credits are authorship only — `composer` and `lyricist` — since performing
belongs to a recording.

When editing, send the original `updated_at` timestamp unchanged as
`expected_updated_at` in `PATCH /songs/{id}`. The API returns 409 if the song
has changed. Keep the draft and reconcile it with a fresh read before retrying.
Older clients may omit the timestamp. A PATCH leaves omitted collections
untouched, while `[]` clears them. Recordings with tied positions follow their
input order. New names in credits and performances commit with the song.
A missing genre returns 422 with a `genre_ids` field error.

`POST /lists/{id}/reorder` accepts either an ordered `song_ids` array of up to
2,000 UUIDs or a single move such as `{"song_id":"<uuid>","before_id":"<uuid>"}`.
A null or omitted `before_id` moves the song to the end. Use single moves
for longer lists. Each song named must belong to that list.

Every song carries a `popularity` object: `anonymous_clicks`,
`authenticated_clicks`, `list_adds`, `list_users` and `score`. A click is an
opening of the song page, recorded by `POST /songs/{id}/clicks` with
`{"visitor_id": "<uuid>"}`. The response is the song's `popularity` after the
call. A signed-in caller counts as an authenticated
click and the visitor id is ignored; a guest must send one, which the browser
keeps so a refresh is not a second opening. The same actor opening the same
song again within 30 minutes counts once. `list_adds` is how many times the
song has been placed in a list (removing it does not take that back, and
putting it back counts again) and `list_users` is how many people currently
have it in at least one of their lists. `sort=popularity` orders by

```
anonymous_clicks + authenticated_clicks + 3 * list_adds + 10 * list_users
```

then by title. A song nobody has opened or saved sorts as zero.

```
GET    /health
GET    /songs            ?q=&person=&performer=&composer=&lyricist=&genre_slug=
                          &language=&year_from=&year_to=&sort=&limit=&offset=&view=card
                          sort: relevance | title | newest | oldest | popularity
                          (?artist= is kept as an alias of ?performer=; both
                           at once is a 400)
GET    /song-addresses   ?cursor=start   sitemap batches of up to 1000 addresses in ID order.
                                         Response {data,next}. Pass next as cursor until
                                         it is empty. No count, limit or offset in this mode.
GET    /song-addresses   ?limit=&offset= slug and updated_at only, oldest first
GET    /songs/{id}                       by slug or by uuid
POST   /songs/{id}/clicks                record one opening; guest or signed in
GET    /people           ?q=&role=
       directory=1 with no q             credited names only, in Greek alphabetical order.
                                         letters gives ordered {letter,count} groups across pages.
GET    /credited-people  ?limit=&offset= the id of every person on at least one
                                         song, oldest first (the sitemap's walk)
GET    /genres
GET    /genres/{id}/description
GET    /lists/{id}                       public lists, or your own
GET    /public-lists     ?limit=&offset= every public list's id and updated_at,
                                         oldest first (the sitemap's walk)
GET    /users/{id}/avatar                a profile picture; 404 when there is none
POST   /auth/register

GET    /me                               ┐ signed in, address not yet verified
POST   /auth/verify-email                ┘ (no body; reads the step-up grant)

PATCH  /me                               ┐
POST   /me/avatar        (image bytes)   │
DELETE /me/avatar        (no body)       │
GET    /users/{owner}/notes              │ personal notes with song titles and slugs
PUT    /users/{owner}/notes/{id}         │ { "body": "…" } up to 12,000 characters
DELETE /users/{owner}/notes/{id}         │
POST   /offline-songs                    │ verified owner only. Supply 1–50 distinct song_ids from the manifest.
                                         │ Returns owner_id and unordered songs including lyrics. Missing
                                         │ membership rejects the whole batch with 404.
GET    /offline-lists                    │ verified owner only. Returns owner_id and lists with id, name,
                                         │ ordered songs (id, updated_at, credit names in credits).
GET    /lists                            │ signed in, address verified
POST   /lists                            │
PATCH  /lists/{id}                       │
DELETE /lists/{id}                       │
POST   /lists/{id}/copy  (public or own) │
PUT    /lists/{id}/songs/{songID}        │
DELETE /lists/{id}/songs/{songID}        │
POST   /lists/{id}/reorder               │
GET    /songs/{id}/lists                 ┘

POST   /songs                            ┐
PATCH  /songs/{id}   (own songs)         │ contributor
POST   /people                           │
POST   /genres                           ┘

PATCH  /songs/{id}   (any)               ┐
DELETE /songs/{id}                       │
PATCH  /people/{id}  DELETE /people/{id} │ admin
PATCH  /genres/{id}  DELETE /genres/{id} │
GET    /admin/users                      │
PATCH  /admin/users/{id}/role            │
DELETE /admin/users/{id}                 ┘
```

A profile picture is read without authentication and written only by its owner.
It has to be: an `<img>` carries no `Authorization` header, so a picture behind
authentication would not load for the person it belongs to. Both writes answer
with the updated user; the upload takes raw image bytes, not a JSON field, and
is capped at 1 MB — the API center-crops whatever arrives to a square, shrinks
that square to 256px if it is larger, and re-encodes it as JPEG, which is also
what strips the EXIF metadata a phone photo carries, so every stored picture is
a small square whichever client wrote it. `GET` serves it with an `ETag` and
five minutes of `Cache-Control`. The app appends the picture's
`avatar_updated_at` to the URL, so a *replacement* is a new address and appears
at once — but a removal has no new version to point anyone at and nothing that
recalls the old one, which is what the window is sized for: it is how long a
removed picture may still be served to everybody else. The `ETag` is what keeps
that cheap, a revalidation being a 304 rather than another copy of the image.

Try it without signing in:

```bash
curl 'localhost:8080/api/v1/songs?q=θάλασσα'      # accented
curl 'localhost:8080/api/v1/songs?q=θαλασσα'      # unaccented — same results
curl 'localhost:8080/api/v1/songs?q=Θεοδορακης'   # misspelled artist — still matches
```
