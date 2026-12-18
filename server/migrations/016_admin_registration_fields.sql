ALTER TABLE admins
  ADD COLUMN IF NOT EXISTS title text,
  ADD COLUMN IF NOT EXISTS middle_name text,
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS phone_number text,
  ADD COLUMN IF NOT EXISTS gender text,
  ADD COLUMN IF NOT EXISTS department_id uuid,
  ADD COLUMN IF NOT EXISTS batch_section_id uuid,
  ADD COLUMN IF NOT EXISTS region_id uuid,
  ADD COLUMN IF NOT EXISTS zone_id uuid,
  ADD COLUMN IF NOT EXISTS woreda_id uuid;

DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'admins_title_ck' AND conrelid = 'admins'::regclass) THEN
    ALTER TABLE admins ADD CONSTRAINT admins_title_ck
      CHECK (title IS NULL OR title IN ('ኔኖ', 'ደቆን', 'ካሃን'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'admins_gender_ck' AND conrelid = 'admins'::regclass) THEN
    ALTER TABLE admins ADD CONSTRAINT admins_gender_ck
      CHECK (gender IS NULL OR gender IN ('M', 'F'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'admins_phone_format_ck' AND conrelid = 'admins'::regclass) THEN
    ALTER TABLE admins ADD CONSTRAINT admins_phone_format_ck
      CHECK (phone_number IS NULL OR phone_number ~ '^\+?[0-9]{7,15}$');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'admins_department_id_fkey' AND conrelid = 'admins'::regclass) THEN
    ALTER TABLE admins ADD CONSTRAINT admins_department_id_fkey
      FOREIGN KEY (department_id) REFERENCES departments(id) ON UPDATE CASCADE ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'admins_batch_section_department_fk' AND conrelid = 'admins'::regclass) THEN
    ALTER TABLE admins ADD CONSTRAINT admins_batch_section_department_fk
      FOREIGN KEY (batch_section_id, department_id)
      REFERENCES batch_sections(id, department_id) ON UPDATE CASCADE ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'admins_region_id_fkey' AND conrelid = 'admins'::regclass) THEN
    ALTER TABLE admins ADD CONSTRAINT admins_region_id_fkey
      FOREIGN KEY (region_id) REFERENCES regions(id) ON UPDATE CASCADE ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'admins_zone_region_fk' AND conrelid = 'admins'::regclass) THEN
    ALTER TABLE admins ADD CONSTRAINT admins_zone_region_fk
      FOREIGN KEY (zone_id, region_id) REFERENCES zones(id, region_id) ON UPDATE CASCADE ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'admins_woreda_zone_fk' AND conrelid = 'admins'::regclass) THEN
    ALTER TABLE admins ADD CONSTRAINT admins_woreda_zone_fk
      FOREIGN KEY (woreda_id, zone_id) REFERENCES woredas(id, zone_id) ON UPDATE CASCADE ON DELETE RESTRICT;
  END IF;
END
$migration$;

CREATE UNIQUE INDEX IF NOT EXISTS admins_email_ci_uq
  ON admins (lower(email)) WHERE email IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS admins_phone_number_uq
  ON admins (phone_number) WHERE phone_number IS NOT NULL;
CREATE INDEX IF NOT EXISTS admins_department_id_idx ON admins (department_id);
CREATE INDEX IF NOT EXISTS admins_batch_section_id_idx ON admins (batch_section_id);
