ALTER TABLE students
  ADD COLUMN IF NOT EXISTS username text;

UPDATE students
SET username = LEFT(first_name, 45) || '-' || REPLACE(id::text, '-', '')
WHERE username IS NULL;

ALTER TABLE students
  ALTER COLUMN username SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS students_username_ci_uq
  ON students (LOWER(username));
