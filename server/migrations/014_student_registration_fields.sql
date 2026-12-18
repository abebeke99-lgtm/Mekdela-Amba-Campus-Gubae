ALTER TABLE students
  ADD COLUMN IF NOT EXISTS title text,
  ADD COLUMN IF NOT EXISTS middle_name text;

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'students_title_ck'
      AND conrelid = 'students'::regclass
  ) THEN
    ALTER TABLE students
      ADD CONSTRAINT students_title_ck
      CHECK (title IS NULL OR title IN ('ኔኖ', 'ደቆን', 'ካሃን'));
  END IF;
END
$migration$;
