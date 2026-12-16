DO $migration$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'contact_messages'
      AND column_name = 'subject'
  ) AND NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'contact_messages'
      AND column_name = 'legacy_subject'
  ) THEN
    ALTER TABLE contact_messages RENAME COLUMN subject TO legacy_subject;
  END IF;
END
$migration$;
