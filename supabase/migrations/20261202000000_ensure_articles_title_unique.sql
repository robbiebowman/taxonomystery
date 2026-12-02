-- Production was missing the UNIQUE(title) constraint declared in the initial
-- schema. Add it idempotently so seeding can rely on ON CONFLICT (title).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.articles'::regclass
      AND contype = 'u'
      AND conkey = ARRAY[(SELECT attnum FROM pg_attribute
                          WHERE attrelid = 'public.articles'::regclass AND attname = 'title')]
  ) THEN
    ALTER TABLE articles ADD CONSTRAINT articles_title_key UNIQUE (title);
  END IF;
END $$;
