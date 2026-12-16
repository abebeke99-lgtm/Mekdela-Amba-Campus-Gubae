ALTER TABLE students
  ALTER COLUMN department_id DROP NOT NULL,
  ADD COLUMN age integer,
  ADD COLUMN year_level text,
  ADD CONSTRAINT students_age_range_ck
    CHECK (age IS NULL OR age BETWEEN 15 AND 80),
  ADD CONSTRAINT students_year_level_ck
    CHECK (year_level IS NULL OR year_level IN (
      'Remedial',
      '12th Grade',
      '1st Year',
      '2nd Year',
      '3rd Year',
      '4th Year',
      '5th Year'
    )),
  ADD CONSTRAINT students_year_level_department_ck
    CHECK (
      year_level IS NULL
      OR year_level IN ('Remedial', '12th Grade')
      OR department_id IS NOT NULL
    );

CREATE INDEX students_year_level_idx ON students (year_level);
