CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TABLE users (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prelude_user_id  text        NOT NULL UNIQUE,
  email            text        NOT NULL UNIQUE,
  display_name     text,
  role             text        NOT NULL DEFAULT 'user'
                     CHECK (role IN ('user', 'contributor', 'admin')),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT users_email_lowercase CHECK (email = lower(email))
);

CREATE TRIGGER users_set_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE people (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name             text        NOT NULL CHECK (length(btrim(name)) > 0),
  normalized_name  text        GENERATED ALWAYS AS (app_norm(name)) STORED,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX people_normalized_name_key ON people (normalized_name);

CREATE TRIGGER people_set_updated_at
  BEFORE UPDATE ON people
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE genres (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text        NOT NULL CHECK (length(btrim(name)) > 0),
  slug        text        NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER genres_set_updated_at
  BEFORE UPDATE ON genres
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE songs (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title             text        NOT NULL CHECK (length(btrim(title)) > 0),
  alt_title         text,
  lyrics            text        NOT NULL DEFAULT '',
  language          text        NOT NULL DEFAULT 'el'
                      CHECK (language ~ '^[a-z]{2}$'),
  youtube_url       text,
  youtube_video_id  text,
  release_year      int         CHECK (release_year BETWEEN 1000 AND 2200),
  notes             text,

  credits_text      text        NOT NULL DEFAULT '',
  genres_text       text        NOT NULL DEFAULT '',

  created_by        uuid        REFERENCES users (id) ON DELETE SET NULL,
  updated_by        uuid        REFERENCES users (id) ON DELETE SET NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER songs_set_updated_at
  BEFORE UPDATE ON songs
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX songs_created_at_idx ON songs (created_at DESC);
CREATE INDEX songs_language_idx   ON songs (language);
CREATE INDEX songs_created_by_idx ON songs (created_by);
CREATE INDEX songs_title_sort_idx ON songs (app_norm(title));

CREATE TABLE song_credits (
  song_id    uuid NOT NULL REFERENCES songs (id)  ON DELETE CASCADE,
  person_id  uuid NOT NULL REFERENCES people (id) ON DELETE RESTRICT,
  role       text NOT NULL CHECK (role IN ('artist', 'composer', 'lyricist', 'performer')),
  position   int  NOT NULL DEFAULT 0,
  PRIMARY KEY (song_id, person_id, role)
);

CREATE INDEX song_credits_person_idx    ON song_credits (person_id, role);
CREATE INDEX song_credits_role_idx      ON song_credits (role);
CREATE INDEX song_credits_song_pos_idx  ON song_credits (song_id, role, position);

CREATE TABLE song_genres (
  song_id   uuid NOT NULL REFERENCES songs (id)  ON DELETE CASCADE,
  genre_id  uuid NOT NULL REFERENCES genres (id) ON DELETE CASCADE,
  PRIMARY KEY (song_id, genre_id)
);

CREATE INDEX song_genres_genre_idx ON song_genres (genre_id);
