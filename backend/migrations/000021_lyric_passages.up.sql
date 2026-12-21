-- The song GIN index still selects candidates. Within one candidate, the
-- primary key finds its lines and verses together. A one-line verse needs
-- only one row. Source line numbers include blank lines and section labels.
CREATE TABLE song_lyric_passages (
  song_id uuid NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  verse_no integer NOT NULL,
  first_line integer NOT NULL,
  last_line integer NOT NULL,
  is_chorus boolean NOT NULL,
  body text NOT NULL,
  words tsvector GENERATED ALWAYS AS (
    to_tsvector('public.app_simple', public.app_norm(body))
  ) STORED,
  PRIMARY KEY (song_id, first_line, last_line)
);

-- Score the shortest span covering every matched clue, in either order.
-- ts_rank_cd sums all covers, so repetitions can outweigh a closer match.
CREATE FUNCTION app_lyric_density(words tsvector, terms tsquery[])
RETURNS double precision LANGUAGE plpgsql IMMUTABLE STRICT PARALLEL SAFE AS $$
DECLARE
  n integer := cardinality(terms);
  -- Each clue owns at most one position. Slot n+1 holds the incoming
  -- word. Each bit in choices says which clue that word could cover.
  assigned integer[] := array_fill(0, ARRAY[n]);
  choices integer[] := array_fill(0, ARRAY[n+1]);
  parent integer[];
  queue integer[];
  head integer;
  src integer;
  dest integer;
  hit record;
  first_pos integer;
  best integer;
BEGIN
  -- The common case is a pair of nearby words. Test those positions
  -- directly without expanding the whole vector into rows.
  IF n = 2 THEN
    FOR distance IN 1..4 LOOP
      IF words @@ tsquery_phrase(terms[1], terms[2], distance)
         OR words @@ tsquery_phrase(terms[2], terms[1], distance) THEN
        RETURN 1.0 / distance;
      END IF;
    END LOOP;
  END IF;

  -- Keep the most recent independent positions as the right edge moves.
  -- With overlapping prefixes (win, wind, winter), a word can fill only
  -- one slot. Follow possible reassignments to fill an empty slot or
  -- retire the oldest reachable word. At most 12 clues are expanded.
  FOR hit IN
    SELECT p.pos, bit_or(1 << (t.i::integer - 1)) AS mask
    FROM unnest(words) w
    JOIN unnest(terms) WITH ORDINALITY t(term, i)
      ON (quote_literal(w.lexeme) || ':1')::tsvector @@ t.term
    CROSS JOIN LATERAL unnest(w.positions) p(pos)
    GROUP BY p.pos ORDER BY p.pos
  LOOP
    choices[n+1] := hit.mask;
    parent := array_fill(0, ARRAY[n]);
    queue := ARRAY[n+1];
    head := 1;
    dest := NULL;
    WHILE head <= cardinality(queue) LOOP
      src := queue[head];
      FOR i IN 1..n LOOP
        IF parent[i] = 0 AND (choices[src] & (1 << (i-1))) <> 0 THEN
          parent[i] := src;
          queue := array_append(queue, i);
          IF dest IS NULL OR assigned[i] < assigned[dest] THEN dest := i; END IF;
        END IF;
      END LOOP;
      EXIT WHEN assigned[dest] = 0;
      head := head + 1;
    END LOOP;

    -- Move words along the path, leaving the incoming word at its root.
    WHILE parent[dest] <> n+1 LOOP
      src := parent[dest];
      assigned[dest] := assigned[src];
      choices[dest] := choices[src];
      dest := src;
    END LOOP;
    assigned[dest] := hit.pos;
    choices[dest] := hit.mask;
    SELECT min(x) INTO first_pos FROM unnest(assigned) x;
    IF first_pos > 0 THEN
      best := least(best, hit.pos - first_pos);
      IF best = n - 1 THEN RETURN 1; END IF;
    END IF;
  END LOOP;
  RETURN coalesce(1.0 / (best - n + 2), 0);
