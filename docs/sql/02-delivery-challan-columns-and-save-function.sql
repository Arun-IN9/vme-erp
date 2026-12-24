-- =============================================================================
-- 02  Delivery Challan: missing columns + save in one transaction
-- STATUS: NOT APPLIED. For the Lovable team to review and run on live.
-- Apply this BEFORE releasing the code change in docs/live-bugs.md (Bug 2).
-- Only adds columns and one function. No column or row is changed or deleted.
-- =============================================================================
-- Part A is the same 25 columns as the repo migration
-- 20260923180000_update_delivery_challans_vme_format.sql, which the live
-- database never received.
-- NOTE: release the code change straight after this file. With Part A on live and
-- the OLD code still running, editing a Dispatch-page challan on the Sales screen
-- would start to work and would blank its driver, LR, e-way dates, weight and remarks.
-- =============================================================================
BEGIN;

-- Part A: columns
ALTER TABLE public.delivery_challans ADD COLUMN IF NOT EXISTS order_no TEXT;
ALTER TABLE public.delivery_challans ADD COLUMN IF NOT EXISTS order_date DATE;
ALTER TABLE public.delivery_challans ADD COLUMN IF NOT EXISTS bill_to_name TEXT;
ALTER TABLE public.delivery_challans ADD COLUMN IF NOT EXISTS bill_to_address TEXT;
ALTER TABLE public.delivery_challans ADD COLUMN IF NOT EXISTS bill_to_contact_person TEXT;
ALTER TABLE public.delivery_challans ADD COLUMN IF NOT EXISTS bill_to_contact_no TEXT;
ALTER TABLE public.delivery_challans ADD COLUMN IF NOT EXISTS bill_to_email TEXT;
ALTER TABLE public.delivery_challans ADD COLUMN IF NOT EXISTS bill_to_gstin TEXT;
ALTER TABLE public.delivery_challans ADD COLUMN IF NOT EXISTS bill_to_pan TEXT;
ALTER TABLE public.delivery_challans ADD COLUMN IF NOT EXISTS place_of_supply_name TEXT;
ALTER TABLE public.delivery_challans ADD COLUMN IF NOT EXISTS place_of_supply_address TEXT;
ALTER TABLE public.delivery_challans ADD COLUMN IF NOT EXISTS place_of_supply_contact_person TEXT;
ALTER TABLE public.delivery_challans ADD COLUMN IF NOT EXISTS place_of_supply_contact_no TEXT;
ALTER TABLE public.delivery_challans ADD COLUMN IF NOT EXISTS place_of_supply_email TEXT;
ALTER TABLE public.delivery_challans ADD COLUMN IF NOT EXISTS place_of_supply_gstin TEXT;
ALTER TABLE public.delivery_challans ADD COLUMN IF NOT EXISTS place_of_supply_pan TEXT;
ALTER TABLE public.delivery_challans ADD COLUMN IF NOT EXISTS sub_total NUMERIC DEFAULT 0;
ALTER TABLE public.delivery_challans ADD COLUMN IF NOT EXISTS sgst_rate NUMERIC DEFAULT 9;
ALTER TABLE public.delivery_challans ADD COLUMN IF NOT EXISTS sgst_amount NUMERIC DEFAULT 0;
ALTER TABLE public.delivery_challans ADD COLUMN IF NOT EXISTS cgst_rate NUMERIC DEFAULT 9;
ALTER TABLE public.delivery_challans ADD COLUMN IF NOT EXISTS cgst_amount NUMERIC DEFAULT 0;
ALTER TABLE public.delivery_challans ADD COLUMN IF NOT EXISTS igst_rate NUMERIC DEFAULT 0;
ALTER TABLE public.delivery_challans ADD COLUMN IF NOT EXISTS igst_amount NUMERIC DEFAULT 0;
ALTER TABLE public.delivery_challans ADD COLUMN IF NOT EXISTS total_amount NUMERIC DEFAULT 0;
ALTER TABLE public.delivery_challans ADD COLUMN IF NOT EXISTS total_amount_in_words TEXT;

-- Part B: save the challan and mark its elements "Dispatched" together.
-- If either step fails, neither is kept.
CREATE OR REPLACE FUNCTION public.save_delivery_challan(
  p_challan     jsonb,
  p_element_ids text[] DEFAULT '{}'
) RETURNS text
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_id      text := nullif(btrim(p_challan ->> 'id'), '');
  v_no      text := nullif(btrim(p_challan ->> 'dc_number'), '');
  v_unknown text;
  v_cols    text;
  v_sets    text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in first.';
  END IF;
  IF v_id IS NULL OR v_no IS NULL THEN
    RAISE EXCEPTION 'The challan needs an id and a DC number.';
  END IF;

  -- A field the table does not have must be an error, never dropped silently.
  SELECT string_agg(k, ', ' ORDER BY k) INTO v_unknown
    FROM jsonb_object_keys(p_challan) AS k
   WHERE NOT EXISTS (
     SELECT 1 FROM pg_attribute
      WHERE attrelid = 'public.delivery_challans'::regclass
        AND attname = k AND attnum > 0 AND NOT attisdropped);
  IF v_unknown IS NOT NULL THEN
    RAISE EXCEPTION 'delivery_challans has no column for: %', v_unknown;
  END IF;

  IF EXISTS (SELECT 1 FROM public.delivery_challans WHERE dc_number = v_no AND id <> v_id) THEN
    RAISE EXCEPTION 'DC number % is already used by another challan.', v_no;
  END IF;

  -- Names are checked against the table above and quoted with %I.
  SELECT string_agg(format('%I', k), ', '),
         string_agg(format('%1$I = EXCLUDED.%1$I', k), ', ') FILTER (WHERE k NOT IN ('id', 'created_at', 'created_by'))
    INTO v_cols, v_sets
    FROM jsonb_object_keys(p_challan) AS k;

  EXECUTE format(
    'INSERT INTO public.delivery_challans (%1$s)
     SELECT %1$s FROM jsonb_populate_record(NULL::public.delivery_challans, $1)
     ON CONFLICT (id) DO UPDATE SET %2$s', v_cols, v_sets)
  USING p_challan;

  IF (p_challan ->> 'status') IN ('Dispatched', 'Delivered') THEN
    UPDATE public.project_elements
       SET status = 'Dispatched'
     WHERE id::text = ANY (coalesce(p_element_ids, '{}'));
  END IF;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.save_delivery_challan(jsonb, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_delivery_challan(jsonb, text[]) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
