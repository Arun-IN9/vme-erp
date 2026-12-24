-- Enable RLS on previously-unprotected tables
ALTER TABLE public.subcontractor_master ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_progress_reports ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.subcontractor_master FROM anon;
REVOKE ALL ON public.daily_progress_reports FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.subcontractor_master TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.daily_progress_reports TO authenticated;
GRANT ALL ON public.subcontractor_master TO service_role;
GRANT ALL ON public.daily_progress_reports TO service_role;

CREATE POLICY "Authenticated can manage subcontractor master"
  ON public.subcontractor_master FOR ALL
  USING (auth.uid() IS NOT NULL)
  WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "Authenticated can manage daily progress reports"
  ON public.daily_progress_reports FOR ALL
  USING (auth.uid() IS NOT NULL)
  WITH CHECK (auth.uid() IS NOT NULL);