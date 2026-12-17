ALTER TABLE contact_messages
  ADD COLUMN IF NOT EXISTS mobile_phone text;

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'contact_messages_mobile_phone_ck'
  ) THEN
    ALTER TABLE contact_messages
      ADD CONSTRAINT contact_messages_mobile_phone_ck
      CHECK (mobile_phone IS NULL OR mobile_phone ~ '^0[79][0-9]{8}$');
  END IF;
END
$migration$;
