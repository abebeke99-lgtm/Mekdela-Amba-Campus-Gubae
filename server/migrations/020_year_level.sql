CREATE OR REPLACE FUNCTION pg_temp.normalize_year_level(value text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $function$
  SELECT CASE
    WHEN value IS NULL OR btrim(value) = '' THEN NULL
    WHEN lower(btrim(value)) IN ('grade 12', '12th grade') THEN '12th Grade'
    WHEN lower(btrim(value)) = 'remedial' THEN 'Remedial'
    WHEN lower(btrim(value)) LIKE '%1st year%' THEN '1st Year'
    WHEN lower(btrim(value)) LIKE '%2nd year%' THEN '2nd Year'
    WHEN lower(btrim(value)) LIKE '%3rd year%' THEN '3rd Year'
    WHEN lower(btrim(value)) LIKE '%4th year%' THEN '4th Year'
    WHEN lower(btrim(value)) LIKE '%5th year%' THEN '5th Year'
    ELSE btrim(value)
  END
$function$;

ALTER TABLE students
  ADD COLUMN IF NOT EXISTS year_level text;

ALTER TABLE admins
  ADD COLUMN IF NOT EXISTS year_level text;

DO $migration$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM students s
    JOIN batch_sections bs ON bs.id = s.batch_section_id
    WHERE NULLIF(btrim(s.year_level), '') IS NOT NULL
      AND pg_temp.normalize_year_level(s.year_level) <> pg_temp.normalize_year_level(bs.name)
  ) THEN
    RAISE EXCEPTION 'Migration 020 found conflicting student year-level and batch-section data.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM admins a
    JOIN batch_sections bs ON bs.id = a.batch_section_id
    WHERE NULLIF(btrim(a.year_level), '') IS NOT NULL
      AND pg_temp.normalize_year_level(a.year_level) <> pg_temp.normalize_year_level(bs.name)
  ) THEN
    RAISE EXCEPTION 'Migration 020 found conflicting administrator year-level and batch-section data.';
  END IF;
END
$migration$;

UPDATE students s
SET year_level = pg_temp.normalize_year_level(bs.name)
FROM batch_sections bs
WHERE s.batch_section_id = bs.id
  AND NULLIF(btrim(s.year_level), '') IS NULL;

UPDATE students
SET year_level = pg_temp.normalize_year_level(year_level)
WHERE year_level IS NOT NULL;

UPDATE admins a
SET year_level = pg_temp.normalize_year_level(bs.name)
FROM batch_sections bs
WHERE a.batch_section_id = bs.id
  AND NULLIF(btrim(a.year_level), '') IS NULL;

UPDATE admins
SET year_level = pg_temp.normalize_year_level(year_level)
WHERE year_level IS NOT NULL;

DO $migration$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM students
    WHERE year_level IS NULL
       OR year_level NOT IN ('Remedial', '12th Grade', '1st Year', '2nd Year', '3rd Year', '4th Year', '5th Year')
  ) THEN
    RAISE EXCEPTION 'Migration 020 requires verified year-level values for every student; no fallback is applied.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM admins
    WHERE year_level IS NOT NULL
      AND year_level NOT IN ('Remedial', '12th Grade', '1st Year', '2nd Year', '3rd Year', '4th Year', '5th Year')
  ) THEN
    RAISE EXCEPTION 'Migration 020 found an unsupported administrator year-level value.';
  END IF;
END
$migration$;

ALTER TABLE students
  DROP CONSTRAINT IF EXISTS students_year_level_ck,
  DROP CONSTRAINT IF EXISTS students_year_level_department_ck,
  ALTER COLUMN year_level SET NOT NULL,
  ADD CONSTRAINT students_year_level_ck
    CHECK (year_level IN ('Remedial', '12th Grade', '1st Year', '2nd Year', '3rd Year', '4th Year', '5th Year')),
  ADD CONSTRAINT students_year_level_department_ck
    CHECK (year_level IN ('Remedial', '12th Grade') OR department_id IS NOT NULL);

ALTER TABLE admins
  DROP CONSTRAINT IF EXISTS admins_year_level_ck,
  ADD CONSTRAINT admins_year_level_ck
    CHECK (year_level IS NULL OR year_level IN ('Remedial', '12th Grade', '1st Year', '2nd Year', '3rd Year', '4th Year', '5th Year'));

CREATE INDEX IF NOT EXISTS students_year_level_idx ON students (year_level);
CREATE INDEX IF NOT EXISTS admins_year_level_idx ON admins (year_level);
