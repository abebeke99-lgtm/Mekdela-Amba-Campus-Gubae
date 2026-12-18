CREATE OR REPLACE FUNCTION pg_temp.normalize_year_level(value text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $function$
  SELECT CASE
    WHEN lower(btrim(value)) IN ('grade 12', '12th grade') THEN '12th Grade'
    WHEN lower(btrim(value)) = 'remedial' THEN 'Remedial'
    WHEN lower(btrim(value)) LIKE '%1st year%' THEN '1st Year'
    WHEN lower(btrim(value)) LIKE '%2nd year%' THEN '2nd Year'
    WHEN lower(btrim(value)) LIKE '%3rd year%' THEN '3rd Year'
    WHEN lower(btrim(value)) LIKE '%4th year%' THEN '4th Year'
    WHEN lower(btrim(value)) LIKE '%5th year%' THEN '5th Year'
    ELSE 'Remedial'
  END
$function$;

ALTER TABLE students
  ADD COLUMN IF NOT EXISTS year_level text;

ALTER TABLE admins
  ADD COLUMN IF NOT EXISTS year_level text;

UPDATE students s
SET year_level = pg_temp.normalize_year_level(COALESCE(NULLIF(s.year_level, ''), bs.name))
FROM batch_sections bs
WHERE s.batch_section_id = bs.id;

UPDATE students
SET year_level = pg_temp.normalize_year_level(year_level)
WHERE year_level IS NULL
   OR year_level NOT IN ('Remedial', '12th Grade', '1st Year', '2nd Year', '3rd Year', '4th Year', '5th Year');

UPDATE admins a
SET year_level = pg_temp.normalize_year_level(bs.name)
FROM batch_sections bs
WHERE a.batch_section_id = bs.id;

UPDATE admins
SET year_level = 'Remedial'
WHERE year_level IS NULL
   OR year_level NOT IN ('Remedial', '12th Grade', '1st Year', '2nd Year', '3rd Year', '4th Year', '5th Year');

ALTER TABLE students
  DROP CONSTRAINT IF EXISTS students_year_level_ck,
  DROP CONSTRAINT IF EXISTS students_year_level_department_ck,
  DROP CONSTRAINT IF EXISTS students_batch_section_department_fk,
  DROP COLUMN IF EXISTS batch_section_id CASCADE,
  ALTER COLUMN year_level SET NOT NULL,
  ADD CONSTRAINT students_year_level_ck
    CHECK (year_level IN ('Remedial', '12th Grade', '1st Year', '2nd Year', '3rd Year', '4th Year', '5th Year'));

ALTER TABLE admins
  DROP CONSTRAINT IF EXISTS admins_batch_section_department_fk,
  DROP COLUMN IF EXISTS batch_section_id CASCADE,
  ALTER COLUMN year_level SET NOT NULL,
  ADD CONSTRAINT admins_year_level_ck
    CHECK (year_level IN ('Remedial', '12th Grade', '1st Year', '2nd Year', '3rd Year', '4th Year', '5th Year'));

DROP TABLE IF EXISTS batch_sections CASCADE;

CREATE INDEX IF NOT EXISTS students_year_level_idx ON students (year_level);
CREATE INDEX IF NOT EXISTS admins_year_level_idx ON admins (year_level);
