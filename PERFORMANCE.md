# Songfolio performance

In local mobile tests, the catalog became visible 627 ms sooner and the first line of lyrics on a direct song link became readable 659 ms sooner. The browser painted its first content at the same time in both builds. The improvement came from uncovering the server-rendered page while session restoration continued. Protected routes still wait for authentication.

## Browser results

| Measurement | Before | After |
| --- | ---: | ---: |
| Catalog visible | 1,107 ms | 480 ms |
| First lyric line visible | 1,127 ms | 468 ms |
| First contentful paint on the catalog | 480 ms | 480 ms |
| First contentful paint on the song | 468 ms | 468 ms |
| Unique song routes requested before interacting with the homepage | 8 | 0 |
| Extra browser GETs for the song on a direct visit | 1 | 0 |
| Encoded homepage document | 14,787 B | 11,861 B |
| Encoded song document | 9,914 B | 10,180 B |
| Layout time for 20 width changes with 200 rows | 60.45 ms | 10.93 ms |
| Unique song routes requested while traversing those rows | 157 | 0 |

The baseline used the local production build and the Go source at the start of the work, including the uncommitted changes. Both builds ran against the same synthetic distribution of 1,000 songs, 400 people and 20 genres, each with a populated description of about 1,000 characters. The browser opened the newest song directly. The test used Chromium at 393 × 851, a 4× CPU slowdown, 80 ms simulated latency and a 4 Mbps download limit. The table reports medians of five samples. The browser used a fresh context per navigation. Server caches could warm between runs.

Visible time is the later of first contentful paint and the first animation frame with the splash hidden and visible, nonempty content in the viewport. The catalog requires a song row title. A direct song link requires the first lyric line in a loaded article. A heading, a skeleton or a hidden catalog pane cannot satisfy the lyric check. It estimates when someone can read the page. It does not measure interactivity or real-user Core Web Vitals. The layout test uses five batches of 20 forced width changes after scrolling through 200 rows, with CPU throttling during measurement. It measures layout work independently of scroll frame rate.

The optimization did not reduce JavaScript size. Encoded scripts grew by 343 B on the catalog and 403 B on the song. The compact API response accounts for only part of the HTML, which also includes rendered rows, layout and hydration data.

## API results

The latest comparison covers three versions. **Original** predates the catalog optimizations. **Previous** includes compact cards, batching and the separate genre description endpoint. **Current** also uses binary UUIDs in pgx, reuses scan destinations across rows and reserves space for the result page. The browser results above are from the previous build. This follow-up measured the API only.

| Handler | Original | Previous | Current | Response bytes, original → current |
| --- | ---: | ---: | ---: | ---: |
| Second page with full summaries | 464 µs | 396 µs | 312 µs | 21,598 → 21,598 |
| Artist page with six full summaries | 501 µs | 442 µs | 407 µs | 6,452 → 6,452 |
| Homepage, repeated requests | 468 µs | 1.74 µs | 1.82 µs | 21,599 → 5,819 |
| Second page, compact cards, uncached | 468 µs | 268 µs | 237 µs | 21,598 → 5,818 |
| Greek search, uncached | 1,707 µs | 1,386 µs | 1,353 µs | 24,022 → 7,686 |
| Song detail | 176 µs | 114 µs | 109 µs | 1,408 → 1,408 |
| Genres, repeated requests | 201 µs | 1.26 µs | 1.20 µs | 40,351 → 4,015 |
| First 100 people, repeated requests | 1,376 µs | 3.63 µs | 3.69 µs | 20,933 → 20,933 |

### Full song summaries

The earlier comparison measured 447 µs on the original version and 472 µs on the previous version, a 6% slowdown. That difference did not reproduce in the controlled rerun. Across 15 samples per version, the original took 444–492 µs, the previous version 386–414 µs and the current version 307–340 µs. Median time fell 21% from the previous version and 33% from the original. No cache was added for full summaries.

| Per request for 20 full summaries | Original | Previous | Current |
| --- | ---: | ---: | ---: |
| Allocated bytes | 188,541 | 192,179 | 76,850 |
| Allocations | 3,462 | 3,501 | 850 |

The allocation profile showed repeated conversions between UUID strings and binary values for the same song IDs across the five related queries. Passing native 16-byte IDs to pgx avoids those conversions. Reusing the scan destinations also removes per-row allocations. A comparison of 124 responses on the same database rows produced identical JSON bytes before and after the change, including full and compact pages, searches, filters and song details.

### Method

The Go benchmark measures the router, handler, PostgreSQL and JSON serialization in-process. Times exclude network transport. Response sizes are uncompressed. Each result is the median of 15 runs of 250 requests on an Apple M5 Max with Go 1.27.5 and PostgreSQL 18.7. Three batches of five runs rotated the order of the builds so that each ran first, second and third once. Timing runs used no profiler. Repeated homepage, genre and people requests mostly hit a warm cache.

