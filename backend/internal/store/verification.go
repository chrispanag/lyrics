package store

import (
	"context"

	"github.com/google/uuid"
)

func (s *Store) MarkEmailVerified(ctx context.Context, userID uuid.UUID) (*User, error) {
	var user User
	if err := scanUser(s.pool.QueryRow(ctx, `
		UPDATE users SET email_verified_at = coalesce(email_verified_at, now())
		WHERE id = $1
		RETURNING `+userColumns, userID), &user); err != nil {
		return nil, translateErr(err)
	}
	return &user, nil
}
