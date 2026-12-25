ALTER TABLE students
  ADD COLUMN IF NOT EXISTS spiritual_name text,
  ADD COLUMN IF NOT EXISTS birth_year integer;

ALTER TABLE admins
  ADD COLUMN IF NOT EXISTS spiritual_name text,
  ADD COLUMN IF NOT EXISTS birth_year integer;