All versions used the same fixture distribution as the browser tests. The fixture was vacuumed and analyzed after insertion to flush pending search index entries. The query `θαλασσα` matched 100 songs and returned 20. The original handler ignored `view=card` and returned ordinary summaries. The artist benchmark filters by the UUID of Μουσικός 3, who has both performer and composer credits.

## How to repeat the checks

Use a disposable PostgreSQL test database. The test helper creates a database for the API test binary and truncates its fixtures, as it does for the integration suite. Do not run the benchmark concurrently with the API integration tests. If the database is unavailable, the Go benchmark skips.

```sh
make up
cd backend
go test ./internal/api -run '^$' -bench '^BenchmarkCatalog$' -benchtime=250x -count=15
```

To isolate the full summaries, use `-bench '^BenchmarkCatalog$/^Full(Page|Artist)$'`. For a multi-build comparison, use the same benchmark file on each version and run `-count=5` three times per build, rotating the order between batches.

For browser checks, serve a production build on loopback with the API at the same origin under `/api`. Set `E2E_BASE_URL` to that server. The examples below assume port 3000. To reuse the benchmark fixture, point the local test API at the disposable `lyrics_test_api` database left by the Go benchmark. The newest song needs a nonempty lyric line visible on the mobile viewport. The layout benchmark requires at least 200 songs. The full smoke suite separately requires the repository's development seed.

```sh
cd web
export E2E_BASE_URL=http://127.0.0.1:3000
node scripts/benchmark.mjs
E2E_PRODUCTION=1 pnpm run e2e e2e/benchmark.spec.ts e2e/performance.spec.ts e2e/startup.spec.ts
```

The benchmark prints samples and medians as JSON lines. It blocks browser writes and runs five cold browser contexts per page. The production browser tests check request counts, intent prefetching, hydration and keyboard navigation. The unit tests also cover search cancellation. Timing itself is reported separately so machine speed does not decide whether a test passes.

## What to watch after deployment

- The API logs `duration_us`, `bytes` and `catalog_cache`. Compare median and p95 request times by endpoint and separate cache hits from misses. The `X-Catalog-Cache` response header is set only for eligible requests.
- In the browser Performance panel, `songfolio-public-ready` marks the first document in a tab when the parser finds server-rendered catalog or song data. `songfolio-session-ready` marks the end of session restoration. Neither mark transmits visitor data. Check both alongside paint timings.
- The genre directory excludes descriptions. Genre pages and editors request only the selected introduction from `GET /genres/{id}/description`.
- The API caches only the first 20 unfiltered newest cards, genres, and the first twenty 100-row directory pages per role. Searches, song details, lists and account responses bypass it. Successful catalog writes clear the local cache. Other processes or out-of-band imports can leave an entry up to 30 seconds behind.
- Song HTML now uses one fresh request-scoped read shared with the browser. This removes the immediate duplicate browser GET and the previous five-minute server cache. Monitor API reads from crawlers and repeated direct song visits, which can now reach PostgreSQL more often.

## Database performance at scale

At 100,000 songs, the API served **943 mixed requests per second**, up from **493**. The median full summary page dropped from 2.14 ms to 0.35 ms. Broad Greek searches still dominate the slowest requests. They ranked 10,000 matches to return 20 results.

### Before and after

Each cell shows before → after. Latencies are in milliseconds unless marked otherwise. The baseline already included compact cards, batched loading, the UUID changes above and schema version 15. The second build includes migrations 16 and 17, the new queries, the import changes and slow query tracing. Both used the same maximum of 10 connections.

| Measurement | 1,000 songs | 10,000 songs | 50,000 songs | 100,000 songs |
| --- | ---: | ---: | ---: | ---: |
| Card page 2 | 0.234 → 0.202 | 0.383 → 0.211 | 1.120 → 0.216 | 2.008 → 0.210 |
| Full summary page 2 | 0.310 → 0.277 | 0.486 → 0.314 | 1.262 → 0.346 | 2.140 → 0.346 |
| Artist page | 0.402 → 0.177 | 1.624 → 0.325 | 4.969 → 0.544 | 9.122 → 0.993 |
| Genre page | 0.238 → 0.207 | 0.690 → 0.474 | 1.890 → 0.588 | 3.351 → 0.642 |
| Greek search | 1.372 → 1.076 | 9.483 → 6.720 | 39.153 → 30.149 | 80.601 → 62.981 |
| Alphabetical page | 0.244 → 0.210 | 0.393 → 0.212 | 1.132 → 0.236 | 2.036 → 0.225 |
| Mixed reads, median | 1.374 → 1.186 | 2.314 → 1.536 | 6.385 → 2.091 | 11.247 → 2.760 |
| Mixed reads, p95 | 4.024 → 3.677 | 10.633 → 8.538 | 38.389 → 36.582 | 81.951 → 74.627 |
| Mixed requests/s | 8,575 → 9,842 | 3,772 → 5,124 | 1,005 → 1,784 | 493 → 943 |
| Single song write and readback | 1.290 → 1.358 | 1.416 → 1.447 | 1.464 → 1.433 | 1.426 → 1.455 |
| Import 100 songs | 129.74 → 129.90 | 194.39 → 153.89 | 457.52 → 267.67 | 757.06 → 401.29 |
| Re-import, 100 duplicates | 19.30 → 16.69 | 77.34 → 37.75 | 316.22 → 138.36 | 630.20 → 270.30 |
| All user table indexes, MiB | 5.48 → 5.54 | 24.38 → 25.27 | 67.66 → 72.45 | 140.20 → 149.72 |

