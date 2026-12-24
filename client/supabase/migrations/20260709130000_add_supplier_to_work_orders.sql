-- Add supplier_id to work_orders
ALTER TABLE public.work_orders ADD COLUMN IF NOT EXISTS supplier_id UUID REFERENCES public.site_daily_suppliers(id) ON DELETE SET NULL;
