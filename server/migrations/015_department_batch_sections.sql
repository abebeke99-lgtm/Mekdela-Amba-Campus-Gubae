CREATE TABLE IF NOT EXISTS batch_sections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  department_id uuid NOT NULL REFERENCES departments(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT batch_sections_id_department_id_uq UNIQUE (id, department_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS batch_sections_department_name_ci_uq
  ON batch_sections (department_id, lower(name));
CREATE INDEX IF NOT EXISTS batch_sections_department_active_idx
  ON batch_sections (department_id, is_active, name);

INSERT INTO batch_sections (department_id, name)
SELECT DISTINCT department_id, year_level
FROM students
WHERE department_id IS NOT NULL
  AND year_level IS NOT NULL
  AND btrim(year_level) <> ''
ON CONFLICT DO NOTHING;

ALTER TABLE students
  ADD COLUMN IF NOT EXISTS title text,
  ADD COLUMN IF NOT EXISTS middle_name text,
  ADD COLUMN IF NOT EXISTS batch_section_id uuid;

UPDATE students s
SET batch_section_id = b.id
FROM batch_sections b
WHERE s.batch_section_id IS NULL
  AND s.department_id = b.department_id
  AND lower(s.year_level) = lower(b.name);

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'students_batch_section_department_fk'
      AND conrelid = 'students'::regclass
  ) THEN
    ALTER TABLE students
      ADD CONSTRAINT students_batch_section_department_fk
      FOREIGN KEY (batch_section_id, department_id)
      REFERENCES batch_sections(id, department_id)
      ON UPDATE CASCADE ON DELETE RESTRICT;
  END IF;
END
$migration$;

CREATE INDEX IF NOT EXISTS students_batch_section_id_idx
  ON students (batch_section_id);
