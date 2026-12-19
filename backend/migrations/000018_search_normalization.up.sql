-- Compute the strings used for fuzzy matching, ranking and tie-breaking
-- on write, using the same normalization as the weighted vector. One ALTER
-- rewrites songs once. Rebuild the dependent indexes on the stored values.
DROP INDEX songs_title_trgm_idx, songs_credits_trgm_idx, songs_title_sort_idx;
ALTER TABLE songs
    ADD COLUMN normalized_title text GENERATED ALWAYS AS (public.app_norm(title)) STORED,
    ADD COLUMN normalized_credits text GENERATED ALWAYS AS (public.app_norm(credits_text)) STORED;
CREATE INDEX songs_title_trgm_idx ON songs USING GIN (normalized_title gin_trgm_ops);
CREATE INDEX songs_credits_trgm_idx ON songs USING GIN (normalized_credits gin_trgm_ops);
CREATE INDEX songs_title_sort_idx ON songs (normalized_title);
ANALYZE songs;
