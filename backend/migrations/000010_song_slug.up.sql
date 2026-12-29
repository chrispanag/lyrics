CREATE OR REPLACE FUNCTION app_slugify(txt text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT AS $$
  SELECT trim(both '-' from regexp_replace(
    translate(
      replace(replace(replace(
        public.app_norm(txt),
      'θ', 'th'), 'χ', 'ch'), 'ψ', 'ps'),
      'αβγδεζηικλμνξοπρσςτυφω',
      'avgdeziiklmnxoprsstyfo'),
    '[^a-z0-9]+', '-', 'g'));
$$;

CREATE OR REPLACE FUNCTION app_song_slug_reserved(slug text) RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT AS $$
  SELECT slug = 'new'
      OR slug ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      OR slug ~ '^[0-9a-f]{32}$';
$$;

ALTER TABLE songs ADD COLUMN slug text;

CREATE OR REPLACE FUNCTION app_song_slug_base(title text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT AS $$
  SELECT coalesce(nullif(app_slugify(title), ''), 'song');
$$;

CREATE OR REPLACE FUNCTION app_song_free_slug(base text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
  candidate text := base;
  n         int  := 1;
BEGIN
  WHILE app_song_slug_reserved(candidate)
        OR EXISTS (SELECT 1 FROM songs WHERE slug = candidate) LOOP
    n := n + 1;
    candidate := base || '-' || n;
  END LOOP;
  RETURN candidate;
END;
$$;

ALTER TABLE songs DISABLE TRIGGER songs_set_updated_at;

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN SELECT id FROM songs ORDER BY created_at, id LOOP
    UPDATE songs SET slug = app_song_free_slug(app_song_slug_base(title))
    WHERE id = r.id;
  END LOOP;
END;
$$;

ALTER TABLE songs ENABLE TRIGGER songs_set_updated_at;

ALTER TABLE songs ALTER COLUMN slug SET NOT NULL;

ALTER TABLE songs ADD CONSTRAINT songs_slug_check
  CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');

CREATE UNIQUE INDEX songs_slug_key ON songs (slug);

CREATE OR REPLACE FUNCTION songs_assign_slug() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  base text;
BEGIN
  IF NEW.slug IS NOT NULL THEN
    RETURN NEW;
  END IF;

  base := app_song_slug_base(NEW.title);

  PERFORM pg_advisory_xact_lock(hashtext('songs.slug:' || base));

  NEW.slug := app_song_free_slug(base);
  RETURN NEW;
END;
$$;

CREATE TRIGGER songs_set_slug
  BEFORE INSERT ON songs
  FOR EACH ROW EXECUTE FUNCTION songs_assign_slug();
