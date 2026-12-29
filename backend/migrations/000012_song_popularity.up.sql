CREATE TABLE song_popularity (
  song_id      uuid PRIMARY KEY REFERENCES songs (id) ON DELETE CASCADE,
  anon_clicks  integer NOT NULL DEFAULT 0 CHECK (anon_clicks >= 0),
  user_clicks  integer NOT NULL DEFAULT 0 CHECK (user_clicks >= 0),
  list_adds    integer NOT NULL DEFAULT 0 CHECK (list_adds >= 0),
  list_users   integer NOT NULL DEFAULT 0 CHECK (list_users >= 0),
  score        integer NOT NULL DEFAULT 0 CHECK (score >= 0),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX song_popularity_score_idx ON song_popularity (score DESC, song_id);

CREATE TABLE song_clicks (
  song_id         uuid        NOT NULL REFERENCES songs (id) ON DELETE CASCADE,
  actor_key       text        NOT NULL CHECK (length(actor_key) > 0),
  authenticated   boolean     NOT NULL,
  last_counted_at timestamptz NOT NULL,
  PRIMARY KEY (song_id, actor_key)
);

CREATE OR REPLACE FUNCTION song_popularity_score(
  anon_clicks integer,
  user_clicks integer,
  list_adds integer,
  list_users integer
) RETURNS integer
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT anon_clicks + user_clicks + 3 * list_adds + 10 * list_users;
$$;

CREATE OR REPLACE FUNCTION record_song_click(
  p_song_id uuid,
  p_actor_key text,
  p_authenticated boolean
) RETURNS boolean
LANGUAGE plpgsql AS $$
DECLARE
  counted boolean;
  anon_inc integer := CASE WHEN p_authenticated THEN 0 ELSE 1 END;
  user_inc integer := CASE WHEN p_authenticated THEN 1 ELSE 0 END;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM songs WHERE id = p_song_id) THEN
    RETURN NULL;
  END IF;

  INSERT INTO song_clicks (song_id, actor_key, authenticated, last_counted_at)
  VALUES (p_song_id, p_actor_key, p_authenticated, now())
  ON CONFLICT (song_id, actor_key) DO UPDATE
    SET last_counted_at = now(),
        authenticated = EXCLUDED.authenticated
    WHERE song_clicks.last_counted_at < now() - interval '30 minutes'
  RETURNING true INTO counted;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  INSERT INTO song_popularity AS sp (song_id, anon_clicks, user_clicks, score)
  VALUES (
    p_song_id,
    anon_inc,
    user_inc,
    song_popularity_score(anon_inc, user_inc, 0, 0)
  )
  ON CONFLICT (song_id) DO UPDATE SET
    anon_clicks = sp.anon_clicks + anon_inc,
    user_clicks = sp.user_clicks + user_inc,
    score = song_popularity_score(
      sp.anon_clicks + anon_inc,
      sp.user_clicks + user_inc,
      sp.list_adds,
      sp.list_users),
    updated_at = now();

  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION song_popularity_from_list_item() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  sid   uuid := COALESCE(NEW.song_id, OLD.song_id);
  adds  integer;
  users integer;
BEGIN
  SELECT
    COALESCE(sp.list_adds, 0) + CASE WHEN TG_OP = 'INSERT' THEN 1 ELSE 0 END,
    (
      SELECT count(DISTINCT l.owner_id)::integer
      FROM list_items li
      JOIN lists l ON l.id = li.list_id
      WHERE li.song_id = sid
    )
  INTO adds, users
  FROM songs s
  LEFT JOIN song_popularity sp ON sp.song_id = s.id
  WHERE s.id = sid;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  BEGIN
    INSERT INTO song_popularity (song_id, list_adds, list_users, score)
    VALUES (sid, adds, users, song_popularity_score(0, 0, adds, users))
    ON CONFLICT (song_id) DO UPDATE SET
      list_adds = EXCLUDED.list_adds,
      list_users = EXCLUDED.list_users,
      score = song_popularity_score(
        song_popularity.anon_clicks,
        song_popularity.user_clicks,
        EXCLUDED.list_adds,
        EXCLUDED.list_users),
      updated_at = now();
  EXCEPTION
    WHEN foreign_key_violation THEN
      NULL;
  END;

  RETURN NULL;
END;
$$;

CREATE TRIGGER list_items_popularity
  AFTER INSERT OR DELETE ON list_items
  FOR EACH ROW EXECUTE FUNCTION song_popularity_from_list_item();

INSERT INTO song_popularity (song_id, list_adds, list_users, score)
SELECT
  li.song_id,
  count(*)::integer,
  count(DISTINCT l.owner_id)::integer,
  song_popularity_score(0, 0, count(*)::integer, count(DISTINCT l.owner_id)::integer)
FROM list_items li
JOIN lists l ON l.id = li.list_id
GROUP BY li.song_id;
