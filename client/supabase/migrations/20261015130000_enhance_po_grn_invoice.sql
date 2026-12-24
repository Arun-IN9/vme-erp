-- Migration: Enhance Purchase Orders, Goods Received Notes (GRN), and Tax Invoices
-- Supports optional PO quantities, Weighbridge Gross/Tare/Net tracking, and Invoice QR/File attachments

-- 1. Extend goods_receipt_notes for weighbridge fields and line items JSON
ALTER TABLE public.goods_receipt_notes
    ADD COLUMN IF NOT EXISTS truck_weight NUMERIC(15, 3) DEFAULT 0,
    ADD COLUMN IF NOT EXISTS overall_weight NUMERIC(15, 3) DEFAULT 0,
    ADD COLUMN IF NOT EXISTS item_weight NUMERIC(15, 3) DEFAULT 0,
    ADD COLUMN IF NOT EXISTS po_number TEXT,
    ADD COLUMN IF NOT EXISTS vendor_name TEXT,
    ADD COLUMN IF NOT EXISTS delivery_challan_no TEXT,
    ADD COLUMN IF NOT EXISTS vehicle_no TEXT,
    ADD COLUMN IF NOT EXISTS transporter_name TEXT,
    ADD COLUMN IF NOT EXISTS items JSONB DEFAULT '[]'::jsonb;

-- 2. Extend purchase_invoices for file attachment, QR code metadata, and invoice lines
ALTER TABLE public.purchase_invoices
    ADD COLUMN IF NOT EXISTS invoice_file_url TEXT,
    ADD COLUMN IF NOT EXISTS invoice_file_name TEXT,
    ADD COLUMN IF NOT EXISTS qr_data TEXT,
    ADD COLUMN IF NOT EXISTS irn_number TEXT,
    ADD COLUMN IF NOT EXISTS po_id TEXT,
    ADD COLUMN IF NOT EXISTS po_number TEXT,
    ADD COLUMN IF NOT EXISTS vendor_name TEXT,
    ADD COLUMN IF NOT EXISTS vendor_gst TEXT,
    ADD COLUMN IF NOT EXISTS due_date DATE,
    ADD COLUMN IF NOT EXISTS taxable_subtotal NUMERIC(15, 2) DEFAULT 0,
    ADD COLUMN IF NOT EXISTS total_cgst NUMERIC(15, 2) DEFAULT 0,
    ADD COLUMN IF NOT EXISTS total_sgst NUMERIC(15, 2) DEFAULT 0,
    ADD COLUMN IF NOT EXISTS total_igst NUMERIC(15, 2) DEFAULT 0,
    ADD COLUMN IF NOT EXISTS payment_terms TEXT,
    ADD COLUMN IF NOT EXISTS items JSONB DEFAULT '[]'::jsonb;

-- 3. Ensure work_order_lines can store 0 or null estimated_qty without constraint failures
ALTER TABLE public.work_order_lines
    ALTER COLUMN estimated_qty DROP NOT NULL;

-- 4. Ensure purchase_order_lines can store 0 or null ordered_quantity without constraint failures
ALTER TABLE public.purchase_order_lines
    ALTER COLUMN ordered_quantity DROP NOT NULL;

-- 5. Ensure Ton and MT units exist in site_daily_units
INSERT INTO public.site_daily_units (name, active)
SELECT 'Ton', true
WHERE NOT EXISTS (SELECT 1 FROM public.site_daily_units WHERE name ILIKE 'Ton');

INSERT INTO public.site_daily_units (name, active)
SELECT 'MT', true
WHERE NOT EXISTS (SELECT 1 FROM public.site_daily_units WHERE name ILIKE 'MT');
