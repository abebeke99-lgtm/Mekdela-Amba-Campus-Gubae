ALTER TABLE students
  DROP CONSTRAINT IF EXISTS students_title_ck;

ALTER TABLE admins
  DROP CONSTRAINT IF EXISTS admins_title_ck;

UPDATE students
SET title = CASE title
  WHEN 'ኔኖ' THEN 'ባዶ'
  WHEN 'ደቆን' THEN 'ዲያቆን'
  WHEN 'ካሃን' THEN 'ካህን'
END
WHERE title IN ('ኔኖ', 'ደቆን', 'ካሃን');

UPDATE admins
SET title = CASE title
  WHEN 'ኔኖ' THEN 'ባዶ'
  WHEN 'ደቆን' THEN 'ዲያቆን'
  WHEN 'ካሃን' THEN 'ካህን'
END
WHERE title IN ('ኔኖ', 'ደቆን', 'ካሃን');

ALTER TABLE students
  ADD CONSTRAINT students_title_ck
  CHECK (title IS NULL OR title IN ('ባዶ', 'ዲያቆን', 'ካህን'));

ALTER TABLE admins
  ADD CONSTRAINT admins_title_ck
  CHECK (title IS NULL OR title IN ('ባዶ', 'ዲያቆን', 'ካህን'));
