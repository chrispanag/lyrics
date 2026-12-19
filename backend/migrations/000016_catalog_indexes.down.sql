CREATE INDEX song_credits_person_idx ON song_credits (person_id, role);
CREATE INDEX recording_credits_person_idx ON recording_credits (person_id);
DROP INDEX song_credits_person_song_idx;
DROP INDEX recording_credits_person_recording_idx;
