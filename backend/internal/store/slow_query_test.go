package store

import (
	"bytes"
	"errors"
	"log/slog"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
)

func TestSlowQueryWarnings(t *testing.T) {
	var out bytes.Buffer
	old := slog.Default()
	slog.SetDefault(slog.New(slog.NewJSONHandler(&out, nil)))
	t.Cleanup(func() { slog.SetDefault(old) })
	tr := slowQueryTracer{threshold: time.Hour}
	start := pgx.TraceQueryStartData{SQL: "SELECT ts_rank_cd(...) /* private SQL */", Args: []any{"private lyrics"}}
	ctx := tr.TraceQueryStart(t.Context(), nil, start)
	tr.TraceQueryEnd(ctx, nil, pgx.TraceQueryEndData{})
	if out.Len() != 0 {
		t.Fatal("logged a fast query")
	}
	tr.threshold = time.Nanosecond
	tr.TraceQueryEnd(ctx, nil, pgx.TraceQueryEndData{Err: errors.New("private error")})
	tr.TraceBatchQuery(ctx, nil, pgx.TraceBatchQueryData{SQL: "SELECT * FROM recordings WHERE private", ReadStartTime: time.Now().Add(-time.Second)})
	logs := out.String()
	if strings.Contains(logs, "private") || !strings.Contains(logs, `"operation":"song search"`) || !strings.Contains(logs, `"operation":"recordings"`) || !strings.Contains(logs, `"failed":true`) {
		t.Fatalf("unexpected warnings: %s", logs)
	}
}
