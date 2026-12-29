CREATE FUNCTION app_search_sound(txt text) RETURNS text
LANGUAGE plpgsql IMMUTABLE STRICT PARALLEL SAFE AS $$
DECLARE
  k text := public.app_norm(txt);
BEGIN
  k := replace(replace(replace(replace(k, 'oy', 'ou'), 'ai', 'e'), 'ei', 'i'), 'oi', 'i');
  k := replace(replace(replace(replace(k, 'ου', 'ou'), 'αι', 'e'), 'ει', 'i'), 'οι', 'i');
  k := replace(replace(replace(replace(k, 'θ', 'th'), 'χ', 'ch'), 'ψ', 'ps'), 'ξ', 'x');
  k := translate(k, 'αβγδεζηικλμνοπρσςτυφω', 'avgdeziiklmnoprsstifo');
  k := regexp_replace(regexp_replace(k, '\mnt', 'd', 'g'), '\mmp', 'b', 'g');
  k := replace(replace(replace(replace(k, 'gg', 'ng'), 'ch', 'h'), 'ks', 'x'), 'y', 'i');
  RETURN regexp_replace(k, '([a-z])\1+', '\1', 'g');
END;
$$;

CREATE FUNCTION app_search_deletions(k text) RETURNS text[]
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT ARRAY(SELECT overlay(k placing '' from i for 1)
               FROM generate_series(1, length(k) + 1) i);
$$;

CREATE TABLE search_words (
  word text PRIMARY KEY,
  sound text COLLATE "C" GENERATED ALWAYS AS (app_search_sound(word)) STORED
);

CREATE FUNCTION app_search_words(v tsvector) RETURNS SETOF text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT w FROM unnest(tsvector_to_array(v)) w
  WHERE char_length(w) BETWEEN 2 AND 32 AND w COLLATE "C" ~ '^[a-zα-ω]+$';
$$;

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
