ALTER TABLE students
  DROP CONSTRAINT IF EXISTS students_year_level_ck,
  DROP CONSTRAINT IF EXISTS students_year_level_department_ck;

DO $migration$
DECLARE
  old_option record;
  replacement_id uuid;
BEGIN
  FOR old_option IN
    SELECT id, department_id
    FROM batch_sections
    WHERE lower(name) = '12th grade'
  LOOP
    replacement_id := NULL;
    SELECT id
    INTO replacement_id
    FROM batch_sections
    WHERE department_id = old_option.department_id
      AND lower(name) = 'grade 12'
      AND id <> old_option.id
    LIMIT 1;

    IF replacement_id IS NULL THEN
      UPDATE batch_sections
      SET name = 'Grade 12'
      WHERE id = old_option.id;
    ELSE
      UPDATE students
      SET batch_section_id = replacement_id
      WHERE batch_section_id = old_option.id;
      UPDATE admins
      SET batch_section_id = replacement_id
      WHERE batch_section_id = old_option.id;
      DELETE FROM batch_sections
      WHERE id = old_option.id;
    END IF;
  END LOOP;
END
$migration$;

UPDATE students
SET year_level = 'Grade 12'
WHERE lower(year_level) = '12th grade';

ALTER TABLE students
  ADD CONSTRAINT students_year_level_ck
    CHECK (year_level IS NULL OR year_level IN (
      'Grade 12',
      'Remedial',
      '1st Year',
      '2nd Year',
      '3rd Year',
      '4th Year',
      '5th Year'
    )),
  ADD CONSTRAINT students_year_level_department_ck
    CHECK (
      year_level IS NULL
      OR year_level IN ('Remedial', 'Grade 12')
      OR department_id IS NOT NULL
    );

INSERT INTO batch_sections (department_id, name)
SELECT d.id, levels.name
FROM departments d
CROSS JOIN (VALUES
  ('Grade 12'),
  ('Remedial'),
  ('1st Year'),
  ('2nd Year'),
  ('3rd Year'),
  ('4th Year'),
  ('5th Year')
) AS levels(name)
WHERE NOT EXISTS (
  SELECT 1
  FROM batch_sections existing
  WHERE existing.department_id = d.id
    AND lower(existing.name) = lower(levels.name)
);
