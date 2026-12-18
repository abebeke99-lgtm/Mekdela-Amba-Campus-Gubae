CREATE UNIQUE INDEX IF NOT EXISTS students_phone_number_uq
  ON students (phone_number);

CREATE UNIQUE INDEX IF NOT EXISTS students_email_normalized_uq
  ON students (lower(btrim(email)))
  WHERE email IS NOT NULL AND btrim(email) <> '';
