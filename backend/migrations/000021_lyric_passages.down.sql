DROP TRIGGER songs_lyric_passages ON songs;
DROP FUNCTION refresh_lyric_passages();
DROP FUNCTION app_lyric_passages(text);
DROP FUNCTION app_lyric_density(tsvector, tsquery[]);
DROP TABLE song_lyric_passages;
