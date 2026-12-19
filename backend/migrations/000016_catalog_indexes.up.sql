-- Cover reverse lookups from a person to their songs and recordings.
-- Preserve the leading columns for existing role filters and FK checks.
CREATE INDEX song_credits_person_song_idx ON song_credits (person_id, role, song_id);
CREATE INDEX recording_credits_person_recording_idx ON recording_credits (person_id, recording_id);
DROP INDEX song_credits_person_idx;
DROP INDEX recording_credits_person_idx;
