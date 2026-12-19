DROP TRIGGER catalog_songs_truncate ON songs;
DROP TRIGGER catalog_songs_delete ON songs;
DROP TRIGGER catalog_songs_insert ON songs;
DROP FUNCTION adjust_catalog_song_count();
DROP TABLE catalog_song_count;