END;
$$;

-- Use the same parser for the initial catalog and all subsequent writes.
-- Normalize only the repetition keys. Keep spelling, punctuation and
-- indentation intact for snippets.
CREATE FUNCTION app_lyric_passages(lyrics text)
RETURNS TABLE (verse_no integer, first_line integer, last_line integer,
               is_chorus boolean, body text)
LANGUAGE sql IMMUTABLE STRICT AS $$
  WITH lines AS (
    SELECT pos::integer AS n, raw,
           btrim(regexp_replace(replace(app_norm(raw), 'ς', 'σ'),
                                '[^[:alnum:]]+', ' ', 'g')) AS key
    FROM string_to_table(replace(replace(lyrics, E'\r\n', E'\n'), E'\r', E'\n'),
                         E'\n') WITH ORDINALITY AS t(raw, pos)
  ), labels AS (
    SELECT *, key ~ '^(chorus|refrain|ρεφρεν)( x?[0-9]+)?$' AS chorus,
           key ~ '^(verse|κουπλε|στροφη|bridge|γεφυρα|intro|outro|εισαγωγη|pre chorus)( [0-9]+)?$' AS section
    FROM lines
  ), blocks AS (
    SELECT *, count(*) FILTER (WHERE key = '' OR chorus OR section)
                  OVER (ORDER BY n) AS block
    FROM labels
  ), marked AS (
    -- Permit a blank line after a heading. A new heading ends the old one.
    SELECT *, lag(chorus, 1, false) OVER (ORDER BY n) AS follows_chorus
    FROM blocks WHERE key <> ''
  ), content AS (
    SELECT n, raw, key, dense_rank() OVER (ORDER BY block)::integer AS v,
           follows_chorus, lag(key) OVER (ORDER BY n) AS previous
    FROM marked WHERE NOT chorus AND NOT section
  ), verses AS (
    SELECT v, min(n) AS first, max(n) AS last, bool_or(follows_chorus) AS labeled,
           string_agg(raw, E'\n' ORDER BY n) AS text,
           array_agg(key ORDER BY n) AS signature
    FROM content GROUP BY v
  ), sections AS (
    SELECT *, labeled OR (first <> last AND count(*) OVER (PARTITION BY signature) > 1)
              AS refrain
    FROM verses
  ), repeated AS (
    -- A refrain may also be embedded in otherwise different verses. Ignore
    -- one-word interjections and consecutive copies within a single run.
    SELECT key FROM content
    WHERE key LIKE '% %' AND length(key) >= 8
    GROUP BY key
    HAVING min(v) <> max(v) OR count(*) FILTER (WHERE previous IS DISTINCT FROM key) > 1
  )
  SELECT c.v, c.n, c.n, s.refrain OR r.key IS NOT NULL, c.raw
  FROM content c JOIN sections s USING (v) LEFT JOIN repeated r USING (key)
  UNION ALL
  SELECT v, first, last, refrain, text FROM sections WHERE first <> last;
$$;

CREATE FUNCTION refresh_lyric_passages() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.lyrics IS NOT DISTINCT FROM OLD.lyrics THEN
      RETURN NULL;
    END IF;
    DELETE FROM song_lyric_passages WHERE song_id = NEW.id;
  END IF;
  INSERT INTO song_lyric_passages (song_id, verse_no, first_line, last_line, is_chorus, body)
  SELECT NEW.id, p.* FROM app_lyric_passages(NEW.lyrics) p;
  RETURN NULL;
END;
$$;

CREATE TRIGGER songs_lyric_passages AFTER INSERT OR UPDATE OF lyrics ON songs
  FOR EACH ROW EXECUTE FUNCTION refresh_lyric_passages();

INSERT INTO song_lyric_passages (song_id, verse_no, first_line, last_line, is_chorus, body)
SELECT s.id, p.* FROM songs s CROSS JOIN LATERAL app_lyric_passages(s.lyrics) p;
ANALYZE song_lyric_passages;
