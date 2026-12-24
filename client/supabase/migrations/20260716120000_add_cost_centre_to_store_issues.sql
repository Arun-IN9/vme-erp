-- Add cost_centre_id to site_daily_store_issues
ALTER TABLE public.site_daily_store_issues
ADD COLUMN IF NOT EXISTS cost_centre_id UUID REFERENCES public.cost_centre_master(id) ON DELETE SET NULL;

-- Delete all existing data from site daily transaction tables as requested
DELETE FROM public.site_daily_nmr_reports;
DELETE FROM public.site_daily_rate_reports;
DELETE FROM public.site_daily_machinery_logs;
DELETE FROM public.site_daily_purchases;
DELETE FROM public.site_daily_store_issues;
DELETE FROM public.site_daily_cash_book;
DELETE FROM public.site_daily_inward_log;
