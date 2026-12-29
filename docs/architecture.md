# Architecture

```
Browser ──── loginWithPassword / refresh ────► auth.songfolio.live
   │  ▲                                         (Prelude, custom domain)
   │  └── document ─── Next.js (server.mjs) ── serves /, no session of its own
   │  Authorization: Bearer <access token>
   ▼
 Go API ──── verify JWT against JWKS ───────► same domain
   │    └─── create user, set password ─────► api.prelude.dev  (Management API)
   ▼
PostgreSQL   users · songs · people · genres · lists
```

The Next server hands over the document and nothing else: the session belongs
to the browser, where the Prelude SDK owns it, and every API call goes from the
browser to the Go API with a token the Next process never sees. That is why
authentication is unaffected by the frontend having a server at all — and it is
the constraint any server-rendering work has to be designed around, since a
server-rendered page cannot know who is asking.

**Registration goes through our backend.** The browser SDK can log a user in
but cannot sign one up — creating a user is a Management API call needing the
API key. `POST /api/v1/auth/register` makes two upstream calls, and deletes the
account if the second fails: a user created without a password can neither sign
in nor register again, permanently burning that address.

**Roles live in this database, not in the token.** Prelude supports custom
claims, but baking a role into a JWT means a promotion does not take effect
until the token refreshes. Here it applies on the very next request.

**Email verification runs server-side, and its outcome lives here too.**
Registration signs the user in and emails them a six-digit code; until they
enter it, the API answers every authenticated route with 403 except `GET /me`
and the two verification endpoints, and the app holds them on the verification
screen. The code is sent and checked by the Go API calling the same session
endpoints the browser SDK would (`POST /v1/session/otp`, then
`/v1/session/otp/check`) — a browser-side check could only be reported back as
the client's own word for it, since an access token carries no claim saying how
its session was established. The `X-Verification-Token` those calls turn on
never leaves the server: it is the credential the code is submitted with.

### Search

The corpus mixes Greek and English, which rules out a stemmed configuration —
running a Greek line through the English Snowball stemmer produces garbage, and
vice versa. Instead:

| Layer | Purpose |
|---|---|
| `app_norm()` | Lowercase + strip diacritics. Backs the stored vector, the parsed query, and every trigram index, so both sides of a comparison normalize identically. |
| `app_simple` | Text search configuration that unaccents at dictionary level, so `ts_headline` can highlight accented source text. |
| Weighted `tsvector` | Title **A**, alt title and credits **B**, genres **C**, lyrics **D** — a title hit scores ten times a lyrics-body hit. |
| Prefix matching | Every term gets `:*`. With no stemmer this is the only recall mechanism for an inflected language: it is what connects a search for `θαλασσα` to the lyric `θάλασσας`. |
| `search_words` | A vocabulary of original spellings from the song vectors. An indexed phonetic key connects Greek and Greeklish. A second index finds words within one edit, including adjacent transpositions. |

Greeklish prefixes work from the first keystroke. For example, `f`, `fr`,
`fra` and `frag` all find Φραγκοσυριανή. Search groups matching Greek
spellings by prefix so a crowded vocabulary cannot hide a title. It also
checks unfinished letter pairs, keeping Φεγγάρι visible through `fe`, `feg`
and `fegg`. For a single Greeklish word, spelling corrections stay out of
the results while a Greek prefix matches a song within the active filters.

Song search expands each word separately. For example, `tsitsanis kiriaki`
can match a composer and a title, and `secret cord` can highlight “secret
chord” in the original lyrics. A Latin word of four or more letters also gets
a Greek keyboard reading (`ualassa` → `θαλασσα`). Exact titles and alternate
titles lead the ranking. In relevance order an exact main title takes
priority over the combined score, including bonuses for hits across fields.
Search accepts both Greek sigma endings in the query and highlights the
original spelling, including in longer pasted verses. Title prefixes, other
title matches and credits get priority over repeated words in the lyrics.
Spelling and proximity break ties within those groups.

Artist autocomplete also accepts word prefixes in a display name, a profile
nickname or the Latin slug. For example, `τσι`, `ΤΣΙΤΣΑΝΗΣ` and `tsitsanis`
can all find Βασίλης Τσιτσάνης. Each nickname is searched separately.
Direct matches rank ahead of trigram suggestions.