Small changes in write timings varied by size. At 100,000 songs individual writes took 2.0% longer and index storage grew by 6.8%. The cached homepage took about 2 microseconds in both builds. It bypassed the database and was excluded from the mixed workload.

### What changed

1. **Queries.** Artist pages use the union of work and recording credits, counting each song once. A genre-only count reads the membership table. Greek search computes input expressions outside the row loop. Relevance ranking reuses the normalized title and keeps the full text vector out of the window count. The importer skips the catalog scan when duplicates are explicitly allowed. Otherwise it folds contributor names only for matching titles and lets the existing Go fingerprint function remove repeated names.
2. **Indexes and totals.** Migration 16 replaces two credit indexes with covering indexes. On the vacuumed 100,000-song fixture the same artist count used 1,011 shared buffer hits instead of 1,482. Both credit scans had zero heap fetches. Migration 17 maintains an exact total for unfiltered pages with statement triggers on insert, delete and truncate. Updates to existing songs leave it alone. Filtered results use real matching counts. This saves an entire count scan on every uncached unfiltered page.
3. **Connection management and monitoring.** The API accepts per-process connection limits, staggers connection expiry and logs pool usage once a minute. Slow query warnings include the request ID, operation, elapsed time and failure status. They exclude SQL, arguments, payloads and error text. Timing includes consumption of rows. For a batch, timing starts when pgx starts reading that result. The existing bounded response cache remains unchanged.

### Connection limits at 100,000 songs

| Maximum connections | Requests/s | Median ms | p95 ms | Aggregate pool wait ms |
| ---: | ---: | ---: | ---: | ---: |
| 4 | 525 | 8.46 | 78.53 | 6,129 |
| 6 | 669 | 5.40 | 74.94 | 2,933 |
| 10 | 943 | 2.76 | 74.63 | 466 |
| 16 | 933 | 1.20 | 75.98 | 92 |

The 16-connection pool reduced queueing and median latency. It gave no throughput or p95 advantage on this machine. Keep the 10-connection default until service metrics justify a change. The wait column sums time across all 320 requests and can exceed wall time. Alternative caps used two runs each, first ascending and then descending. The default uses the three runs above.

### Method and reproduction

These are local, warm, synthetic measurements with Go 1.27.5 on Apple silicon and PostgreSQL 18.7 over a Unix socket, with fsync and synchronous commits enabled, 128 MiB shared buffers and 4 MiB work memory. Compose uses PostgreSQL 17. Network transit, browser rendering and production traffic are outside this test.

Each fixture contained 400 people, 20 genres and short Greek lyrics, with one genre, composer, recording and performer per song. The term `θαλασσα` matched 10% of the songs. Both builds used fresh copies of the same fixture per run, with vacuum and analyze before timing. Results are medians of three run statistics per build, in the order before, after, after, before, before, after. One first import on the optimized 1,000-song copy took 399 ms, versus 129–130 ms on the next two.

- The in-process HTTP benchmark warms each route six times and measures 30 requests. It includes routing, SQL and JSON encoding. The 16-worker test sends 320 requests, split evenly among cards, full summaries, artist and genre pages at 20% each, plus 10% each for alphabetic pages and search. After reads, it times 100 individually committed store writes with relations and readback.
- The separate CLI test timed the compiled `cmd/import-songs` process with default duplicate handling through commit on fresh copies. It used 100 new NDJSON records with distinct Greek titles, short lyrics, a 1964 recording, a composer, a performer and a shared new genre. A second invocation on the same file skipped all 100. The separate reviewed corpus conflict check was outside this test.
- On the same 100,000-song database, 100 HTTP responses matched byte for byte across five sorts, both views, searches, combined filters and an out-of-range offset. Rolling the migrations down and up preserved all songs and rebuilt the exact count.

Run the scale test from the backend directory with a disposable PostgreSQL test server. It uses the API integration test database, truncates its fixtures, and skips if PostgreSQL is unavailable. Run one size at a time without other API tests. Inspect the verbose output for a pass and the reported samples. The 100,000-song fixture can take several minutes to build.

```sh
cd backend
for size in 1000 10000 50000 100000; do
  SONGFOLIO_SCALE=$size go test -v ./internal/api -run '^TestCatalogScale$' -count=1 -timeout=15m
done
```

Set `SONGFOLIO_BENCH_POOL` on a run to try a different connection limit. The harness regenerates data on each invocation. For identical UUIDs across builds, clone the seeded database before the read and write measurements, apply each build's migrations and use the same `measureCatalog` function with a store pointing to each clone.

### Rollout and maintenance

