CREATE TABLE IF NOT EXISTS years (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  year integer NOT NULL CHECK (year BETWEEN 1000 AND 9999),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS years_year_uq ON years (year);
CREATE INDEX IF NOT EXISTS years_active_year_idx ON years (is_active, year);

ALTER TABLE students
  ADD COLUMN IF NOT EXISTS registration_year_id uuid;

WITH registration_dates AS (
  SELECT
    id,
    ((created_at AT TIME ZONE 'Africa/Addis_Ababa')::date) AS local_date,
    extract(year FROM created_at AT TIME ZONE 'Africa/Addis_Ababa')::int AS gregorian_year
  FROM students
)
INSERT INTO years (year)
SELECT DISTINCT
  CASE
    WHEN local_date >= make_date(gregorian_year, 9, 11)
      THEN gregorian_year - 7
    ELSE gregorian_year - 8
  END
FROM registration_dates
ON CONFLICT (year) DO NOTHING;

WITH registration_dates AS (
  SELECT
    id,
    ((created_at AT TIME ZONE 'Africa/Addis_Ababa')::date) AS local_date,
    extract(year FROM created_at AT TIME ZONE 'Africa/Addis_Ababa')::int AS gregorian_year
  FROM students
)
UPDATE students s
SET registration_year_id = y.id
FROM years y,
     registration_dates r
WHERE s.id = r.id
  AND s.registration_year_id IS NULL
  AND y.year = CASE
    WHEN r.local_date >= make_date(r.gregorian_year, 9, 11)
      THEN r.gregorian_year - 7
    ELSE r.gregorian_year - 8
  END;

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'students_registration_year_fk'
      AND conrelid = 'students'::regclass
  ) THEN
    ALTER TABLE students
      ADD CONSTRAINT students_registration_year_fk
      FOREIGN KEY (registration_year_id)
      REFERENCES years(id)
      ON UPDATE CASCADE ON DELETE RESTRICT;
  END IF;
END
$migration$;

CREATE INDEX IF NOT EXISTS students_registration_year_id_idx
  ON students (registration_year_id);
