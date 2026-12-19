package store

import (
	"context"
	"log/slog"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/christos/lyrics/backend/internal/httpx"
)

// Measure through Rows.Close, including result consumption. Never log SQL,
// arguments, error text or returned data. Request IDs link back to HTTP logs.
type (
	slowQueryTracer struct{ threshold time.Duration }
	queryStartKey   struct{}
	queryStart      struct {
		at  time.Time
		sql string
	}
)

func (slowQueryTracer) TraceQueryStart(ctx context.Context, _ *pgx.Conn, data pgx.TraceQueryStartData) context.Context {
	return context.WithValue(ctx, queryStartKey{}, queryStart{time.Now(), data.SQL})
}

func (tr slowQueryTracer) TraceQueryEnd(ctx context.Context, _ *pgx.Conn, data pgx.TraceQueryEndData) {
	start, ok := ctx.Value(queryStartKey{}).(queryStart)
	if ok {
		tr.record(ctx, start.at, start.sql, data.Err)
	}
}

func (slowQueryTracer) TraceBatchStart(ctx context.Context, _ *pgx.Conn, _ pgx.TraceBatchStartData) context.Context {
	return ctx
}

func (tr slowQueryTracer) TraceBatchQuery(ctx context.Context, _ *pgx.Conn, data pgx.TraceBatchQueryData) {
	tr.record(ctx, data.ReadStartTime, data.SQL, data.Err)
}

func (slowQueryTracer) TraceBatchEnd(context.Context, *pgx.Conn, pgx.TraceBatchEndData) {}

func (tr slowQueryTracer) record(ctx context.Context, start time.Time, sql string, err error) {
	elapsed := time.Since(start)
	if start.IsZero() || elapsed < tr.threshold {
		return
	}
	operation := "other"
	switch {
	case strings.Contains(sql, "ts_rank_cd"):
		operation = "song search"
	case strings.Contains(sql, "SELECT count(*)"):
		operation = "count"
	case strings.Contains(sql, "FROM songs "):
		operation = "songs"
	case strings.Contains(sql, "FROM people "):
		operation = "people"
	case strings.Contains(sql, "FROM recording"):
		operation = "recordings"
	case strings.Contains(sql, "FROM song_"):
		operation = "song relations"
	}
	slog.WarnContext(ctx, "slow database query", "operation", operation, "elapsed_ms", elapsed.Milliseconds(), "failed", err != nil, "request_id", httpx.RequestIDFrom(ctx))
}
