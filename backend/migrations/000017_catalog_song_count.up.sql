LOCK TABLE songs IN SHARE ROW EXCLUSIVE MODE;
CREATE TABLE catalog_song_count (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    total bigint NOT NULL CHECK (total >= 0)
);
INSERT INTO catalog_song_count (total) SELECT count(*) FROM songs;

CREATE FUNCTION adjust_catalog_song_count() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    delta bigint;
BEGIN
    IF TG_OP = 'TRUNCATE' THEN
        UPDATE catalog_song_count SET total = 0;
    ELSE
        SELECT count(*) INTO delta FROM changed_songs;
        IF delta > 0 THEN
            UPDATE catalog_song_count
            SET total = total + CASE WHEN TG_OP = 'INSERT' THEN delta ELSE -delta END;
        END IF;
    END IF;
    RETURN NULL;
END;
$$;

CREATE TRIGGER catalog_songs_insert AFTER INSERT ON songs
    REFERENCING NEW TABLE AS changed_songs
    FOR EACH STATEMENT EXECUTE FUNCTION adjust_catalog_song_count();
CREATE TRIGGER catalog_songs_delete AFTER DELETE ON songs
    REFERENCING OLD TABLE AS changed_songs
    FOR EACH STATEMENT EXECUTE FUNCTION adjust_catalog_song_count();
CREATE TRIGGER catalog_songs_truncate AFTER TRUNCATE ON songs
    FOR EACH STATEMENT EXECUTE FUNCTION adjust_catalog_song_count();
