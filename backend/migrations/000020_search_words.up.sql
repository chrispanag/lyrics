-- A spelling belongs to the vocabulary, not to one particular song. Look up
-- alternate spellings here, then search the original weighted vector so that
-- positions, filters and highlighted text still refer to the real words.
-- Keep this deliberately lossy comparison separate from app_norm and URLs.
CREATE FUNCTION app_search_sound(txt text) RETURNS text
LANGUAGE plpgsql IMMUTABLE STRICT PARALLEL SAFE AS $$
DECLARE
  k text := public.app_norm(txt);
BEGIN
  k := replace(replace(replace(replace(k, 'oy', 'ou'), 'ai', 'e'), 'ei', 'i'), 'oi', 'i');
  k := replace(replace(replace(replace(k, 'ου', 'ou'), 'αι', 'e'), 'ει', 'i'), 'οι', 'i');
  k := replace(replace(replace(replace(k, 'θ', 'th'), 'χ', 'ch'), 'ψ', 'ps'), 'ξ', 'x');
  k := translate(k, 'αβγδεζηικλμνοπρσςτυφω', 'avgdeziiklmnoprsstifo');
  -- Greeklish variants: Dalaras / Ntalaras, hartino / chartino,
  -- feggari / fengari, kyriaki / kiriaki. Keep the original spelling for ranking.
  k := regexp_replace(regexp_replace(k, '\mnt', 'd', 'g'), '\mmp', 'b', 'g');
  k := replace(replace(replace(replace(k, 'gg', 'ng'), 'ch', 'h'), 'ks', 'x'), 'y', 'i');
  RETURN regexp_replace(k, '([a-z])\1+', '\1', 'g');
END;
$$;

-- Two words one edit apart share at least one of these keys, including
-- adjacent transpositions. The caller verifies the edit after the index scan.
CREATE FUNCTION app_search_deletions(k text) RETURNS text[]
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT ARRAY(SELECT overlay(k placing '' from i for 1)
               FROM generate_series(1, length(k) + 1) i);
$$;

CREATE TABLE search_words (
  word text PRIMARY KEY,
  sound text COLLATE "C" GENERATED ALWAYS AS (app_search_sound(word)) STORED
);

-- Only short alphabetic tokens participate in spelling correction. Numbers,
-- punctuation and long words remain searchable through the original vector.
CREATE FUNCTION app_search_words(v tsvector) RETURNS SETOF text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT w FROM unnest(tsvector_to_array(v)) w
  WHERE char_length(w) BETWEEN 2 AND 32 AND w COLLATE "C" ~ '^[a-zα-ω]+$';
$$;

-- The vocabulary is a cache, never a source of hits. A spelling left behind
-- by an edit cannot return a removed song. Avoid rewriting popular words
-- every time a new song is imported or its credits change.
CREATE FUNCTION learn_search_words() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO search_words (word)
  SELECT w FROM app_search_words(NEW.search_vector) w
  WHERE NOT EXISTS (SELECT FROM search_words WHERE word = w)
  ORDER BY w ON CONFLICT DO NOTHING;
  RETURN NULL;
END;
$$;

CREATE TRIGGER songs_learn_search_words
  AFTER INSERT OR UPDATE OF title, alt_title, lyrics, credits_text, genres_text ON songs
  FOR EACH ROW EXECUTE FUNCTION learn_search_words();

INSERT INTO search_words (word)
SELECT DISTINCT w FROM songs s CROSS JOIN LATERAL app_search_words(s.search_vector) w;

CREATE INDEX search_words_sound_idx ON search_words (sound, word);
CREATE INDEX search_words_deletions_idx ON search_words USING gin (app_search_deletions(sound));
