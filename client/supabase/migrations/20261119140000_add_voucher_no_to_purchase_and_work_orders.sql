-- =========================================================================
-- MIGRATION: 20261119140000_add_voucher_no_to_purchase_and_work_orders.sql
-- 1. Add voucher_no column to purchase_orders and work_orders
-- 2. Backfill existing orders with yearly sequential voucher numbers
--    matching Bank Receipt (BR-YYYY-000001) and Bank Payment (BP-YYYY-000001)
-- 3. Ensure permissions and RLS for contra_vouchers and purchase_invoices
-- =========================================================================

-- 1. Add voucher_no column to purchase_orders and work_orders
ALTER TABLE IF EXISTS public.purchase_orders ADD COLUMN IF NOT EXISTS voucher_no TEXT;
ALTER TABLE IF EXISTS public.work_orders ADD COLUMN IF NOT EXISTS voucher_no TEXT;

-- 2. Backfill existing purchase_orders with yearly formatted voucher_no (e.g. PO-2026-000115)
UPDATE public.purchase_orders
SET voucher_no = 'PO-' || EXTRACT(YEAR FROM COALESCE(created_at, now()))::text || '-' || LPAD(REGEXP_REPLACE(po_number, '[^0-9]', '', 'g'), 6, '0')
WHERE voucher_no IS NULL OR voucher_no = '' OR voucher_no NOT LIKE 'PO-____-%';

-- Fallback for any without numeric digits in po_number
UPDATE public.purchase_orders
SET voucher_no = 'PO-' || EXTRACT(YEAR FROM COALESCE(created_at, now()))::text || '-' || LPAD(id::text, 6, '0')
WHERE voucher_no IS NULL OR voucher_no LIKE 'PO-%-';

-- 3. Backfill existing work_orders with yearly formatted voucher_no (e.g. WO-2026-000112)
UPDATE public.work_orders
SET voucher_no = CASE
  WHEN LOWER(COALESCE(wo_type, '')) LIKE '%labour%' THEN 'WO-' || EXTRACT(YEAR FROM COALESCE(created_at, now()))::text || '-' || LPAD(REGEXP_REPLACE(wo_number, '[^0-9]', '', 'g'), 6, '0')
  ELSE 'PO-' || EXTRACT(YEAR FROM COALESCE(created_at, now()))::text || '-' || LPAD(REGEXP_REPLACE(wo_number, '[^0-9]', '', 'g'), 6, '0')
END
WHERE voucher_no IS NULL OR voucher_no = '' OR (voucher_no NOT LIKE 'WO-____-%' AND voucher_no NOT LIKE 'PO-____-%');

UPDATE public.work_orders
SET voucher_no = 'WO-' || EXTRACT(YEAR FROM COALESCE(created_at, now()))::text || '-' || LPAD(id::text, 6, '0')
WHERE voucher_no IS NULL OR voucher_no LIKE 'WO-%-';

-- 4. Ensure RLS policies and permissions for contra_vouchers
ALTER TABLE IF EXISTS public.contra_vouchers ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'contra_vouchers' AND policyname = 'Allow full access to contra_vouchers'
  ) THEN
    CREATE POLICY "Allow full access to contra_vouchers"
      ON public.contra_vouchers
      FOR ALL
      TO public, anon, authenticated
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;

GRANT ALL ON TABLE public.contra_vouchers TO anon, authenticated, service_role;

-- 5. Ensure RLS policies and permissions for purchase_invoices
ALTER TABLE IF EXISTS public.purchase_invoices ENABLE ROW LEVEL SECURITY;

-- Ensure attachments column exists for storing multiple bills/documents
ALTER TABLE IF EXISTS public.purchase_invoices ADD COLUMN IF NOT EXISTS attachments JSONB DEFAULT '[]'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'purchase_invoices' AND policyname = 'Allow full access to purchase_invoices'
  ) THEN
    CREATE POLICY "Allow full access to purchase_invoices"
      ON public.purchase_invoices
      FOR ALL
      TO public, anon, authenticated
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;

GRANT ALL ON TABLE public.purchase_invoices TO anon, authenticated, service_role;
