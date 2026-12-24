-- VME Precast ERP: Cost Centre Centric Schema Updates

ALTER TABLE public.general_ledger_entries ADD COLUMN IF NOT EXISTS cost_centre_id UUID REFERENCES public.cost_centre_master(id) ON DELETE SET NULL;
ALTER TABLE public.sales_invoices ADD COLUMN IF NOT EXISTS cost_centre_id UUID REFERENCES public.cost_centre_master(id) ON DELETE SET NULL;
ALTER TABLE public.delivery_challans ADD COLUMN IF NOT EXISTS cost_centre_id UUID REFERENCES public.cost_centre_master(id) ON DELETE SET NULL;
ALTER TABLE public.ra_bills ADD COLUMN IF NOT EXISTS cost_centre_id UUID REFERENCES public.cost_centre_master(id) ON DELETE SET NULL;
ALTER TABLE public.purchase_bills ADD COLUMN IF NOT EXISTS cost_centre_id UUID REFERENCES public.cost_centre_master(id) ON DELETE SET NULL;
ALTER TABLE public.subcontractor_bills ADD COLUMN IF NOT EXISTS cost_centre_id UUID REFERENCES public.cost_centre_master(id) ON DELETE SET NULL;
ALTER TABLE public.retention_ledger ADD COLUMN IF NOT EXISTS cost_centre_id UUID REFERENCES public.cost_centre_master(id) ON DELETE SET NULL;
ALTER TABLE public.mobilization_advance_ledger ADD COLUMN IF NOT EXISTS cost_centre_id UUID REFERENCES public.cost_centre_master(id) ON DELETE SET NULL;
ALTER TABLE public.bank_guarantees ADD COLUMN IF NOT EXISTS cost_centre_id UUID REFERENCES public.cost_centre_master(id) ON DELETE SET NULL;
ALTER TABLE public.fixed_assets ADD COLUMN IF NOT EXISTS cost_centre_id UUID REFERENCES public.cost_centre_master(id) ON DELETE SET NULL;
