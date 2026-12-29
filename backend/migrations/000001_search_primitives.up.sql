CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;

CREATE OR REPLACE FUNCTION app_norm(txt text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT AS $$
  SELECT lower(public.unaccent('public.unaccent'::regdictionary, txt));
$$;

DROP TEXT SEARCH CONFIGURATION IF EXISTS app_simple;
CREATE TEXT SEARCH CONFIGURATION app_simple (COPY = simple);
ALTER TEXT SEARCH CONFIGURATION app_simple
  ALTER MAPPING FOR hword, hword_part, word WITH unaccent, simple;
