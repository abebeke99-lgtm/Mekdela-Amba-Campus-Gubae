ALTER TABLE students
  ADD COLUMN IF NOT EXISTS gender text;

DO $$
DECLARE
  check_constraint record;
BEGIN
  FOR check_constraint IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'students'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%gender%'
  LOOP
    EXECUTE format('ALTER TABLE students DROP CONSTRAINT %I', check_constraint.conname);
  END LOOP;

  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'students'
      AND column_name = 'sex'
  ) THEN
    EXECUTE 'UPDATE students SET gender = sex::text WHERE gender IS NULL AND sex IS NOT NULL';
  END IF;
END
$$;

ALTER TABLE students
  ALTER COLUMN gender TYPE text USING gender::text;

UPDATE students
SET gender = CASE
  WHEN lower(btrim(gender)) IN ('m', 'male') THEN 'M'
  WHEN lower(btrim(gender)) IN ('f', 'female') THEN 'F'
  ELSE gender
END
WHERE gender IS NOT NULL;

ALTER TABLE students
  ADD CONSTRAINT students_gender_code_ck CHECK (gender IS NULL OR gender IN ('M', 'F'));
