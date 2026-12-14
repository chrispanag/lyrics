ALTER TABLE genres DROP COLUMN description;
ALTER TABLE people
  DROP COLUMN photo_updated_at, DROP COLUMN photo,
  DROP COLUMN death_date, DROP COLUMN birth_date,
  DROP COLUMN nicknames, DROP COLUMN bio;
