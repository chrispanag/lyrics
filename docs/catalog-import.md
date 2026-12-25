# Importing the old catalog

The previous version of this app kept its songs in a DigitalOcean-managed
PostgreSQL 14 database with a TypeORM schema (`song`, `person`,
`song_to_person`). Migrating it runs in two stages:

```bash
export OLD_DATABASE_URL='postgres://db:PASSWORD@app-....ondigitalocean.com:25060/db?sslmode=require'
make migrate-catalog ARGS=--dry-run   # validate, write nothing
make migrate-catalog                  # export, then load
```

The stages are separate so the exported `songs.ndjson` survives a failed load —
the old database sits behind a trusted-sources firewall, and the machine's IP
has to be on it. A timeout on port 25060 means it is not.

To load an export you already have, skip straight to the second stage:

```bash
make import-songs FILE=songs.ndjson
```

**How the schemas line up.** The interchange format is NDJSON, one object per
song, so the exporter and loader can be tested independently:

| Old                                | New                     | Notes                                            |
| ---------------------------------- | ----------------------- | ------------------------------------------------ |
| `song.title` / `altTitle`          | `songs.title` / `alt_title` | blank alt titles become NULL              |
| `song.year` (varchar)              | `recordings.release_year` (int) | only a bare four-digit value converts; a year describes a performance |
| `person.firstName` + `lastName`    | `people.name`           | upserted on `normalized_name`                    |
| `song_to_person.role = 'composer'` | `song_credits` `composer` |                                                |
| `song_to_person.role = 'songwriter'` | `song_credits` `lyricist` | "songwriter" means whoever wrote the words |
| —                                  | `songs.language`        | the old schema has none; defaults to `el`        |

A record saying anything about a performance — a year, a link, or a performing
credit — gets one `is_first` recording synthesized to carry it, which is exactly
what migration 000009 did to the rows already stored, so re-importing an export
lands where the migration left it rather than duplicating the catalog. A record
saying none of the three gets no recording: there would be nothing in it. The
format also accepts an explicit `recordings` array, for a future source that
knows about more than one; nothing produces that yet.

Not carried over, because the new schema has no equivalent or no safe one:
the old `user` table (identity now belongs to Prelude, so a local password hash
has nowhere to go), `song_to_user` favorites (lists need a `users` row, which
only exists once that person signs in), and `song.createdById` — use
`-actor-email` to attribute imported songs to an existing account instead.

Point this at a database that has been **migrated but not seeded**. `make seed`
loads sample songs, and `make migrate-catalog` does not remove them — they would
otherwise sit in a real catalog looking like genuine entries. `make migrate`
alone is the right preparation.

**Re-running is safe.** The load is one transaction, and a song already present
is skipped rather than duplicated — matched on its normalized title plus the set
of people credited on it. Title alone is too weak a key: the old catalog holds
seven groups of genuinely different songs that share one.
