ALTER TABLE departments
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

INSERT INTO departments (name)
VALUES
  ('Animal Science'),
  ('Plant Science'),
  ('Natural Resource Management'),
  ('Agricultural Economics'),
  ('Horticulture'),
  ('Rural Development and Agricultural Extension'),
  ('Forestry'),
  ('Agribusiness'),
  ('Computer Science'),
  ('Information Technology (IT)'),
  ('Software Engineering'),
  ('Biology'),
  ('Chemistry'),
  ('Physics'),
  ('Mathematics'),
  ('Statistics'),
  ('Geology'),
  ('Sport Science')
ON CONFLICT (lower(name)) DO NOTHING;
