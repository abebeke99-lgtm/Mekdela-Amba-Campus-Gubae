DO $migration$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'contact_messages'
      AND column_name = 'legacy_subject'
  ) THEN
    ALTER TABLE contact_messages ALTER COLUMN legacy_subject DROP NOT NULL;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'contact_messages'
      AND column_name = 'subject'
  ) THEN
    ALTER TABLE contact_messages ALTER COLUMN subject DROP NOT NULL;
  END IF;
END
$migration$;
