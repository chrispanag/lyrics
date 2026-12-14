-- Keep artist addresses stable across spelling corrections. Reuse the song
-- transliteration rules, but allocate names in a separate namespace.
ALTER TABLE people ADD COLUMN slug text UNIQUE
  CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');

CREATE FUNCTION app_artist_free_slug(display_name text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
  base text := coalesce(nullif(app_slugify(display_name), ''), 'artist');
  candidate text := base;
  suffix integer := 1;
BEGIN
  WHILE EXISTS (SELECT 1 FROM people WHERE slug = candidate) LOOP
    suffix := suffix + 1;
    candidate := base || '-' || suffix;
  END LOOP;
  RETURN candidate;
END;
$$;

ALTER TABLE people DISABLE TRIGGER people_set_updated_at;
DO $$
DECLARE
  artist record;
BEGIN
  FOR artist IN SELECT id, name FROM people ORDER BY created_at, id LOOP
    UPDATE people SET slug = app_artist_free_slug(artist.name) WHERE id = artist.id;
  END LOOP;
END;
$$;
ALTER TABLE people ENABLE TRIGGER people_set_updated_at;
ALTER TABLE people ALTER COLUMN slug SET NOT NULL;

CREATE FUNCTION people_assign_slug() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.slug IS NULL THEN
    -- A literal name can also collide with a generated suffix.
    PERFORM pg_advisory_xact_lock(hashtext('people.slug'));
    NEW.slug := app_artist_free_slug(NEW.name);
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER people_set_slug BEFORE INSERT ON people
  FOR EACH ROW EXECUTE FUNCTION people_assign_slug();
