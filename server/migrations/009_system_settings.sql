CREATE TABLE system_settings (
  id smallint PRIMARY KEY CHECK (id = 1),
  is_open boolean NOT NULL DEFAULT TRUE,
  closed_message text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES admins(id) ON DELETE SET NULL,
  CONSTRAINT system_settings_closed_message_length_ck
    CHECK (closed_message IS NULL OR char_length(btrim(closed_message)) <= 500)
);

INSERT INTO system_settings (id, is_open)
VALUES (1, TRUE);
