
CREATE TABLE public.cost_centre_master (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  cost_centre_id TEXT NOT NULL,
  cost_centre TEXT NOT NULL,
  location TEXT,
  type TEXT,
  status TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cost_centre_master TO authenticated;
GRANT ALL ON public.cost_centre_master TO service_role;
ALTER TABLE public.cost_centre_master ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated can manage cost centres" ON public.cost_centre_master FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE TABLE public.item_master (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  item_no TEXT NOT NULL,
  item_name TEXT NOT NULL,
  item_type TEXT,
  item_sub_type TEXT,
  item_category TEXT,
  item_uom TEXT,
  hsn_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.item_master TO authenticated;
GRANT ALL ON public.item_master TO service_role;
ALTER TABLE public.item_master ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated can manage items" ON public.item_master FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE TABLE public.ledger_master (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  ledger_code TEXT NOT NULL,
  ledger_name TEXT NOT NULL,
  ledger_group TEXT,
  opening_balance NUMERIC DEFAULT 0,
  status TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ledger_master TO authenticated;
GRANT ALL ON public.ledger_master TO service_role;
ALTER TABLE public.ledger_master ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated can manage ledgers" ON public.ledger_master FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$ LANGUAGE plpgsql SET search_path = public;

CREATE TRIGGER update_cost_centre_master_updated_at BEFORE UPDATE ON public.cost_centre_master FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_item_master_updated_at BEFORE UPDATE ON public.item_master FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_ledger_master_updated_at BEFORE UPDATE ON public.ledger_master FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