- Apply migrations 16 and 17 through the normal pre-deploy job before starting the new API. Schedule a quiet window. Index creation and the initial count temporarily block writes to the affected tables. Roll the API back first if reverting the schema. Song inserts and deletes serialize on the total row until commit, so long imports can delay concurrent song writers. Readers keep seeing committed totals.
- Set `DB_POOL_MAX_CONNS` and `DB_POOL_MIN_CONNS` per replica, defaulting to 10 and 1. Budget for all replicas, migrations and maintenance. Check the minute-by-minute waits, cumulative wait milliseconds for that minute, canceled acquisitions and acquired connections against database CPU and request p95. `DB_SLOW_QUERY_MS` defaults to 200. Zero disables the warnings.
- Use `psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f scripts/database-health.sql` from the repository root to inspect table statistics, maintenance history and index use. Consider the statistics reset time before interpreting scan counts. After large imports, check dead tuples and analyze timestamps before scheduling manual vacuum or analyze. Keep automatic maintenance enabled.
- After any restore that bypasses triggers, verify `SELECT total, (SELECT count(*) FROM songs) AS actual FROM catalog_song_count` returns one row with equal counts before serving traffic.

## Greek search follow-up

The baseline for this comparison is the optimized schema at version 17 above. Migration 18 stores normalized titles and contributor names, and moves the trigram and title indexes to those columns. The API still uses the same weighted full-text vector, prefix matching, fuzzy threshold, score formula and snippet configuration.

For relevance ordering PostgreSQL can now reuse an artist similarity calculation for identical credits within a single query. For other sorts the API only scores the requested page of full summaries. Cards omit scores, so explicit date, title and popularity sorts skip ranking entirely. The API still calculates exact result counts.

### Search results

Each cell gives the median duration in milliseconds before → after for a request for 20 cards. The broad term matched 10% of the songs. The selective query also required a numeric prefix. The typo test deliberately hits an extreme case. Every synthetic artist's name starts with Μουσικός, and the query misspells this shared word while selecting one of 20 genres. At 100,000 songs that left 5,000 results to rank. The speedup for that case depends heavily on the plan and the distribution of names.

| Query | 1,000 songs | 10,000 songs | 50,000 songs | 100,000 songs |
| --- | ---: | ---: | ---: | ---: |
| Broad, `θαλασσα` | 1.123 → 0.963 | 6.623 → 5.101 | 33.129 → 14.702 | 63.174 → 28.734 |
| Broad, p95 | 1.202 → 1.082 | 6.916 → 5.364 | 35.202 → 15.276 | 66.826 → 30.297 |
| Selective, `θαλασσα 10` | 0.233 → 0.226 | 0.949 → 0.764 | 3.750 → 2.164 | 6.106 → 3.490 |
| Newest first, `θαλασσα` | 0.584 → 0.446 | 0.910 → 0.678 | 3.097 → 2.668 | 6.341 → 5.014 |
| Artist typo, `Μουσκός` in genre 12 | 10.532 → 0.902 | 103.075 → 4.819 | 539.696 → 22.588 | 1,026.946 → 45.093 |

### How much came from table compaction?

The fixture loader updates songs repeatedly when adding credits and genres. Migration 18 rewrites that table, which also removes dead row versions. To isolate this effect, the old schema was retested after `VACUUM (FULL, ANALYZE) songs`. The table below compares that compacted baseline with the updated build, using the same query mix.

| Query | 50,000 songs, ms | 100,000 songs, ms |
| --- | ---: | ---: |
| Broad, `θαλασσα` | 32.26 → 14.70 (54.4% lower) | 63.52 → 28.73 (54.8% lower) |
| Selective, `θαλασσα 10` | 2.92 → 2.16 (26.0% lower) | 4.75 → 3.49 (26.6% lower) |
| Newest first, `θαλασσα` | 3.03 → 2.67 (12.1% lower) | 5.99 → 5.01 (16.3% lower) |
| Artist typo, `Μουσκός` in genre 12 | 29.92 → 22.59 (24.5% lower) | 59.48 → 45.09 (24.2% lower) |

The typo result was especially sensitive to table layout and the query plan. The compacted baseline is the better comparison when estimating the benefit for a well-maintained database. These results do not imply that a production server needs a full vacuum.

The repeated credits in this fixture favor PostgreSQL's ability to reuse similarity scores. At 50,000 songs the broad query returned 5,000 matches with just 40 distinct credit strings. In a separate control run a third contributor gave every song a unique lineup. Broad query latency still fell **23%**, from 38.74 to 29.79 ms.

### Verification and reproduction

These local measurements used the same PostgreSQL 18.7 server, Go 1.27.5, short synthetic lyrics and in-process HTTP setup as the database benchmark. Each size used matching database copies for the two builds. Each reported value is the median of three runs of six warmups and 30 timed requests per query. Some test setup and verification ran concurrently on the same machine. Timing excludes network, browser and migration work.

