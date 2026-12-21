DROP TRIGGER songs_learn_search_words ON songs;
DROP FUNCTION learn_search_words();
DROP TABLE search_words;
DROP FUNCTION app_search_words(tsvector);
DROP FUNCTION app_search_deletions(text);
DROP FUNCTION app_search_sound(text);
