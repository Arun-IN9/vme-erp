-- ============================================================================
-- SQL CLEANUP: REMOVE ONLY RATE MASTER <-> INVENTORY SYNC & REVISION TRACKING
-- ============================================================================

-- 1. Drop the automatic sync trigger from rate_masters
DROP TRIGGER IF EXISTS sync_rate_to_history_tr ON public.rate_masters;

-- 2. Drop the trigger function that synced rates between tables
DROP FUNCTION IF EXISTS public.sync_rate_to_history_fn();

-- 3. Drop the index created specifically for the collapsible history tab
DROP INDEX IF EXISTS public.idx_rate_history_name_created;

-- 4. Remove the extra audit columns added to rate_history
ALTER TABLE public.rate_history
  DROP COLUMN IF EXISTS old_rate,
  DROP COLUMN IF EXISTS changed_by,
  DROP COLUMN IF EXISTS reason;

-- 5. Clean up extra column and unique constraint on rate_masters
ALTER TABLE public.rate_masters
  DROP CONSTRAINT IF EXISTS rate_masters_category_name_key,
  DROP COLUMN IF EXISTS last_updated;