On the 100,000-song fixture 140 response bodies matched byte for byte across both builds, including full and compact pages, accents, typos, different offsets, filters and all five orderings. A separate 50,000-song copy survived rollback and reapplication with zero differences between stored normalized values and fresh calls to `app_norm`.

To measure the current build, run against a disposable test server from the repository root. This uses the same fixture setup and truncates the same API test database as the scale tests. Run it separately from other API tests. Check that the verbose output reports hit counts and timings rather than a skipped test.

```sh
cd backend
for size in 1000 10000 50000 100000; do
  SONGFOLIO_SCALE=$size go test -v ./internal/api -run '^TestGreekSearchScale$' -count=1 -timeout=15m
done
```

### Deployment cost

The two new text fields contained about 6.1 MiB at 100,000 songs, excluding tuple overhead. Migration 18 rewrites the songs table and rebuilds indexes under an exclusive lock. It took about 2.3 seconds on the local 100,000-song copy. Production lock waits, storage and data sizes can change that time. Allow space for the rewrite and schedule a maintenance window, since reads and writes to songs can block. Apply the migration before starting the updated API. Roll back the API before reverting the migration.

## Frontend follow-up after the Greek search changes

The largest improvement came from returning to a recent search. An exact cached catalog view appeared in 11 ms, down from 263 ms. The catalog and the first lyric line each became visible 96 ms earlier on a cold visit.

| Mobile Chromium measurement | Before | After | Reduction |
| --- | ---: | ---: | ---: |
| Catalog visible | 472 ms | 376 ms | 20% |
| First lyric line visible on a direct link | 468 ms | 372 ms | 21% |
| Catalog input to first matching highlight | 388 ms | 253 ms | 35% |
| Repeat catalog search after a different query | 263 ms | 11 ms | 96% |
| Song search input to matching suggestion | 363 ms | 233 ms | 36% |
| Enter to lyrics after resting on a suggestion | 138 ms | 33 ms | 76% |
| Immediate touch down to lyrics | 144 ms | 132 ms | 8% |
| Redundant browser song-detail GETs per selection | 1 | 0 | 100% |
| Catalog JavaScript transferred | 192,043 B | 190,496 B | 0.8% |
| Song JavaScript transferred | 202,590 B | 200,866 B | 0.9% |

These are medians of five runs per scenario. The baseline was a separate production build of the uncommitted frontend just before this pass. Both builds used the same local API and 1,000-song Greek fixture described above. Chromium ran at 393 × 851 with 4× CPU slowdown, 80 ms latency and 4 Mbps download. The browser started each run in a fresh context. Server caches could warm. Browser writes and external traffic were blocked. Reporting was disabled.

1. **Search.** Short prefixes retain a 250 ms delay. Three or four characters wait 150 ms, longer terms wait 115 ms and clearing the field is immediate. The exact query key includes the view's filters. Successful, non-invalidated cached views skip the timer and keep normal React Query revalidation. Typing updates the field without redrawing the entire catalog.
2. **Rendering.** Browsers request the self-hosted fonts as needed. The splash disappears when public content arrives. Admin genre editing and signed-in list controls load separately. First paint coincided with visible content on both routes. Inlining the entire stylesheet increased the catalog document to 53,978 B and left visibility at 477 ms, so the final build keeps the separate stylesheet. The final document was 11,763 B.
3. **Navigation and delivery.** A sustained highlight or hover warms the chosen route. The mobile bar reads the page's cached song without starting a competing request. A quick tap has little time to prefetch, so it is measured separately. The route still needs its server data. Scrolling through 200 catalog rows triggered zero speculative song routes in both builds.

The 350 ms visibility and 150 kB catalog JavaScript goals remain open. Session readiness moved from 884 to 842 ms on the catalog and 902 to 901 ms on the song. That mark tracks auth initialization, not input latency. The sum of observed layout shifts without recent input stayed at zero on the catalog and moved from zero to 0.0006 on the song. This short observation window cannot measure full-session CLS. The 200-row layout test took 11.64 vs 10.47 ms, with overlapping sample ranges.

### Repeating the measurements

Use the disposable benchmark fixture and local production setup from the browser instructions above. Run the same script against each build from the web directory.

```sh
export E2E_BASE_URL=http://127.0.0.1:3000
node scripts/benchmark.mjs
node scripts/benchmark.mjs --search
node scripts/benchmark.mjs --tap
```

Search timing starts with the input event for a filled term and ends when the matching highlight is visible in the viewport. The catalog sequence is `θαλασσα`, `πολη`, then `θαλασσα`. The quick search starts on the newest song and selects the first match for `θαλασσα`. The keyboard run holds the highlight for 250 ms before timing Enter. The tap run starts at pointer down with no deliberate pause. Both require the selected URL, the correct title, a loaded article with visible lyrics and a closed suggestion list.

### Delivery and field monitoring

Three read-only requests to the existing live site gave median times to first byte of 198 ms for the homepage and 197 ms for the newest-card API from this connection. Both responses used gzip and private cache directives. A versioned JavaScript file returned a Cloudflare cache hit with gzip and a one-year immutable lifetime. Those are pre-deployment observations. Shared caching of private responses remains disabled.

