-- Run with psql against the application database. No extensions required.
BEGIN READ ONLY;
SET LOCAL statement_timeout = '10s';

SELECT datname, stats_reset, numbackends, deadlocks, temp_files,
       pg_size_pretty(temp_bytes) AS temp_written
FROM pg_stat_database
WHERE datname = current_database();

SELECT relname, n_live_tup, n_dead_tup, n_mod_since_analyze,
       last_autovacuum, last_autoanalyze, last_vacuum, last_analyze,
       pg_size_pretty(pg_total_relation_size(relid)) AS total_size
FROM pg_stat_user_tables
WHERE schemaname = 'public'
ORDER BY n_dead_tup DESC, relname;

-- Low usage alone is not grounds to drop a constraint or a rare lookup index.
SELECT i.relname, i.indexrelname, i.idx_scan, i.last_idx_scan,
       i.idx_tup_read, i.idx_tup_fetch, p.indisunique, p.indisvalid,
       pg_size_pretty(pg_relation_size(i.indexrelid)) AS index_size
FROM pg_stat_user_indexes i
JOIN pg_index p ON p.indexrelid = i.indexrelid
WHERE i.schemaname = 'public'
ORDER BY pg_relation_size(i.indexrelid) DESC, i.indexrelname;
COMMIT;
