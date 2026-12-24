-- Remove constraints
ALTER TABLE public.work_orders DROP CONSTRAINT IF EXISTS work_orders_wo_type_check;
ALTER TABLE public.work_orders DROP CONSTRAINT IF EXISTS work_orders_status_check;

-- Extend work_orders columns
ALTER TABLE public.work_orders ADD COLUMN IF NOT EXISTS ref_no TEXT;
ALTER TABLE public.work_orders ADD COLUMN IF NOT EXISTS invoice_to TEXT;
ALTER TABLE public.work_orders ADD COLUMN IF NOT EXISTS delivery_to TEXT;
ALTER TABLE public.work_orders ADD COLUMN IF NOT EXISTS tcs NUMERIC(5, 2) DEFAULT 0;
ALTER TABLE public.work_orders ADD COLUMN IF NOT EXISTS tds NUMERIC(5, 2) DEFAULT 0;
ALTER TABLE public.work_orders ADD COLUMN IF NOT EXISTS retention NUMERIC(5, 2) DEFAULT 0;
ALTER TABLE public.work_orders ADD COLUMN IF NOT EXISTS payment_terms_value_1 NUMERIC(15, 2) DEFAULT 0;
ALTER TABLE public.work_orders ADD COLUMN IF NOT EXISTS payment_terms_unit_1 TEXT;
ALTER TABLE public.work_orders ADD COLUMN IF NOT EXISTS payment_terms_type_1 TEXT;
ALTER TABLE public.work_orders ADD COLUMN IF NOT EXISTS payment_terms_value_2 NUMERIC(15, 2) DEFAULT 0;
ALTER TABLE public.work_orders ADD COLUMN IF NOT EXISTS payment_terms_unit_2 TEXT;
ALTER TABLE public.work_orders ADD COLUMN IF NOT EXISTS payment_terms_type_2 TEXT;
ALTER TABLE public.work_orders ADD COLUMN IF NOT EXISTS delivery_terms TEXT;
ALTER TABLE public.work_orders ADD COLUMN IF NOT EXISTS billing_address TEXT;
ALTER TABLE public.work_orders ADD COLUMN IF NOT EXISTS delivery_address TEXT;
ALTER TABLE public.work_orders ADD COLUMN IF NOT EXISTS vendor_address TEXT;
ALTER TABLE public.work_orders ADD COLUMN IF NOT EXISTS billing_contact TEXT;
ALTER TABLE public.work_orders ADD COLUMN IF NOT EXISTS delivery_contact TEXT;
ALTER TABLE public.work_orders ADD COLUMN IF NOT EXISTS vendor_contact TEXT;

-- Extend work_order_lines columns
ALTER TABLE public.work_order_lines ADD COLUMN IF NOT EXISTS uom TEXT;
ALTER TABLE public.work_order_lines ADD COLUMN IF NOT EXISTS sgst NUMERIC(5, 2) DEFAULT 0;
ALTER TABLE public.work_order_lines ADD COLUMN IF NOT EXISTS cgst NUMERIC(5, 2) DEFAULT 0;
ALTER TABLE public.work_order_lines ADD COLUMN IF NOT EXISTS igst NUMERIC(5, 2) DEFAULT 0;
ALTER TABLE public.work_order_lines ADD COLUMN IF NOT EXISTS description TEXT;
