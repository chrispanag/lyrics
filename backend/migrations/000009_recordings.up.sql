CREATE TABLE recordings (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  song_id           uuid        NOT NULL REFERENCES songs (id) ON DELETE CASCADE,

  label             text,

  youtube_url       text,
  youtube_video_id  text,
  release_year      int         CHECK (release_year BETWEEN 1000 AND 2200),
  notes             text,

  is_first          boolean     NOT NULL DEFAULT false,
  position          int         NOT NULL DEFAULT 0,

  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX recordings_song_idx ON recordings (song_id, position);

CREATE UNIQUE INDEX recordings_one_first_per_song ON recordings (song_id) WHERE is_first;

CREATE TRIGGER recordings_set_updated_at
  BEFORE UPDATE ON recordings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE recording_credits (
  recording_id uuid NOT NULL REFERENCES recordings (id) ON DELETE CASCADE,
  person_id    uuid NOT NULL REFERENCES people (id)     ON DELETE RESTRICT,
  position     int  NOT NULL DEFAULT 0,
  PRIMARY KEY (recording_id, person_id)
);

CREATE INDEX recording_credits_person_idx ON recording_credits (person_id);

CREATE OR REPLACE FUNCTION refresh_songs_denorm(p_song_ids uuid[]) RETURNS void
LANGUAGE sql AS $$
  UPDATE songs s SET
    credits_text = coalesce((
      SELECT string_agg(name, ' ' ORDER BY name)
      FROM (
        SELECT p.name
        FROM song_credits sc
        JOIN people p ON p.id = sc.person_id
        WHERE sc.song_id = s.id
        UNION
        SELECT p.name
        FROM recordings r
        JOIN recording_credits rc ON rc.recording_id = r.id
        JOIN people p             ON p.id = rc.person_id
        WHERE r.song_id = s.id
      ) AS distinct_names
    ), ''),
    genres_text = coalesce((
      SELECT string_agg(g.name, ' ' ORDER BY g.name)
      FROM song_genres sg
      JOIN genres g ON g.id = sg.genre_id
      WHERE sg.song_id = s.id
    ), ''),
    (youtube_url, youtube_video_id, release_year) = (
      SELECT r.youtube_url, r.youtube_video_id, r.release_year
      FROM recordings r
      WHERE r.song_id = s.id
      ORDER BY r.is_first DESC, r.release_year ASC NULLS LAST, r.position ASC, r.id
      LIMIT 1
    )
  WHERE s.id = ANY (p_song_ids);
$$;

CREATE OR REPLACE FUNCTION songs_denorm_from_recordings() RETURNS trigger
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

CREATE OR REPLACE FUNCTION songs_denorm_from_recording_credits() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  rids uuid[] := ARRAY[]::uuid[];
BEGIN
  IF TG_OP <> 'INSERT' THEN rids := rids || OLD.recording_id; END IF;
  IF TG_OP <> 'DELETE' THEN rids := rids || NEW.recording_id; END IF;
  PERFORM refresh_songs_denorm(ARRAY(
    SELECT DISTINCT song_id FROM recordings WHERE id = ANY (rids)
  ));
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION songs_denorm_from_person_rename() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.name IS DISTINCT FROM NEW.name THEN
    PERFORM refresh_songs_denorm(ARRAY(
      SELECT song_id FROM song_credits WHERE person_id = NEW.id
      UNION
      SELECT r.song_id
      FROM recording_credits rc
      JOIN recordings r ON r.id = rc.recording_id
      WHERE rc.person_id = NEW.id
    ));
  END IF;
  RETURN NULL;
END;
$$;

WITH source AS (
  SELECT s.id AS song_id, s.youtube_url, s.youtube_video_id, s.release_year
  FROM songs s
  WHERE s.youtube_url IS NOT NULL
     OR s.youtube_video_id IS NOT NULL
     OR s.release_year IS NOT NULL
     OR EXISTS (
          SELECT 1 FROM song_credits sc
          WHERE sc.song_id = s.id AND sc.role IN ('artist', 'performer')
        )
),
new_recordings AS (
  INSERT INTO recordings (song_id, youtube_url, youtube_video_id, release_year, is_first, position)
  SELECT song_id, youtube_url, youtube_video_id, release_year, true, 0
  FROM source
  RETURNING id, song_id
),
moved AS (
  SELECT DISTINCT ON (nr.id, sc.person_id)
         nr.id AS recording_id,
         sc.person_id,
         CASE sc.role WHEN 'artist' THEN 0 ELSE 1 END AS role_rank,
         sc.position AS old_position,
         p.name
  FROM new_recordings nr
  JOIN song_credits sc ON sc.song_id = nr.song_id AND sc.role IN ('artist', 'performer')
  JOIN people p        ON p.id = sc.person_id
  ORDER BY nr.id, sc.person_id, role_rank, sc.position
)
INSERT INTO recording_credits (recording_id, person_id, position)
SELECT recording_id,
       person_id,
       row_number() OVER (PARTITION BY recording_id ORDER BY role_rank, old_position, name) - 1
FROM moved;

DELETE FROM song_credits WHERE role IN ('artist', 'performer');

ALTER TABLE song_credits DROP CONSTRAINT song_credits_role_check;
ALTER TABLE song_credits ADD CONSTRAINT song_credits_role_check
  CHECK (role IN ('composer', 'lyricist'));

CREATE TRIGGER recordings_denorm
  AFTER INSERT OR UPDATE OR DELETE ON recordings
  FOR EACH ROW EXECUTE FUNCTION songs_denorm_from_recordings();

CREATE TRIGGER recording_credits_denorm
  AFTER INSERT OR UPDATE OR DELETE ON recording_credits
  FOR EACH ROW EXECUTE FUNCTION songs_denorm_from_recording_credits();

SELECT refresh_songs_denorm(ARRAY(SELECT id FROM songs));
