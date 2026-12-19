-- Dropping the columns also removes the indexes that depend on them.
ALTER TABLE songs DROP COLUMN normalized_title, DROP COLUMN normalized_credits;
CREATE INDEX songs_title_trgm_idx ON songs USING GIN (app_norm(title) gin_trgm_ops);
CREATE INDEX songs_credits_trgm_idx ON songs USING GIN (app_norm(credits_text) gin_trgm_ops);
CREATE INDEX songs_title_sort_idx ON songs (app_norm(title));
ANALYZE songs;
