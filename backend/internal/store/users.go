package store

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const userColumns = `id, prelude_user_id, email, display_name, role, email_verified_at,
	avatar_updated_at, created_at, updated_at`

func scanUser(row pgx.Row, u *User) error {
	return row.Scan(&u.ID, &u.PreludeUserID, &u.Email, &u.DisplayName, &u.Role,
		&u.EmailVerifiedAt, &u.AvatarUpdatedAt, &u.CreatedAt, &u.UpdatedAt)
}

func (s *Store) GetUserByPreludeID(ctx context.Context, preludeID string) (*User, error) {
	var u User
	query := "SELECT " + userColumns + " FROM users WHERE prelude_user_id = $1"
	if err := scanUser(s.pool.QueryRow(ctx, query, preludeID), &u); err != nil {
		return nil, translateErr(err)
	}
	return &u, nil
}

func (s *Store) GetUser(ctx context.Context, id uuid.UUID) (*User, error) {
	var u User
	query := "SELECT " + userColumns + " FROM users WHERE id = $1"
	if err := scanUser(s.pool.QueryRow(ctx, query, id), &u); err != nil {
		return nil, translateErr(err)
	}
	return &u, nil
}

func (s *Store) ProvisionUser(ctx context.Context, preludeID, email string, role Role) (*User, error) {
	email = strings.ToLower(strings.TrimSpace(email))
	if role == "" {
		role = RoleUser
	}

	var user User
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		err := scanUser(tx.QueryRow(ctx, `
			INSERT INTO users (prelude_user_id, email, role)
			VALUES ($1, $2, $3)
			ON CONFLICT (prelude_user_id) DO UPDATE
			  SET email = EXCLUDED.email
			RETURNING `+userColumns, preludeID, email, role), &user)
		if err != nil {
			if isUniqueViolation(err, "users_email_key") {
				return fmt.Errorf("provision user %q: %w", email, ErrEmailTaken)
			}
			return fmt.Errorf("provision user: %w", translateErr(err))
		}

		_, err = tx.Exec(ctx, `
			INSERT INTO lists (owner_id, name, is_default)
			VALUES ($1, 'Favorites', true)
			ON CONFLICT DO NOTHING`, user.ID)
		if err != nil {
			return fmt.Errorf("create default list: %w", translateErr(err))
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return &user, nil
}

func (s *Store) CreateUserRecord(ctx context.Context, preludeID, email string, displayName *string, role Role) (*User, error) {
	user, err := s.ProvisionUser(ctx, preludeID, email, role)
	if err != nil {
		return nil, err
	}
	if displayName != nil && strings.TrimSpace(*displayName) != "" {
		return s.UpdateProfile(ctx, user.ID, displayName)
	}
	return user, nil
}

func (s *Store) UpdateProfile(ctx context.Context, id uuid.UUID, displayName *string) (*User, error) {
	var u User
	err := scanUser(s.pool.QueryRow(ctx, `
		UPDATE users SET display_name = $2 WHERE id = $1
		RETURNING `+userColumns, id, displayName), &u)
	if err != nil {
		return nil, translateErr(err)
	}
	return &u, nil
}

func (s *Store) SetAvatar(ctx context.Context, id uuid.UUID, contentType string, image []byte) (*User, error) {
	var u User
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			INSERT INTO user_avatars (user_id, content_type, image)
			VALUES ($1, $2, $3)
			ON CONFLICT (user_id) DO UPDATE
			  SET content_type = EXCLUDED.content_type, image = EXCLUDED.image`,
			id, contentType, image); err != nil {
			return fmt.Errorf("store avatar: %w", err)
		}
		return scanUser(tx.QueryRow(ctx, `
			UPDATE users SET avatar_updated_at = now() WHERE id = $1
			RETURNING `+userColumns, id), &u)
	})
	if err != nil {
		return nil, translateErr(err)
	}
	return &u, nil
}

func (s *Store) ClearAvatar(ctx context.Context, id uuid.UUID) (*User, error) {
	var u User
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx,
			`DELETE FROM user_avatars WHERE user_id = $1`, id); err != nil {
			return fmt.Errorf("delete avatar: %w", err)
		}
		return scanUser(tx.QueryRow(ctx, `
			UPDATE users SET avatar_updated_at = NULL WHERE id = $1
			RETURNING `+userColumns, id), &u)
	})
	if err != nil {
		return nil, translateErr(err)
	}
	return &u, nil
}

func (s *Store) Avatar(ctx context.Context, id uuid.UUID) (*Avatar, error) {
	var a Avatar
	var updatedAt *time.Time
	err := s.pool.QueryRow(ctx, `
		SELECT a.content_type, a.image, u.avatar_updated_at
		FROM user_avatars a
		JOIN users u ON u.id = a.user_id
		WHERE a.user_id = $1`, id).Scan(&a.ContentType, &a.Image, &updatedAt)
	if err != nil {
		return nil, translateErr(err)
	}
	if updatedAt == nil {
		return nil, fmt.Errorf("%w: avatar row for %s has no version", ErrNotFound, id)
	}
	a.UpdatedAt = *updatedAt
	return &a, nil
}

func (s *Store) SetRole(ctx context.Context, id uuid.UUID, role Role) (*User, error) {
	if !role.Valid() {
		return nil, fmt.Errorf("%w: invalid role %q", ErrInvalid, role)
	}
	var u User
	err := scanUser(s.pool.QueryRow(ctx, `
		UPDATE users SET role = $2 WHERE id = $1
		RETURNING `+userColumns, id, role), &u)
	if err != nil {
		return nil, translateErr(err)
	}
	return &u, nil
}

func (s *Store) CountAdmins(ctx context.Context) (int, error) {
	return s.count(ctx, "count admins", `SELECT count(*) FROM users WHERE role = 'admin'`)
}

type UserFilter struct {
	Query  string
	Role   Role
	Limit  int
	Offset int
}

func (s *Store) ListUsers(ctx context.Context, f UserFilter) ([]User, int, error) {
	f.Limit = clampLimit(f.Limit)

	a := &args{}
	conds := []string{"TRUE"}
	if q := strings.TrimSpace(f.Query); q != "" {
		p := a.next("%" + escapeLike(strings.ToLower(q)) + "%")
		conds = append(conds, fmt.Sprintf(
			"(email LIKE %[1]s ESCAPE '%[2]s' OR lower(coalesce(display_name, '')) LIKE %[1]s ESCAPE '%[2]s')",
			p, likeEscape))
	}
	if f.Role != "" {
		conds = append(conds, "role = "+a.next(string(f.Role)))
	}
	where := strings.Join(conds, " AND ")

	total, err := s.count(ctx, "count users", "SELECT count(*) FROM users WHERE "+where, a.values...)
	if err != nil {
		return nil, 0, err
	}

	query := fmt.Sprintf(
		"SELECT %s FROM users WHERE %s ORDER BY created_at DESC, id ASC LIMIT %s OFFSET %s",
		userColumns, where, a.next(f.Limit), a.next(f.Offset))

	users, err := queryAll(ctx, s, "users", query, scanUser, a.values...)
	return users, total, err
}

func (s *Store) DeleteUser(ctx context.Context, id uuid.UUID) error {
	return s.execExpectingRow(ctx, "delete user", `DELETE FROM users WHERE id = $1`, id)
}

func IsNotFound(err error) bool { return errors.Is(err, ErrNotFound) }

func IsConflict(err error) bool { return errors.Is(err, ErrConflict) }

func IsInUse(err error) bool { return errors.Is(err, ErrInUse) }

func IsInvalid(err error) bool { return errors.Is(err, ErrInvalid) }

func IsEmailTaken(err error) bool { return errors.Is(err, ErrEmailTaken) }