`WEB_VITALS_SAMPLE_RATE` is a runtime fraction on the web service. Zero disables reporting. A value of `0.05` samples about 5% of new documents. The client sends TTFB, FCP, LCP, INP and CLS as available to `/web-vitals` on the same origin. The web service writes one JSON log event per accepted measurement with `event=web_vital`, page category at report time, metric name and value. The payload omits URLs, search terms, identifiers, cookies and referrers. Treat these client reports as untrusted. Compare the 75th percentile by metric and page category over equivalent traffic windows after deployment. CLS is unitless and the other measures are in milliseconds.

## JavaScript delivery and hydration

The catalog reader mounted 85 ms earlier and the song reader 108.5 ms earlier. Most of the time saved came from transferring fewer bytes. Both pages showed readable content 18 ms earlier.

| Cold mobile load | Catalog before | Catalog after | Song before | Song after |
| --- | ---: | ---: | ---: | ---: |
| JavaScript transferred | 190,546 B | 156,878 B | 200,916 B | 161,322 B |
| JavaScript after decompression | 608,965 B | 586,884 B | 636,719 B | 600,664 B |
| JavaScript requests | 11 | 10 | 13 | 12 |
| Final script response complete | 723 ms | 640.5 ms | 757 ms | 655 ms |
| First reader layout effect | 822.5 ms | 737.5 ms | 868 ms | 759.5 ms |
| Guest session ready | 849.5 ms | 760.5 ms | 895.5 ms | 788.5 ms |
| Chromium script execution | 64.5 ms | 61 ms | 87 ms | 77.5 ms |
| First catalog title or lyric line visible | 376 ms | 358 ms | 374 ms | 356 ms |

The baseline was a fresh production build with only the reader timing mark added. The comparison used the same local API, synthetic 1,000-song fixture and throttled Chromium settings as the previous section. Five cold loads per route ran in each of four batches in the order before, after, before, after. The table uses the median of the ten individual measurements per route and version, averaging the two middle readings. Catalog mount times ranged from 818–835 ms before and 735–754 ms after. Song mount times ranged from 857–873 ms before and 752–765 ms after. Median time to first byte stayed at 81 ms.

The `songfolio-reader-mounted` mark records the first layout effect in `ReaderSplit`. It includes delivery and React's work up to that commit. It does not measure isolated hydration CPU time or guarantee that every deferred control has loaded. Script time is Chromium's cumulative `ScriptDuration` over the load observation window. The smaller catalog CPU change is within the spread of runs. No extra browser song-detail GETs or speculative song routes appeared on cold loads.

### What changed

- The sticky header no longer imports the navigation shell. A regular link on the root 404 page avoids a second, nearly identical shell chunk that the production build included on reader pages. Returning to the catalog from that link loads a new document.
- On a direct song link the catalog now mounts and loads its module only when shown. Once opened it stays mounted across navigation and resizing. A wide screen can briefly wait for the side pane to load. Lyrics render on the server as before.
- Completing guest session restoration no longer redraws navigation and catalog controls that only need the current user. Closed dialogs skip mounting and unchanged lyrics reuse their rendered lines.
- The production build precompresses JavaScript and CSS chunks of at least 1,024 bytes. `server.mjs` serves Brotli variants from memory for compatible clients. Next handles documents and other requests, including gzip and uncompressed responses. The immutable asset URLs and cache policy stay the same.

### Compression control and reproduction

Serving the **same optimized build** with plain `pnpm exec next start -p 3000` gave five-run gzip medians of 182,576 B for catalog JavaScript and 187,561 B for song JavaScript. Reader mount times were 812 ms and 835 ms. This isolates the smaller bundles from the additional savings of the Brotli server. A CDN can recompress these files. The local results do not establish which encoding a deployed visitor receives.

From `web`, run `pnpm run build` and `pnpm start`. Mount the Go API at `/api` on the same local origin and set `API_ORIGIN` for Next's server reads. Repeat `E2E_BASE_URL=http://127.0.0.1:3000 node scripts/benchmark.mjs` with the port of that origin. The script prints individual measurements alongside each summary, including the number of Brotli script responses.

Run `E2E_PRODUCTION=1 E2E_BASE_URL=http://127.0.0.1:3000 pnpm run e2e e2e/performance.spec.ts` to check response equivalence, revalidation, request preconditions, direct visits, resizing and keyboard navigation. Leave `E2E_PRODUCTION` unset when reusing a development server.

The original 150 kB catalog transfer and 350 ms visibility goals remain open. After deployment, check the JavaScript response encoding at the CDN and compare field measurements before extrapolating these mobile lab results.

## Idle requests and archive reads

A cold mobile visit made **five fewer requests on the homepage and six fewer on a direct song link**. The navigation bar and rail wait for a sustained hover, focus or press before fetching a destination. The catalog starts the next page 320 px before the end of the list. A fast scroll on a slow connection can still reach the end before the next page arrives.

