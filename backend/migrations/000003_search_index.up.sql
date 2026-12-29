CREATE OR REPLACE FUNCTION refresh_songs_denorm(p_song_ids uuid[]) RETURNS void
LANGUAGE sql AS $$
  UPDATE songs s SET
    credits_text = coalesce((
      SELECT string_agg(p.name, ' ' ORDER BY sc.role, sc.position, p.name)
      FROM song_credits sc
      JOIN people p ON p.id = sc.person_id
      WHERE sc.song_id = s.id
    ), ''),
    genres_text = coalesce((
      SELECT string_agg(g.name, ' ' ORDER BY g.name)
      FROM song_genres sg
      JOIN genres g ON g.id = sg.genre_id
      WHERE sg.song_id = s.id
    ), '')
  WHERE s.id = ANY (p_song_ids);
$$;

CREATE OR REPLACE FUNCTION songs_denorm_from_credits() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  ids uuid[] := ARRAY[]::uuid[];
BEGIN
  IF TG_OP <> 'INSERT' THEN ids := ids || OLD.song_id; END IF;
  IF TG_OP <> 'DELETE' THEN ids := ids || NEW.song_id; END IF;
  PERFORM refresh_songs_denorm(ids);
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION songs_denorm_from_genres() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  ids uuid[] := ARRAY[]::uuid[];
BEGIN
  IF TG_OP <> 'INSERT' THEN ids := ids || OLD.song_id; END IF;
  IF TG_OP <> 'DELETE' THEN ids := ids || NEW.song_id; END IF;
  PERFORM refresh_songs_denorm(ids);
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION songs_denorm_from_person_rename() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.name IS DISTINCT FROM NEW.name THEN
    PERFORM refresh_songs_denorm(
      ARRAY(SELECT song_id FROM song_credits WHERE person_id = NEW.id)
    );
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION songs_denorm_from_genre_rename() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.name IS DISTINCT FROM NEW.name THEN
    PERFORM refresh_songs_denorm(
      ARRAY(SELECT song_id FROM song_genres WHERE genre_id = NEW.id)
    );
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER song_credits_denorm
  AFTER INSERT OR UPDATE OR DELETE ON song_credits
  FOR EACH ROW EXECUTE FUNCTION songs_denorm_from_credits();

CREATE TRIGGER song_genres_denorm
  AFTER INSERT OR UPDATE OR DELETE ON song_genres
  FOR EACH ROW EXECUTE FUNCTION songs_denorm_from_genres();

CREATE TRIGGER people_rename_denorm
  AFTER UPDATE ON people
  FOR EACH ROW EXECUTE FUNCTION songs_denorm_from_person_rename();

CREATE TRIGGER genres_rename_denorm
  AFTER UPDATE ON genres
  FOR EACH ROW EXECUTE FUNCTION songs_denorm_from_genre_rename();

ALTER TABLE songs ADD COLUMN search_vector tsvector
GENERATED ALWAYS AS (
  setweight(to_tsvector('public.app_simple', app_norm(coalesce(title,        ''))), 'A') ||
  setweight(to_tsvector('public.app_simple', app_norm(coalesce(alt_title,    ''))), 'B') ||
  setweight(to_tsvector('public.app_simple', app_norm(coalesce(credits_text, ''))), 'B') ||
  setweight(to_tsvector('public.app_simple', app_norm(coalesce(genres_text,  ''))), 'C') ||
  setweight(to_tsvector('public.app_simple', app_norm(coalesce(lyrics,       ''))), 'D')
) STORED;

CREATE INDEX songs_search_vector_idx ON songs USING GIN (search_vector);

CREATE INDEX songs_title_trgm_idx   ON songs USING GIN (app_norm(title) gin_trgm_ops);
CREATE INDEX songs_credits_trgm_idx ON songs USING GIN (app_norm(credits_text) gin_trgm_ops);
CREATE INDEX people_name_trgm_idx   ON people USING GIN (normalized_name gin_trgm_ops);
