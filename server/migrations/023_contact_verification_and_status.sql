ALTER TABLE contact_messages
  ADD COLUMN IF NOT EXISTS verification_status text NOT NULL DEFAULT 'unverified',
  ADD COLUMN IF NOT EXISTS message_status text NOT NULL DEFAULT 'New',
  ADD COLUMN IF NOT EXISTS phone_verified boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS email_verified boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS replied_at timestamptz,
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE contact_messages DROP CONSTRAINT IF EXISTS contact_messages_mobile_phone_ck;
ALTER TABLE contact_messages
  ADD CONSTRAINT contact_messages_mobile_phone_ck
  CHECK (mobile_phone IS NULL OR mobile_phone ~ '^(09[0-9]{8}|\\+2519[0-9]{8})$');

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'contact_messages_verification_status_ck'
  ) THEN
    ALTER TABLE contact_messages
      ADD CONSTRAINT contact_messages_verification_status_ck
      CHECK (verification_status IN ('unverified', 'phone_verified', 'email_verified', 'verified'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'contact_messages_message_status_ck'
  ) THEN
    ALTER TABLE contact_messages
      ADD CONSTRAINT contact_messages_message_status_ck
      CHECK (message_status IN ('New', 'Read', 'Replied', 'Archived'));
  END IF;
END
$migration$;

CREATE TABLE IF NOT EXISTS contact_verification_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel text NOT NULL CHECK (channel IN ('phone', 'email')),
  destination text NOT NULL,
  code_hash text NOT NULL,
  purpose text NOT NULL DEFAULT 'contact',
  expires_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  consumed_at timestamptz,
  verified_token_hash text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS contact_verification_codes_destination_idx
  ON contact_verification_codes (channel, destination, created_at DESC);
