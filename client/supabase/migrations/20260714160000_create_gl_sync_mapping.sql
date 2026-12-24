-- VME Precast ERP: General Ledger Sync Mapping Table

CREATE TABLE IF NOT EXISTS public.posted_daily_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_table TEXT NOT NULL,
    source_id UUID NOT NULL,
    posted_at TIMESTAMPTZ DEFAULT now() NOT NULL,
    general_ledger_entry_id UUID REFERENCES public.general_ledger_entries(id) ON DELETE CASCADE,
    UNIQUE (source_table, source_id)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.posted_daily_entries TO authenticated;
GRANT ALL ON public.posted_daily_entries TO service_role;
ALTER TABLE public.posted_daily_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated can manage posted_daily_entries" ON public.posted_daily_entries FOR ALL TO authenticated USING (true) WITH CHECK (true);
