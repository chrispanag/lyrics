// Command reconcile-words repairs the spelling vocabulary after bulk edits.
package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/christos/lyrics/backend/internal/store"
)

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "reconcile-words:", err)
		os.Exit(1)
	}
}

func run() error {
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		return errors.New("set DATABASE_URL to the target catalog")
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	ctx, cancel := context.WithTimeout(ctx, 2*time.Minute)
	defer cancel()
	st, err := store.New(ctx, url)
	if err != nil {
		return err
	}
	defer st.Close()
	added, removed, err := st.ReconcileSearchWords(ctx)
	if err != nil {
		return err
	}
	fmt.Printf("added %d words, removed %d obsolete words\n", added, removed)
	return nil
}
