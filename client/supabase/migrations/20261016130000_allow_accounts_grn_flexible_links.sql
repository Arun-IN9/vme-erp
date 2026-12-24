-- Migration: Allow Accounts & all authenticated roles full access to Goods Received Notes (GRN) and relax legacy schema constraints
-- (NO MOCK RECORDS - Only schema and RLS adjustments)

-- 1. Relax legacy constraints on goods_receipt_notes to support both work_orders and purchase_orders, and site_daily_suppliers
ALTER TABLE public.goods_receipt_notes
    ALTER COLUMN po_id DROP NOT NULL,
    ALTER COLUMN vendor_id DROP NOT NULL,
    ALTER COLUMN storage_location DROP NOT NULL,
    ALTER COLUMN batch_lot_number DROP NOT NULL;

-- 2. Drop strict legacy foreign keys so POs from work_orders and vendors from site_daily_suppliers can be saved cleanly
ALTER TABLE public.goods_receipt_notes
    DROP CONSTRAINT IF EXISTS goods_receipt_notes_po_id_fkey,
    DROP CONSTRAINT IF EXISTS goods_receipt_notes_vendor_id_fkey,
    DROP CONSTRAINT IF EXISTS goods_receipt_notes_batch_lot_number_key;

-- 3. Ensure RLS policies allow ALL authenticated users (including Accounts role) and public to view and manage GRNs
ALTER TABLE public.goods_receipt_notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Auth manage goods_receipt_notes" ON public.goods_receipt_notes;
CREATE POLICY "Auth manage goods_receipt_notes" ON public.goods_receipt_notes
    FOR ALL
    TO authenticated
    USING (true)
    WITH CHECK (true);

DROP POLICY IF EXISTS "Public read goods_receipt_notes" ON public.goods_receipt_notes;
CREATE POLICY "Public read goods_receipt_notes" ON public.goods_receipt_notes
    FOR SELECT
    TO public
    USING (true);

-- 4. Relax purchase_invoices foreign keys and not-null constraints similarly so Account users can also manage invoices cleanly
ALTER TABLE public.purchase_invoices
    ALTER COLUMN vendor_id DROP NOT NULL,
    ALTER COLUMN grn_ids DROP NOT NULL;

ALTER TABLE public.purchase_invoices
    DROP CONSTRAINT IF EXISTS purchase_invoices_vendor_id_fkey;

DROP POLICY IF EXISTS "Auth manage purchase_invoices" ON public.purchase_invoices;
CREATE POLICY "Auth manage purchase_invoices" ON public.purchase_invoices
    FOR ALL
    TO authenticated
    USING (true)
    WITH CHECK (true);

DROP POLICY IF EXISTS "Public read purchase_invoices" ON public.purchase_invoices;
CREATE POLICY "Public read purchase_invoices" ON public.purchase_invoices
    FOR SELECT
    TO public
    USING (true);
