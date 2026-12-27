ALTER TABLE years
  DROP CONSTRAINT IF EXISTS years_year_check;

ALTER TABLE years
  ADD CONSTRAINT years_year_check
  CHECK (year BETWEEN 0 AND 9999);