| Median per visit | Home before | Home after | Song before | Song after |
| --- | ---: | ---: | ---: | ---: |
| Same-origin requests including document | 19 | 14 | 23 | 17 |
| Next.js route requests before interaction | 4 | 0 | 6 | 0 |
| Extra catalog pages before interaction | 1 | 0 | 0 | 0 |
| Encoded response bodies | 253,737 B | 249,070 B | 256,551 B | 252,100 B |
| Encoded JavaScript | 157,289 B | 157,391 B | 161,930 B | 162,012 B |
| First title or lyric line visible | 356 ms | 360 ms | 364 ms | 360 ms |
| Guest session ready | 746 ms | 738 ms | 773 ms | 771 ms |
| Tap to destination content | 128.5 ms | 129.5 ms | 231.5 ms | 226.5 ms |

The gain was lower request volume. The changes in visible time and tap latency were small and within the spread of runs. A tap from home opened Catalog. A tap from the song opened Browse. Changing the timing of prefetch can affect other navigations or network conditions.

The baseline was the tree of `4bac2b9`. Both local production builds used the same replay of public API responses from a 2,014-song catalog. Each combination of build and route ran in 15 fresh mobile Chromium contexts, alternating build order. The viewport was 393 × 851 with 4× CPU slowdown, 80 ms simulated latency and a 4 Mbps download limit. The test recorded same-origin resource timings 1.25 seconds after the visibility check. Request counts include the document. Body bytes exclude headers. Ten runs per combination also timed a tap from pointer down to a visible destination heading or first song row. These tests exclude CDN effects and live API latency.

Genre, year and decade archives now request compact cards. The first genre page loads its introduction, songs and artists concurrently after validating the page. Artist pages retain detailed song credits. For the first 20 songs on each archive, the live API returned the same IDs, order, titles, years, languages, slugs, bylines and pagination. The figures below measure uncompressed JSON between the web server and API. Browser downloads may differ.

| Archive | Full summaries | Cards | Reduction |
| --- | ---: | ---: | ---: |
| `/genres/rempetiko` | 24,154 B | 6,422 B | 73.4% |
| `/years/1964` | 23,085 B | 5,795 B | 74.9% |
| `/decades/1960` | 24,178 B | 6,051 B | 75.0% |

The cold-load benchmark above now reports `totalRequests`, `totalBodyBytes`, `routeRequests` and `nextPageGets`. The production browser tests check that idle links stay quiet, focus still warms song links, and scrolling still loads the next page.

## Mobile PageSpeed follow-up

Limiting Tailwind's scan to application and Storybook sources removed utilities generated from test assertions and tooling. Against `8ae1f94`, the shared stylesheet shrank from 12,140 to 11,470 bytes with Brotli and from 72,475 to 67,124 bytes after decompression. It still blocks first paint and can be reused across pages. Inter continues to load on demand.

On a synthetic Greek catalog, median first contentful paint improved from 676 ms to 648 ms. A loopback proxy alternated the original and updated stylesheet bodies in batches of four (original, updated, updated, original) for ten cold loads each against the same production app. Chromium ran at 393 × 851 with 4× CPU slowdown, 150 ms latency and 1.6 Mbps download. The observed startup layout shift was 0.0002 in both cases. This experiment used a slower network profile than the benchmark above.

To track these costs on future builds, `node scripts/benchmark.mjs` now reports the number of CSS responses (`styleCount`), encoded body bytes for CSS and WOFF2 (`styleBytes` and `fontBytes`) and the time from navigation start to the last CSS response in milliseconds (`lastStyleMs`).

## Guest JavaScript on cold visits

Against `44b3b7c`, initial JavaScript fell by 9.3% on artist and genre pages, 8.1% on public lists, 1.7% on mobile songs and 4.6% on desktop songs. The homepage already deferred quick search and gained 346 bytes. Directory pages gained 227 bytes initially. Warming the search field costs another 3,121 bytes on a phone outside Browse.

### Encoded script bytes

Each row represents a fresh Chromium context with Greek as the default interface language, a viewport height of 851 pixels and the service worker disabled. Both production builds used the same local server, Brotli support and synthetic API responses. The harness holds the load event open through hydration and viewport measurement. Initial bytes include every script requested before the end of that event, even if it finished later. The background column covers automatic requests through network idle. All baseline scripts started before the end of load.

