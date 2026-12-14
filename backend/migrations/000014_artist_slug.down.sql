DROP TRIGGER people_set_slug ON people;
DROP FUNCTION people_assign_slug();
DROP FUNCTION app_artist_free_slug(text);
ALTER TABLE people DROP COLUMN slug;
