-- Private annotations never join public song reads or count as list saves.
CREATE TABLE personal_notes (
    owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    song_id uuid NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
    body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 12000),
    PRIMARY KEY (owner_id, song_id)
);
CREATE INDEX personal_notes_song_idx ON personal_notes(song_id);
