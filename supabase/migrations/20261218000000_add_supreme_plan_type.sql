-- ============================================================
-- Migration: Add 'Supreme' to plan_type enum
-- ============================================================

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumlabel = 'Supreme'
      AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'plan_type')
  ) THEN
    ALTER TYPE public.plan_type ADD VALUE 'Supreme';
  END IF;
END $$;
