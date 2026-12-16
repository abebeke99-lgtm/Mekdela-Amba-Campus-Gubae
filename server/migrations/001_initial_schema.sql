CREATE TABLE IF NOT EXISTS departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS departments_name_ci_uq
  ON departments (lower(name));

CREATE TABLE IF NOT EXISTS regions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS regions_name_ci_uq
  ON regions (lower(name));

CREATE TABLE IF NOT EXISTS zones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  region_id uuid NOT NULL REFERENCES regions(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT zones_id_region_id_uq UNIQUE (id, region_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS zones_region_name_ci_uq
  ON zones (region_id, lower(name));
CREATE INDEX IF NOT EXISTS zones_region_id_idx ON zones (region_id);

CREATE TABLE IF NOT EXISTS woredas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  zone_id uuid NOT NULL REFERENCES zones(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT woredas_id_zone_id_uq UNIQUE (id, zone_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS woredas_zone_name_ci_uq
  ON woredas (zone_id, lower(name));
CREATE INDEX IF NOT EXISTS woredas_zone_id_idx ON woredas (zone_id);

CREATE TABLE IF NOT EXISTS admins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS admins_username_ci_uq
  ON admins (lower(username));

CREATE TABLE IF NOT EXISTS students (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  first_name text NOT NULL,
  last_name text NOT NULL,
  phone_number text NOT NULL,
  email text,
  department_id uuid NOT NULL REFERENCES departments(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  region_id uuid NOT NULL REFERENCES regions(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  zone_id uuid NOT NULL,
  woreda_id uuid NOT NULL,
  password_hash text NOT NULL,
  registration_status text NOT NULL DEFAULT 'Pending'
    CHECK (registration_status IN ('Active', 'Registered', 'Pending', 'Not Registered')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT students_zone_region_fk
    FOREIGN KEY (zone_id, region_id) REFERENCES zones(id, region_id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT students_woreda_zone_fk
    FOREIGN KEY (woreda_id, zone_id) REFERENCES woredas(id, zone_id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT students_phone_format_ck CHECK (phone_number ~ '^\+?[0-9]{7,15}$')
);

CREATE UNIQUE INDEX IF NOT EXISTS students_phone_number_uq
  ON students (phone_number);
CREATE UNIQUE INDEX IF NOT EXISTS students_email_ci_uq
  ON students (lower(email)) WHERE email IS NOT NULL;
CREATE INDEX IF NOT EXISTS students_first_name_ci_idx
  ON students (lower(first_name));
CREATE INDEX IF NOT EXISTS students_department_id_idx
  ON students (department_id);
CREATE INDEX IF NOT EXISTS students_region_zone_woreda_idx
  ON students (region_id, zone_id, woreda_id);
CREATE INDEX IF NOT EXISTS students_registration_status_idx
  ON students (registration_status);

CREATE TABLE IF NOT EXISTS app_sessions (
  token_hash char(64) PRIMARY KEY
    CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  admin_id uuid REFERENCES admins(id) ON DELETE CASCADE,
  student_id uuid REFERENCES students(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT app_sessions_one_owner_ck
    CHECK ((admin_id IS NULL) <> (student_id IS NULL))
);

CREATE INDEX IF NOT EXISTS app_sessions_admin_id_idx ON app_sessions (admin_id);
CREATE INDEX IF NOT EXISTS app_sessions_student_id_idx ON app_sessions (student_id);
CREATE INDEX IF NOT EXISTS app_sessions_expires_at_idx ON app_sessions (expires_at);

CREATE TABLE IF NOT EXISTS audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_admin_id uuid REFERENCES admins(id) ON DELETE SET NULL,
  actor_student_id uuid REFERENCES students(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS audit_logs_created_at_idx ON audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS audit_logs_entity_idx ON audit_logs (entity_type, entity_id);
CREATE INDEX IF NOT EXISTS audit_logs_actor_admin_idx ON audit_logs (actor_admin_id);
CREATE INDEX IF NOT EXISTS audit_logs_actor_student_idx ON audit_logs (actor_student_id);
