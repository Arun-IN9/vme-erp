-- 1. Create site_master table
CREATE TABLE IF NOT EXISTS public.site_master (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  location TEXT,
  status TEXT NOT NULL DEFAULT 'Active',
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enable RLS and grants
ALTER TABLE public.site_master ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.site_master TO authenticated;
GRANT ALL ON public.site_master TO service_role;

CREATE POLICY "Auth read site_master" ON public.site_master 
  FOR SELECT TO authenticated 
  USING (active = true OR public.has_role(auth.uid(), 'Admin'::public.app_role));

CREATE POLICY "Admin manage site_master" ON public.site_master 
  FOR ALL TO authenticated 
  USING (public.has_role(auth.uid(), 'Admin'::public.app_role));

CREATE TRIGGER update_site_master_updated_at 
  BEFORE UPDATE ON public.site_master 
  FOR EACH ROW 
  EXECUTE FUNCTION public.update_updated_at_column();


-- 2. Drop existing site costing tables to update references CASCADE
DROP VIEW IF EXISTS public.view_site_daily_reports CASCADE;
DROP VIEW IF EXISTS public.view_site_daily_cash_book CASCADE;

DROP TABLE IF EXISTS public.site_daily_site_engineers CASCADE;
DROP TABLE IF EXISTS public.site_daily_nmr_reports CASCADE;
DROP TABLE IF EXISTS public.site_daily_rate_reports CASCADE;
DROP TABLE IF EXISTS public.site_daily_machinery_logs CASCADE;
DROP TABLE IF EXISTS public.site_daily_purchases CASCADE;
DROP TABLE IF EXISTS public.site_daily_store_issues CASCADE;
DROP TABLE IF EXISTS public.site_daily_cash_book CASCADE;
DROP TABLE IF EXISTS public.site_daily_reports CASCADE;
DROP TABLE IF EXISTS public.site_daily_nmr_labour CASCADE;
DROP TABLE IF EXISTS public.site_daily_machinery CASCADE;
DROP TABLE IF EXISTS public.site_daily_sites CASCADE;
DROP TABLE IF EXISTS public.site_daily_contractors CASCADE;


-- 3. Re-create the dependent tables with correct references to site_master and subcontractor_master

-- NMR Labour Master (links to subcontractor_master)
CREATE TABLE public.site_daily_nmr_labour (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contractor_id UUID REFERENCES public.subcontractor_master(id) ON DELETE SET NULL,
  worker_name TEXT NOT NULL,
  designation_id UUID REFERENCES public.site_daily_designations(id) ON DELETE SET NULL,
  rate_8hrs NUMERIC NOT NULL DEFAULT 0,
  rate_hr NUMERIC GENERATED ALWAYS AS (rate_8hrs / 8.0) STORED,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Machinery Master (links to subcontractor_master)
CREATE TABLE public.site_daily_machinery (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id UUID REFERENCES public.subcontractor_master(id) ON DELETE SET NULL,
  machinery_type TEXT NOT NULL,
  monthly_rate NUMERIC NOT NULL DEFAULT 0,
  billing_type TEXT NOT NULL CHECK (billing_type IN ('hours', 'days')),
  no_of_billing_units_per_month NUMERIC NOT NULL DEFAULT 1,
  rate_per_billing_unit NUMERIC GENERATED ALWAYS AS (
    CASE WHEN no_of_billing_units_per_month = 0 THEN 0 ELSE monthly_rate / no_of_billing_units_per_month END
  ) STORED,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Site Engineers Join Table (links to site_master)
CREATE TABLE public.site_daily_site_engineers (
  site_id UUID NOT NULL REFERENCES public.site_master(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  PRIMARY KEY (site_id, user_id)
);

-- NMR Report
CREATE TABLE public.site_daily_nmr_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id UUID NOT NULL REFERENCES public.site_master(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  contractor_id UUID REFERENCES public.subcontractor_master(id) ON DELETE SET NULL,
  worker_id UUID REFERENCES public.site_daily_nmr_labour(id) ON DELETE SET NULL,
  type_of_work TEXT,
  start_time TIME NOT NULL,
  close_time TIME NOT NULL,
  qty NUMERIC NOT NULL DEFAULT 0,
  rate NUMERIC NOT NULL DEFAULT 0,
  amount NUMERIC GENERATED ALWAYS AS (qty * rate) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Rate Report
CREATE TABLE public.site_daily_rate_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id UUID NOT NULL REFERENCES public.site_master(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  contractor_id UUID REFERENCES public.subcontractor_master(id) ON DELETE SET NULL,
  rate_id UUID REFERENCES public.site_daily_rates(id) ON DELETE SET NULL,
  qty NUMERIC NOT NULL DEFAULT 0,
  rate NUMERIC NOT NULL DEFAULT 0,
  amount NUMERIC GENERATED ALWAYS AS (qty * rate) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Machinery Log
CREATE TABLE public.site_daily_machinery_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id UUID NOT NULL REFERENCES public.site_master(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  machinery_supplier_id UUID REFERENCES public.subcontractor_master(id) ON DELETE SET NULL,
  machinery_id UUID REFERENCES public.site_daily_machinery(id) ON DELETE SET NULL,
  start_time TIME NOT NULL,
  close_time TIME NOT NULL,
  qty NUMERIC NOT NULL DEFAULT 0,
  rate NUMERIC NOT NULL DEFAULT 0,
  amount NUMERIC GENERATED ALWAYS AS (qty * rate) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Purchase Register
CREATE TABLE public.site_daily_purchases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id UUID NOT NULL REFERENCES public.site_master(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  supplier_id UUID REFERENCES public.site_daily_suppliers(id) ON DELETE SET NULL,
  item_id UUID REFERENCES public.site_daily_items(id) ON DELETE SET NULL,
  qty NUMERIC NOT NULL DEFAULT 0,
  rate NUMERIC NOT NULL DEFAULT 0,
  amount NUMERIC GENERATED ALWAYS AS (qty * rate) STORED,
  payment_type TEXT NOT NULL CHECK (payment_type IN ('Cash', 'Credit')),
  amount_paid NUMERIC NOT NULL DEFAULT 0,
  balance_to_pay NUMERIC GENERATED ALWAYS AS (qty * rate - amount_paid) STORED,
  dc_details TEXT,
  remarks TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Store/Issue Register
CREATE TABLE public.site_daily_store_issues (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id UUID NOT NULL REFERENCES public.site_master(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  item_id UUID REFERENCES public.site_daily_items(id) ON DELETE SET NULL,
  issued_to_worker_id UUID REFERENCES public.site_daily_nmr_labour(id) ON DELETE SET NULL,
  issued_to_contractor_id UUID REFERENCES public.subcontractor_master(id) ON DELETE SET NULL,
  issued_to_site_id UUID REFERENCES public.site_master(id) ON DELETE CASCADE,
  qty NUMERIC NOT NULL DEFAULT 0,
  rate NUMERIC NOT NULL DEFAULT 0,
  amount NUMERIC GENERATED ALWAYS AS (qty * rate) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Cash Book
CREATE TABLE public.site_daily_cash_book (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id UUID NOT NULL REFERENCES public.site_master(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  contractor_id UUID REFERENCES public.subcontractor_master(id) ON DELETE SET NULL,
  supplier_id UUID REFERENCES public.site_daily_suppliers(id) ON DELETE SET NULL,
  accounting_head_id UUID REFERENCES public.site_daily_accounting_heads(id) ON DELETE SET NULL,
  amount_dt NUMERIC NOT NULL DEFAULT 0,
  amount_cr NUMERIC NOT NULL DEFAULT 0,
  voucher_no TEXT,
  remarks TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Daily Site Report
CREATE TABLE public.site_daily_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id UUID NOT NULL REFERENCES public.site_master(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  elements_erected NUMERIC NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (site_id, date)
);


-- 4. Recreate Database Views
-- view_site_daily_reports
CREATE OR REPLACE VIEW public.view_site_daily_reports AS
WITH nmr_sum AS (
  SELECT site_id, date, COALESCE(SUM(amount), 0) as nmr_cost
  FROM public.site_daily_nmr_reports
  GROUP BY site_id, date
),
rate_sum AS (
  SELECT site_id, date, COALESCE(SUM(amount), 0) as rate_cost
  FROM public.site_daily_rate_reports
  GROUP BY site_id, date
),
machinery_sum AS (
  SELECT site_id, date, COALESCE(SUM(amount), 0) as machinery_cost
  FROM public.site_daily_machinery_logs
  GROUP BY site_id, date
),
store_sum AS (
  SELECT site_id, date, COALESCE(SUM(amount), 0) as consumable_cost
  FROM public.site_daily_store_issues
  GROUP BY site_id, date
),
dates_sites AS (
  SELECT site_id, date FROM nmr_sum
  UNION SELECT site_id, date FROM rate_sum
  UNION SELECT site_id, date FROM machinery_sum
  UNION SELECT site_id, date FROM store_sum
  UNION SELECT site_id, date FROM public.site_daily_reports
)
SELECT 
  ds.site_id,
  ds.date,
  (COALESCE(n.nmr_cost, 0) + COALESCE(r.rate_cost, 0))::NUMERIC as labour_cost,
  COALESCE(m.machinery_cost, 0)::NUMERIC as machinery_cost,
  COALESCE(s.consumable_cost, 0)::NUMERIC as consumable_cost,
  (COALESCE(n.nmr_cost, 0) + COALESCE(r.rate_cost, 0) + COALESCE(m.machinery_cost, 0) + COALESCE(s.consumable_cost, 0))::NUMERIC as total_costs,
  COALESCE(rep.elements_erected, 0)::NUMERIC as elements_erected,
  (CASE 
    WHEN COALESCE(rep.elements_erected, 0) = 0 THEN 0 
    ELSE (COALESCE(n.nmr_cost, 0) + COALESCE(r.rate_cost, 0) + COALESCE(m.machinery_cost, 0) + COALESCE(s.consumable_cost, 0)) / rep.elements_erected 
  END)::NUMERIC as cost_per_element,
  rep.id as report_id
FROM dates_sites ds
LEFT JOIN nmr_sum n ON ds.site_id = n.site_id AND ds.date = n.date
LEFT JOIN rate_sum r ON ds.site_id = r.site_id AND ds.date = r.date
LEFT JOIN machinery_sum m ON ds.site_id = m.site_id AND ds.date = m.date
LEFT JOIN store_sum s ON ds.site_id = s.site_id AND ds.date = s.date
LEFT JOIN public.site_daily_reports rep ON ds.site_id = rep.site_id AND ds.date = rep.date;

-- view_site_daily_cash_book
CREATE OR REPLACE VIEW public.view_site_daily_cash_book AS
SELECT 
  id,
  site_id,
  date,
  contractor_id,
  supplier_id,
  accounting_head_id,
  amount_dt,
  amount_cr,
  voucher_no,
  remarks,
  created_at,
  SUM(amount_dt - amount_cr) OVER (PARTITION BY site_id ORDER BY date ASC, created_at ASC)::NUMERIC as closing_balance
FROM public.site_daily_cash_book;


-- 5. Enable RLS and create Row Level Security policies

ALTER TABLE public.site_daily_nmr_labour ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_daily_machinery ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_daily_site_engineers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_daily_nmr_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_daily_rate_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_daily_machinery_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_daily_purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_daily_store_issues ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_daily_cash_book ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_daily_reports ENABLE ROW LEVEL SECURITY;

-- Grants
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;

-- Recreate policy check function using site_master
CREATE OR REPLACE FUNCTION public.check_site_access(_site_id UUID)
RETURNS BOOLEAN AS $$
BEGIN
  RETURN (
    public.has_role(auth.uid(), 'Admin'::public.app_role)
    OR public.has_role(auth.uid(), 'Accounts'::public.app_role)
    OR public.has_role(auth.uid(), 'Management'::public.app_role)
    OR EXISTS (
      SELECT 1 FROM public.site_daily_site_engineers 
      WHERE site_id = _site_id AND user_id = auth.uid()
    )
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Master table read/writes
CREATE POLICY "Auth read nmr_labour" ON public.site_daily_nmr_labour FOR SELECT TO authenticated USING (active = true OR public.has_role(auth.uid(), 'Admin'::public.app_role));
CREATE POLICY "Admin manage nmr_labour" ON public.site_daily_nmr_labour FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'Admin'::public.app_role));
CREATE POLICY "Site Engineer add nmr_labour" ON public.site_daily_nmr_labour FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'Site Engineer'::public.app_role));

CREATE POLICY "Auth read machinery" ON public.site_daily_machinery FOR SELECT TO authenticated USING (active = true OR public.has_role(auth.uid(), 'Admin'::public.app_role));
CREATE POLICY "Admin manage machinery" ON public.site_daily_machinery FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'Admin'::public.app_role));
CREATE POLICY "Site Engineer add machinery" ON public.site_daily_machinery FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'Site Engineer'::public.app_role));

CREATE POLICY "Auth read site_engineers" ON public.site_daily_site_engineers FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admin manage site_engineers" ON public.site_daily_site_engineers FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'Admin'::public.app_role));

-- Transaction tables RLS
CREATE POLICY "Assigned site access NMR" ON public.site_daily_nmr_reports FOR ALL TO authenticated USING (public.check_site_access(site_id)) WITH CHECK (public.check_site_access(site_id));
CREATE POLICY "Assigned site access Rate" ON public.site_daily_rate_reports FOR ALL TO authenticated USING (public.check_site_access(site_id)) WITH CHECK (public.check_site_access(site_id));
CREATE POLICY "Assigned site access Machinery" ON public.site_daily_machinery_logs FOR ALL TO authenticated USING (public.check_site_access(site_id)) WITH CHECK (public.check_site_access(site_id));
CREATE POLICY "Assigned site access Purchases" ON public.site_daily_purchases FOR ALL TO authenticated USING (public.check_site_access(site_id)) WITH CHECK (public.check_site_access(site_id));
CREATE POLICY "Assigned site access Store" ON public.site_daily_store_issues FOR ALL TO authenticated USING (public.check_site_access(site_id)) WITH CHECK (public.check_site_access(site_id));
CREATE POLICY "Assigned site access Reports" ON public.site_daily_reports FOR ALL TO authenticated USING (public.check_site_access(site_id)) WITH CHECK (public.check_site_access(site_id));

CREATE POLICY "Cash book access" ON public.site_daily_cash_book FOR ALL TO authenticated
  USING (
    public.has_role(auth.uid(), 'Admin'::public.app_role)
    OR public.has_role(auth.uid(), 'Accounts'::public.app_role)
    OR EXISTS (
      SELECT 1 FROM public.site_daily_site_engineers 
      WHERE site_id = site_daily_cash_book.site_id AND user_id = auth.uid()
    )
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'Admin'::public.app_role)
    OR public.has_role(auth.uid(), 'Accounts'::public.app_role)
    OR EXISTS (
      SELECT 1 FROM public.site_daily_site_engineers 
      WHERE site_id = site_daily_cash_book.site_id AND user_id = auth.uid()
    )
  );


-- 6. Recreate Timestamptz Triggers
CREATE TRIGGER update_site_daily_nmr_labour_updated_at BEFORE UPDATE ON public.site_daily_nmr_labour FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_site_daily_machinery_updated_at BEFORE UPDATE ON public.site_daily_machinery FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_site_daily_nmr_reports_updated_at BEFORE UPDATE ON public.site_daily_nmr_reports FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_site_daily_rate_reports_updated_at BEFORE UPDATE ON public.site_daily_rate_reports FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_site_daily_machinery_logs_updated_at BEFORE UPDATE ON public.site_daily_machinery_logs FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_site_daily_purchases_updated_at BEFORE UPDATE ON public.site_daily_purchases FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_site_daily_store_issues_updated_at BEFORE UPDATE ON public.site_daily_store_issues FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_site_daily_cash_book_updated_at BEFORE UPDATE ON public.site_daily_cash_book FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_site_daily_reports_updated_at BEFORE UPDATE ON public.site_daily_reports FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