In quick search, Enter opens the catalog for the typed query. Use the arrow
keys and Enter to open a specific song. A failed search can be retried in
place.

Queries of up to 12 words get spelling alternatives. A one-word typo only
matches titles and credits. Longer pasted passages use the original full-text
query. The catalog and quick search rank complete and partial matches together
before pagination, with the same filters and explicit sort options.

| Distinct words | Minimum matching words |
|---|---|
| 1–2 | All |
| 3–5 | All but one |
| 6–12 | At least 75%, rounded up |

Partial matches need at least two distinct clues of four or more characters
that contain letters and match without a typo guess. Greeklish counts. A word
and its shorter prefix cannot provide both clues. Keyboard and Greeklish
variants matching the same word also count as one clue for this check.
For example, a remembered singer, a title word and a lyric can still find
the song when the fourth word is wrong.

Search uses the existing vector index to count songs matching each substantial
clue across the catalog. Missing a rare word costs more than missing a common
one, and repeating a chorus doesn't inflate the document count. Independent
matches across titles, recording performers, writers and lyrics earn a bonus.
A performer on any recording counts, even when another artist recorded the
song first. The same clue can earn credit for just one field.

#### Lyric lines, verses and choruses

Migration 000021 builds `song_lyric_passages` for existing songs. A trigger
refreshes just the affected song on insert or a change to its lyrics. Blank
lines and section headings separate verses. Each line and each multi-line
verse keeps its original text, one-based source line numbers and a search
vector. A single line also serves as its own verse.

The song index finds candidates first. When two or more clues match lyrics,
the best passage determines proximity before pagination, even if a clue was
wrong or another matched the artist. For queries of 2–12 words, a complete
phrase in the typed order earns a bonus. The words must be consecutive
in one line or verse. Prefixes and Greeklish count, guessed corrections
do not. Repeated words need separate positions. For example, `αγάπη μου`
favors that phrase over `μου αγάπη` while keeping both in the results.

Otherwise, more clues together win. At equal coverage a line beats a
verse, and closer words score higher in either order.
Words in separate verses get no proximity bonus. A title word can also help
locate the right line in the lyrics.

Standalone headings such as `[Chorus]` and `Ρεφρέν:`, repeated multi-line
verses and recurring lines of at least two words and eight normalized
characters indicate a likely refrain. Detection ignores case, accents and
punctuation. A chorus gets a small bonus once, regardless of how often it
repeats. This is a text heuristic and can miss unmarked variations.

The catalog and quick search highlight the best passage in the existing
`snippet` field. Short passages keep their punctuation and line breaks.
Longer ones use the usual bounded excerpts. When a single line wins,
search cards include up to one adjacent line of context from the same
verse. Only the winning line receives match markers. Quick search and full
results display only the line with the most marked words. Both omit the
excerpt when the title, an alternate title or a credit already matches.

Migration 000020 fills the vocabulary from existing songs. A trigger adds
new spellings on edits, including changes to credits and performers.
Old spellings remain until reconciliation. Only current
song vectors can produce a result.

Two behaviors here are easy to break and are pinned by tests:

- **`app_norm` must stay equivalent to what `app_simple` does to raw text.** An
  earlier version also folded Greek final sigma. Matching still worked, but
  `ts_headline` reads the *raw* lyrics and has no such folding — so every
  snippet for a Greek word ending in ς silently lost its highlighting.
- **Snippets are delimited with `⟦…⟧`, not `<b>`.** `ts_headline` returns the
  source verbatim, so markup a contributor typed comes back untouched. The
  client splits on the sentinels and builds elements, making injection
  structurally impossible instead of merely filtered.

### Spelling vocabulary maintenance

After bulk edits or deletions, set `DATABASE_URL` to the intended catalog
and run `go run ./cmd/reconcile-words` from `backend` during a quiet window.
The command scans all song vectors, inserts missing spellings, and deletes
obsolete ones in one transaction. It reports both counts and is safe to repeat.
Searches continue. The command fails immediately if a song writer already
holds a conflicting lock. New song writes wait during the scan. The command
cancels after two minutes or on interrupt. Retry a failed run in a quiet window.
