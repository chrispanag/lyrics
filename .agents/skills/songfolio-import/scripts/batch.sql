\set ON_ERROR_STOP on
\if :{?apply}
\else
\set apply false
\endif
BEGIN;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='45s';
SET LOCAL idle_in_transaction_session_timeout='45s';
CREATE TEMP TABLE payload ON COMMIT DROP AS SELECT $json$@DATA@$json$::jsonb AS j;
CREATE TEMP TABLE exceptions ON COMMIT DROP AS
SELECT a->>'title' title,(a->>'id')::uuid id,(a->>'stamp')::timestamptz stamp
FROM payload,jsonb_array_elements(j->2) a;
CREATE TEMP TABLE batch_genre ON COMMIT DROP AS SELECT id FROM genres WHERE slug='rempetiko' AND name='Ρεμπέτικο';
CREATE TEMP TABLE incoming ON COMMIT DROP AS SELECT gen_random_uuid() id, s, s->>'title' title, s->>'lyrics' lyrics FROM payload, jsonb_array_elements(j->0) s;
CREATE TEMP TABLE adds ON COMMIT DROP AS SELECT (a->>'song_id')::uuid id,a->>'title' title,(a->>'expected_updated_at')::timestamptz stamp,a->'proposed' r,ord FROM payload,jsonb_array_elements(j->1) WITH ORDINALITY t(a,ord);
CREATE TEMP TABLE credits ON COMMIT DROP AS SELECT id,c->>'name' AS name,c->>'role' AS role,ord-1 pos FROM incoming,jsonb_array_elements(s->'credits') WITH ORDINALITY t(c,ord);
\if :apply
LOCK TABLE songs, recordings, song_credits, recording_credits IN SHARE ROW EXCLUSIVE MODE NOWAIT;
\endif
CREATE TEMP TABLE recs ON COMMIT DROP AS
SELECT gen_random_uuid() rid,id,r,ord-1 pos FROM incoming,jsonb_array_elements(s->'recordings') WITH ORDINALITY t(r,ord)
UNION ALL SELECT gen_random_uuid(),id,r,row_number() over(partition by id order by ord)-1+(SELECT count(*) FROM recordings WHERE song_id=adds.id) FROM adds;
CREATE TEMP TABLE perf ON COMMIT DROP AS SELECT rid,p->>'name' AS name,ord-1 pos FROM recs,jsonb_array_elements(r->'performers') WITH ORDINALITY t(p,ord);
CREATE TEMP TABLE worklist ON COMMIT DROP AS
SELECT id,title,alt_title,lyrics,false fresh FROM songs UNION ALL SELECT id,title,null,lyrics,true FROM incoming;
CREATE FUNCTION pg_temp.fold(t text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
 SELECT regexp_replace(translate(app_norm(t),'ς','σ'),'[^a-z0-9α-ω]','','g')
$$;
CREATE TEMP TABLE normed ON COMMIT DROP AS SELECT id,title,fresh,pg_temp.fold(title) k,pg_temp.fold(alt_title) alt,pg_temp.fold(lyrics) body FROM worklist;
CREATE TEMP TABLE grams ON COMMIT DROP AS SELECT DISTINCT id,substring(body FROM n FOR 16) g FROM normed,generate_series(1,length(body)-15) n WHERE fresh;
ANALYZE grams; ANALYZE normed; SET LOCAL enable_mergejoin=off; SET LOCAL jit=off;
CREATE TEMP TABLE allgrams ON COMMIT DROP AS SELECT w.id,substring(w.body FROM n FOR 16) g FROM normed w CROSS JOIN LATERAL generate_series(1,length(w.body)-15) n;
ANALYZE allgrams;
CREATE TEMP TABLE conflicts ON COMMIT DROP AS
SELECT a.title source,b.title target,'title or lyrics' reason FROM normed a JOIN normed b ON a.id<>b.id AND (a.body=b.body OR ((a.k=b.k OR a.k=b.alt) AND NOT EXISTS
 (SELECT FROM exceptions e JOIN songs t ON t.id=e.id AND t.updated_at=e.stamp
 WHERE e.title=a.title AND b.id=e.id))) WHERE a.fresh
UNION ALL
SELECT a.title,b.title,'shared passage' FROM (
 SELECT g.id new_id,w.id other_id FROM allgrams w
 JOIN grams g ON g.g=w.g AND g.id<>w.id
 GROUP BY g.id,w.id HAVING count(distinct g.g)>=40
) x JOIN normed a ON a.id=x.new_id JOIN normed b ON b.id=x.other_id;
TABLE conflicts;
DO $$
BEGIN
 IF (SELECT count(*) FROM batch_genre)<>1 THEN RAISE EXCEPTION 'Missing reviewed genre'; END IF;
 IF EXISTS(SELECT FROM exceptions e LEFT JOIN songs s ON s.id=e.id WHERE s.updated_at IS DISTINCT FROM e.stamp)
 THEN RAISE EXCEPTION 'Reviewed homonym changed'; END IF;
 IF EXISTS(SELECT FROM conflicts) THEN RAISE EXCEPTION 'Duplicate candidates'; END IF;
 IF (SELECT count(*) FROM songs)<>@SONGS@ OR (SELECT count(*) FROM recordings)<>@RECS@ OR
 (SELECT count(*) FROM incoming)<>@NEW@ OR (SELECT count(*) FROM recs)<>@TOTAL@ OR
 (SELECT count(*) FROM adds a JOIN songs s ON s.id=a.id AND s.title=a.title AND s.updated_at=a.stamp)<>@ADDS@ OR
 (SELECT count(*) FROM recordings WHERE song_id IN (SELECT id FROM adds))<>@EXISTING@ OR
 (SELECT count(*) FROM payload,jsonb_array_elements(j->1) a CROSS JOIN LATERAL jsonb_array_elements(a->'existing') e JOIN recordings b ON b.id=(e->>'id')::uuid AND b.song_id=(a->>'song_id')::uuid
 WHERE b.label IS NOT DISTINCT FROM (e->>'label') AND b.is_first=(e->>'is_first')::boolean AND b.youtube_video_id IS NOT DISTINCT FROM (e->>'youtube_video_id') AND b.release_year IS NOT DISTINCT FROM (e->>'release_year')::int AND b.position=(e->>'position')::int AND
 ARRAY(SELECT person_id FROM recording_credits WHERE recording_id=b.id ORDER BY position)=ARRAY(SELECT (v->>'person_id')::uuid FROM jsonb_array_elements(e->'performers') v))<>@MATCHED@ OR
 EXISTS(SELECT FROM recs GROUP BY id,pg_temp.fold(r->>'label') HAVING count(*)>1) OR
 EXISTS(SELECT FROM adds a JOIN recordings b ON b.song_id=a.id WHERE pg_temp.fold(b.label)=pg_temp.fold(a.r->>'label') OR (b.release_year=(a.r->>'release_year')::int AND (NOT EXISTS(SELECT FROM recording_credits WHERE recording_id=b.id) OR EXISTS (SELECT FROM recording_credits c JOIN people p ON p.id=c.person_id CROSS JOIN LATERAL jsonb_array_elements(a.r->'performers') v WHERE c.recording_id=b.id AND p.normalized_name=app_norm(v->>'name')))))
 THEN RAISE EXCEPTION 'Reviewed catalog or batch changed'; END IF;
END $$;
\if :apply
INSERT INTO people(name) SELECT name FROM credits UNION SELECT name FROM perf ON CONFLICT(normalized_name) DO NOTHING;
INSERT INTO songs(id,title,lyrics,language) SELECT id,title,lyrics,'el' FROM incoming;
INSERT INTO song_genres(song_id,genre_id) SELECT i.id,g.id FROM incoming i CROSS JOIN batch_genre g;
INSERT INTO song_credits(song_id,person_id,role,position) SELECT c.id,p.id,c.role,c.pos FROM credits c JOIN people p ON p.normalized_name=app_norm(c.name);
INSERT INTO recordings(id,song_id,label,release_year,is_first,position) SELECT rid,id,r->>'label',(r->>'release_year')::int,false,pos FROM recs;
INSERT INTO recording_credits(recording_id,person_id,position) SELECT c.rid,p.id,c.pos FROM perf c JOIN people p ON p.normalized_name=app_norm(c.name);
DO $$
BEGIN
 IF (SELECT count(distinct i.id) FROM incoming i JOIN song_genres sg ON sg.song_id=i.id JOIN batch_genre g ON g.id=sg.genre_id)<>(SELECT count(*) FROM incoming) OR (SELECT count(*) FROM songs)<>@AFTER@ OR (SELECT count(*) FROM recordings)<>@AFTER_RECS@ OR
 (SELECT count(*) FROM song_credits WHERE song_id IN (SELECT id FROM incoming))<>(SELECT count(*) FROM credits) OR
 (SELECT count(*) FROM recording_credits WHERE recording_id IN (SELECT rid FROM recs))<>(SELECT count(*) FROM perf) OR
 (SELECT count(*) FROM recordings WHERE song_id IN (SELECT id FROM incoming))<>@FRESH@ OR
 (SELECT count(*) FROM recordings WHERE song_id IN (SELECT id FROM adds))<>@TARGET_AFTER@ OR
 (SELECT count(*) FROM incoming i JOIN songs s ON s.id=i.id AND s.title=i.title AND s.lyrics=i.lyrics)<>@NEW@ OR
 (SELECT count(*) FROM recs a JOIN recordings b ON b.id=a.rid AND b.song_id=a.id AND b.label=a.r->>'label' AND b.release_year IS NOT DISTINCT FROM (a.r->>'release_year')::int)<>@TOTAL@
 OR EXISTS (SELECT FROM recs a WHERE
 ARRAY(SELECT p.normalized_name::text FROM recording_credits c JOIN people p ON p.id=c.person_id WHERE c.recording_id=a.rid ORDER BY c.position)
 IS DISTINCT FROM ARRAY(SELECT app_norm(v->>'name')::text FROM jsonb_array_elements(a.r->'performers') v))
 THEN RAISE EXCEPTION 'Postcondition failed'; END IF;
END $$;
SELECT i.s->>'source_id' AS source,i.id AS song_id FROM incoming i ORDER BY source;
CREATE TEMP TABLE saved_ids AS SELECT rid,id,r,pos,EXISTS(SELECT FROM incoming i WHERE i.id=r.id) AS fresh FROM recs r;
SELECT count(*) AS inserted_songs,(SELECT count(*) FROM recs) AS recordings,(SELECT count(*) FROM perf) AS performers FROM incoming;
COMMIT;
SELECT g.name,count(distinct a.id) tagged FROM saved_ids a JOIN song_genres sg ON sg.song_id=a.id JOIN genres g ON g.id=sg.genre_id WHERE a.fresh AND g.slug='rempetiko' GROUP BY g.name;
SELECT count(*) songs,(SELECT count(*) FROM recordings) recordings FROM songs;
SELECT fresh,count(distinct a.id) works,count(*) takes FROM saved_ids a JOIN recordings b ON b.id=a.rid AND b.song_id=a.id GROUP BY fresh;
SELECT fresh,n,count(*) AS works FROM (SELECT fresh,a.id,count(*) AS n FROM saved_ids a JOIN recordings b ON b.id=a.rid AND b.song_id=a.id AND b.label=a.r->>'label' AND b.position=a.pos GROUP BY fresh,a.id) q GROUP BY fresh,n ORDER BY fresh,n;
SELECT count(*) AS verified_performer_lists FROM saved_ids a WHERE ARRAY(SELECT p.normalized_name::text FROM recording_credits c JOIN people p ON p.id=c.person_id WHERE c.recording_id=a.rid ORDER BY c.position)=ARRAY(SELECT app_norm(v->>'name')::text FROM jsonb_array_elements(a.r->'performers') v);
\else
SELECT count(*) new_songs,(SELECT count(*) FROM recs) total_new_recordings,(SELECT count(*) FROM adds) additions FROM incoming;
ROLLBACK;
\endif
