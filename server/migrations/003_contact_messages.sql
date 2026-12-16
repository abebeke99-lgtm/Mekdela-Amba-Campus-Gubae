CREATE TABLE IF NOT EXISTS contact_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL CHECK (char_length(btrim(full_name)) BETWEEN 1 AND 120),
  email text NOT NULL CHECK (char_length(email) BETWEEN 3 AND 254),
  subject text NOT NULL CHECK (char_length(btrim(subject)) BETWEEN 1 AND 160),
  message text NOT NULL CHECK (char_length(btrim(message)) BETWEEN 1 AND 4000),
  submitted_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS contact_messages_submitted_at_idx
  ON contact_messages (submitted_at DESC, id DESC);