| Guest URL | Width (px) | Before (B) | Initial (B) | Initial change (B) | Background (B) | Total (B) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `/` | 393 | 156,134 | 156,480 | +346 | 0 | 156,480 |
| `/?q=test` | 393 | 156,134 | 156,480 | +346 | 0 | 156,480 |
| `/?genre_slug=folk&sort=newest` | 393 | 156,134 | 156,480 | +346 | 0 | 156,480 |
| `/catalog` | 393 | 148,910 | 149,137 | +227 | 3,121 | 152,258 |
| `/people` | 393 | 148,910 | 149,137 | +227 | 3,121 | 152,258 |
| `/composers` | 393 | 148,910 | 149,137 | +227 | 3,121 | 152,258 |
| `/lyricists` | 393 | 148,910 | 149,137 | +227 | 3,121 | 152,258 |
| `/performers` | 393 | 148,910 | 149,137 | +227 | 3,121 | 152,258 |
| `/years/1990` | 393 | 148,910 | 149,137 | +227 | 3,121 | 152,258 |
| `/decades/1990` | 393 | 148,910 | 149,137 | +227 | 3,121 | 152,258 |
| `/genres/folk` | 393 | 165,135 | 149,699 | -15,436 | 3,121 | 152,820 |
| `/lists/notes` | 393 | 175,873 | 161,553 | -14,320 | 7,873 | 169,426 |
| `/artists/test-artist` | 393 | 165,135 | 149,699 | -15,436 | 3,121 | 152,820 |
| `/about` | 393 | 148,910 | 149,137 | +227 | 3,121 | 152,258 |
| `/privacy` | 393 | 148,910 | 149,137 | +227 | 3,121 | 152,258 |
| `/developers` | 393 | 148,910 | 149,137 | +227 | 3,121 | 152,258 |
| `/profile` | 393 | 168,682 | 169,154 | +472 | 3,121 | 172,275 |
| `/login` | 393 | 165,534 | 166,022 | +488 | 0 | 166,022 |
| `/register` | 393 | 165,534 | 166,022 | +488 | 0 | 166,022 |
| `/forgot-password` | 393 | 165,534 | 166,022 | +488 | 0 | 166,022 |
| `/songs/test-song` | 393 | 177,185 | 174,173 | -3,012 | 5,004 | 179,177 |
| `/songs/with-media` | 393 | 177,185 | 174,173 | -3,012 | 6,898 | 181,071 |
| `/songs/test-song?list=[listId]` | 393 | 177,185 | 174,173 | -3,012 | 6,355 | 180,528 |
| `/lists/[listId]` | 393 | 175,873 | 161,553 | -14,320 | 7,525 | 169,078 |
| `/songs/missing` | 393 | 177,185 | 174,173 | -3,012 | 4,190 | 178,363 |
| `/unknown-route` | 393 | 148,910 | 149,137 | +227 | 3,121 | 152,258 |
| `/songs/test-song` | 800 | 177,185 | 174,173 | -3,012 | 5,004 | 179,177 |
| `/songs/test-song` | 1280 | 182,504 | 174,173 | -8,331 | 6,436 | 180,609 |

These are Resource Timing encoded body sizes for external JavaScript. They exclude headers, HTML, inline data, CSS, fonts and API responses. Build hashes and CDN compression can change the numbers. The table measures transfer size only.

The media song has two recordings and a video. Its total grew by 3,886 bytes after warming search, the phone's location label, Stats, Recordings and the player. The YouTube iframe still waits for playback intent. A public list warms the catalog module without fetching rows and saves 6,795 bytes overall. Member controls and admin editors remain out of guest requests.

### Reproduce the checks

From `web`, run `pnpm run build && pnpm run test:bundles` with Playwright Chromium installed. The [browser checks](web/scripts/guest-bundles.mjs) enforce initial and cumulative limits in KiB. They also check chunk contents before any interaction and verify that opening Stats, Recordings and Search needs no further script requests. CI runs them alongside the catalog benchmark, which separately checks decoded bytes and service worker behavior.

### Sitemap enumeration

Run `SONGFOLIO_SCALE=3000 go test -v ./internal/api -run '^TestSitemapScale$' -count=1 -timeout=15m`
from `backend` against the same disposable test server, separately from other API tests.
For each of offset and cursor pagination, one warmup and ten serial walks measure the song-address handlers and JSON decoding,
excluding network and Next.js rendering. Compare requests and uncompressed bytes
per walk, then median and p95 on the same machine. Each walk checks the expected
page sizes and rejects duplicate or incomplete addresses. Try 3001 for a partial
last page. Shared runner timings are diagnostic only.

## Partial matches across credits and lyrics

In two alternating runs against the same 3,000 songs, the median for
`μουσικος θαλασσα ξεχασμενη` fell from 51.5 to 22.5 ms and from 52.4 to
28.6 ms. The p95 fell from 82.6 to 60.8 ms and from 87.0 to 49.1 ms.
These are local in-process HTTP measurements against a synthetic catalog.
Each run used six warmups and 30 timed requests per query. The baseline
was `2f38c24`. All eight first-page JSON responses matched byte for byte
across versions, including snippets and ordering.

The query plan scored 300 songs for a page of 20. Each matched a credit
and a lyric but lacked the third word. PostgreSQL's whole-song proximity
score is zero without a cover of the full query. Checking the vector
first avoids scanning repeated positions in those songs. Passage ranking
still runs for partial matches with multiple lyric clues.

To repeat on a disposable test database, run from the backend directory.

```sh
REQUIRE_TEST_DATABASE=1 SONGFOLIO_SCALE=3000 go test -v ./internal/api -run '^TestGreekSearchScale$' -count=1 -timeout=15m
```
