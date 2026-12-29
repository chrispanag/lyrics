ALTER TABLE users ADD COLUMN avatar_updated_at timestamptz;

CREATE TABLE user_avatars (
  user_id      uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  content_type text  NOT NULL,
  image        bytea NOT NULL CHECK (length(image) > 0)
);
