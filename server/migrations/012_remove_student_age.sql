ALTER TABLE students
  DROP CONSTRAINT IF EXISTS students_gender_code_ck;

UPDATE students
SET gender = CASE
  WHEN lower(btrim(gender)) IN ('m', 'male') THEN 'M'
  WHEN lower(btrim(gender)) IN ('f', 'female') THEN 'F'
  ELSE gender
END
WHERE gender IS NOT NULL;

ALTER TABLE students
  ADD CONSTRAINT students_gender_code_ck CHECK (gender IS NULL OR gender IN ('M', 'F'));
