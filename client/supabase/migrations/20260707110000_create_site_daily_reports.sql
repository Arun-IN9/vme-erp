-- 1. Alter app_role enum type to add new roles
-- Note: In Postgres, ADD VALUE IF NOT EXISTS is safe to run
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'Site Engineer';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'Accounts';
COMMIT;

-- ============================================================================
-- 2. MASTER TABLES
-- ============================================================================

-- Site Master
CREATE TABLE IF NOT EXISTS public.site_daily_sites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  location TEXT,
  status TEXT NOT NULL DEFAULT 'Active',
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Contractor/Supplier Master (labour & machinery)
CREATE TABLE IF NOT EXISTS public.site_daily_contractors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  contact TEXT,
  gst_pan TEXT,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Designation Master
CREATE TABLE IF NOT EXISTS public.site_daily_designations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- NMR Labour Master
CREATE TABLE IF NOT EXISTS public.site_daily_nmr_labour (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contractor_id UUID REFERENCES public.site_daily_contractors(id) ON DELETE SET NULL,
  worker_name TEXT NOT NULL,
  designation_id UUID REFERENCES public.site_daily_designations(id) ON DELETE SET NULL,
  rate_8hrs NUMERIC NOT NULL DEFAULT 0,
  rate_hr NUMERIC GENERATED ALWAYS AS (rate_8hrs / 8.0) STORED,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Unit Master
CREATE TABLE IF NOT EXISTS public.site_daily_units (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Rate Master (piece-rate work)
CREATE TABLE IF NOT EXISTS public.site_daily_rates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type_of_work TEXT NOT NULL,
  unit_id UUID REFERENCES public.site_daily_units(id) ON DELETE SET NULL,
  rate_unit NUMERIC NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Machinery Master
CREATE TABLE IF NOT EXISTS public.site_daily_machinery (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id UUID REFERENCES public.site_daily_contractors(id) ON DELETE SET NULL,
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

-- Supplier Master (materials)
CREATE TABLE IF NOT EXISTS public.site_daily_suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  gst_details TEXT,
  address TEXT,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Item Master (consumables/materials)
CREATE TABLE IF NOT EXISTS public.site_daily_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_name TEXT NOT NULL,
  unit_id UUID REFERENCES public.site_daily_units(id) ON DELETE SET NULL,
  default_rate_unit NUMERIC NOT NULL DEFAULT 0,
  category TEXT NOT NULL, -- Consumable, Hardware, Steel, etc.
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Accounting Head Master
CREATE TABLE IF NOT EXISTS public.site_daily_accounting_heads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Join table for Site Engineers assigned to Sites
CREATE TABLE IF NOT EXISTS public.site_daily_site_engineers (
  site_id UUID NOT NULL REFERENCES public.site_daily_sites(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  PRIMARY KEY (site_id, user_id)
);

-- ============================================================================
-- 3. TRANSACTIONAL DATA TABLES
-- ============================================================================

-- NMR Report (time-based labour log)
CREATE TABLE IF NOT EXISTS public.site_daily_nmr_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id UUID NOT NULL REFERENCES public.site_daily_sites(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  contractor_id UUID REFERENCES public.site_daily_contractors(id) ON DELETE SET NULL,
  worker_id UUID REFERENCES public.site_daily_nmr_labour(id) ON DELETE SET NULL,
  type_of_work TEXT,
  start_time TIME NOT NULL,
  close_time TIME NOT NULL,
  qty NUMERIC NOT NULL DEFAULT 0, -- hours worked
  rate NUMERIC NOT NULL DEFAULT 0,
  amount NUMERIC GENERATED ALWAYS AS (qty * rate) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Rate Report (piece-rate labour log)
CREATE TABLE IF NOT EXISTS public.site_daily_rate_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id UUID NOT NULL REFERENCES public.site_daily_sites(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  contractor_id UUID REFERENCES public.site_daily_contractors(id) ON DELETE SET NULL,
  rate_id UUID REFERENCES public.site_daily_rates(id) ON DELETE SET NULL,
  qty NUMERIC NOT NULL DEFAULT 0,
  rate NUMERIC NOT NULL DEFAULT 0,
  amount NUMERIC GENERATED ALWAYS AS (qty * rate) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Machinery Log
CREATE TABLE IF NOT EXISTS public.site_daily_machinery_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id UUID NOT NULL REFERENCES public.site_daily_sites(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  machinery_supplier_id UUID REFERENCES public.site_daily_contractors(id) ON DELETE SET NULL,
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
CREATE TABLE IF NOT EXISTS public.site_daily_purchases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id UUID NOT NULL REFERENCES public.site_daily_sites(id) ON DELETE CASCADE,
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
CREATE TABLE IF NOT EXISTS public.site_daily_store_issues (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id UUID NOT NULL REFERENCES public.site_daily_sites(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  item_id UUID REFERENCES public.site_daily_items(id) ON DELETE SET NULL,
  issued_to_worker_id UUID REFERENCES public.site_daily_nmr_labour(id) ON DELETE SET NULL,
  issued_to_contractor_id UUID REFERENCES public.site_daily_contractors(id) ON DELETE SET NULL,
  issued_to_site_id UUID REFERENCES public.site_daily_sites(id) ON DELETE SET NULL,
  qty NUMERIC NOT NULL DEFAULT 0,
  rate NUMERIC NOT NULL DEFAULT 0,
  amount NUMERIC GENERATED ALWAYS AS (qty * rate) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Cash Book
CREATE TABLE IF NOT EXISTS public.site_daily_cash_book (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id UUID NOT NULL REFERENCES public.site_daily_sites(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  contractor_id UUID REFERENCES public.site_daily_contractors(id) ON DELETE SET NULL,
  supplier_id UUID REFERENCES public.site_daily_suppliers(id) ON DELETE SET NULL,
  accounting_head_id UUID REFERENCES public.site_daily_accounting_heads(id) ON DELETE SET NULL,
  amount_dt NUMERIC NOT NULL DEFAULT 0, -- Debit
  amount_cr NUMERIC NOT NULL DEFAULT 0, -- Credit
  voucher_no TEXT,
  remarks TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Note: Rename/Fix the column amount_cr type (fixed from KEY_VALUE_CR to NUMERIC)
ALTER TABLE public.site_daily_cash_book DROP COLUMN IF EXISTS amount_cr;
ALTER TABLE public.site_daily_cash_book ADD COLUMN amount_cr NUMERIC NOT NULL DEFAULT 0;

-- Daily Site Report table (to hold manual elements_erected count)
CREATE TABLE IF NOT EXISTS public.site_daily_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id UUID NOT NULL REFERENCES public.site_daily_sites(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  elements_erected NUMERIC NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (site_id, date)
);

-- ============================================================================
-- 4. DATABASE VIEWS
-- ============================================================================

-- Daily Site Reports Cost Aggregation View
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

-- Cash Book View with Running Closing Balance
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

-- ============================================================================
-- 5. GRANTS & RLS ENABLEMENT
-- ============================================================================

-- Enable RLS on all tables
ALTER TABLE public.site_daily_sites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_daily_contractors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_daily_designations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_daily_nmr_labour ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_daily_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_daily_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_daily_machinery ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_daily_suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_daily_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_daily_accounting_heads ENABLE ROW LEVEL SECURITY;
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

-- ============================================================================
-- 6. RLS POLICIES
-- ============================================================================

-- Helper functions exist: public.has_role(uuid, public.app_role)
-- 6.1. Master Tables Policies (Site, Contractor, Designation, NMR Labour, Unit, Rate, Machinery, Supplier, Item, Accounting Head)
-- Allow all authenticated users to read masters, but only Admin can modify/insert, and Site Engineers can also insert to support "+ Add new"

-- Sites
CREATE POLICY "Auth read sites" ON public.site_daily_sites FOR SELECT TO authenticated USING (active = true OR public.has_role(auth.uid(), 'Admin'::public.app_role));
CREATE POLICY "Admin manage sites" ON public.site_daily_sites FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'Admin'::public.app_role));

-- Contractors
CREATE POLICY "Auth read contractors" ON public.site_daily_contractors FOR SELECT TO authenticated USING (active = true OR public.has_role(auth.uid(), 'Admin'::public.app_role));
CREATE POLICY "Admin manage contractors" ON public.site_daily_contractors FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'Admin'::public.app_role));
CREATE POLICY "Site Engineer add contractors" ON public.site_daily_contractors FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'Site Engineer'::public.app_role));

-- Designations
CREATE POLICY "Auth read designations" ON public.site_daily_designations FOR SELECT TO authenticated USING (active = true OR public.has_role(auth.uid(), 'Admin'::public.app_role));
CREATE POLICY "Admin manage designations" ON public.site_daily_designations FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'Admin'::public.app_role));
CREATE POLICY "Site Engineer add designations" ON public.site_daily_designations FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'Site Engineer'::public.app_role));

-- NMR Labour
CREATE POLICY "Auth read nmr_labour" ON public.site_daily_nmr_labour FOR SELECT TO authenticated USING (active = true OR public.has_role(auth.uid(), 'Admin'::public.app_role));
CREATE POLICY "Admin manage nmr_labour" ON public.site_daily_nmr_labour FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'Admin'::public.app_role));
CREATE POLICY "Site Engineer add nmr_labour" ON public.site_daily_nmr_labour FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'Site Engineer'::public.app_role));

-- Units
CREATE POLICY "Auth read units" ON public.site_daily_units FOR SELECT TO authenticated USING (active = true OR public.has_role(auth.uid(), 'Admin'::public.app_role));
CREATE POLICY "Admin manage units" ON public.site_daily_units FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'Admin'::public.app_role));
CREATE POLICY "Site Engineer add units" ON public.site_daily_units FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'Site Engineer'::public.app_role));

-- Rates
CREATE POLICY "Auth read rates" ON public.site_daily_rates FOR SELECT TO authenticated USING (active = true OR public.has_role(auth.uid(), 'Admin'::public.app_role));
CREATE POLICY "Admin manage rates" ON public.site_daily_rates FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'Admin'::public.app_role));
CREATE POLICY "Site Engineer add rates" ON public.site_daily_rates FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'Site Engineer'::public.app_role));

-- Machinery
CREATE POLICY "Auth read machinery" ON public.site_daily_machinery FOR SELECT TO authenticated USING (active = true OR public.has_role(auth.uid(), 'Admin'::public.app_role));
CREATE POLICY "Admin manage machinery" ON public.site_daily_machinery FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'Admin'::public.app_role));
CREATE POLICY "Site Engineer add machinery" ON public.site_daily_machinery FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'Site Engineer'::public.app_role));

-- Suppliers
CREATE POLICY "Auth read suppliers" ON public.site_daily_suppliers FOR SELECT TO authenticated USING (active = true OR public.has_role(auth.uid(), 'Admin'::public.app_role));
CREATE POLICY "Admin manage suppliers" ON public.site_daily_suppliers FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'Admin'::public.app_role));
CREATE POLICY "Site Engineer add suppliers" ON public.site_daily_suppliers FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'Site Engineer'::public.app_role));

-- Items
CREATE POLICY "Auth read items" ON public.site_daily_items FOR SELECT TO authenticated USING (active = true OR public.has_role(auth.uid(), 'Admin'::public.app_role));
CREATE POLICY "Admin manage items" ON public.site_daily_items FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'Admin'::public.app_role));
CREATE POLICY "Site Engineer add items" ON public.site_daily_items FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'Site Engineer'::public.app_role));

-- Accounting Heads
CREATE POLICY "Auth read accounting_heads" ON public.site_daily_accounting_heads FOR SELECT TO authenticated USING (active = true OR public.has_role(auth.uid(), 'Admin'::public.app_role));
CREATE POLICY "Admin manage accounting_heads" ON public.site_daily_accounting_heads FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'Admin'::public.app_role));
CREATE POLICY "Site Engineer add accounting_heads" ON public.site_daily_accounting_heads FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'Site Engineer'::public.app_role));

-- Site Engineers Join Table (Admin managed, select for authenticated)
CREATE POLICY "Auth read site_engineers" ON public.site_daily_site_engineers FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admin manage site_engineers" ON public.site_daily_site_engineers FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'Admin'::public.app_role));

-- 6.2. Transactional Tables Policies
-- Site Engineers can only read/write logs for their assigned sites.
-- Admins can manage everything. Accounts can read everything.

-- Helper check for assigned site
-- Returns true if the user is an Admin, Accounts (can view all), or a Site Engineer assigned to that site.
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

-- NMR Reports
CREATE POLICY "Assigned site access NMR" ON public.site_daily_nmr_reports FOR ALL TO authenticated USING (public.check_site_access(site_id)) WITH CHECK (public.check_site_access(site_id));

-- Rate Reports
CREATE POLICY "Assigned site access Rate" ON public.site_daily_rate_reports FOR ALL TO authenticated USING (public.check_site_access(site_id)) WITH CHECK (public.check_site_access(site_id));

-- Machinery Logs
CREATE POLICY "Assigned site access Machinery" ON public.site_daily_machinery_logs FOR ALL TO authenticated USING (public.check_site_access(site_id)) WITH CHECK (public.check_site_access(site_id));

-- Purchase Register
CREATE POLICY "Assigned site access Purchases" ON public.site_daily_purchases FOR ALL TO authenticated USING (public.check_site_access(site_id)) WITH CHECK (public.check_site_access(site_id));

-- Store Issues
CREATE POLICY "Assigned site access Store" ON public.site_daily_store_issues FOR ALL TO authenticated USING (public.check_site_access(site_id)) WITH CHECK (public.check_site_access(site_id));

-- Reports Elements Erected
CREATE POLICY "Assigned site access Reports" ON public.site_daily_reports FOR ALL TO authenticated USING (public.check_site_access(site_id)) WITH CHECK (public.check_site_access(site_id));

-- Cash Book (Accounts role and Admin can manage all. Site engineers can manage for their assigned site).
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

-- ============================================================================
-- 7. TIMESTAMPTZ TRIGGER FOR UPDATES
-- ============================================================================
CREATE TRIGGER update_site_daily_sites_updated_at BEFORE UPDATE ON public.site_daily_sites FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_site_daily_contractors_updated_at BEFORE UPDATE ON public.site_daily_contractors FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_site_daily_designations_updated_at BEFORE UPDATE ON public.site_daily_designations FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_site_daily_nmr_labour_updated_at BEFORE UPDATE ON public.site_daily_nmr_labour FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_site_daily_units_updated_at BEFORE UPDATE ON public.site_daily_units FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_site_daily_rates_updated_at BEFORE UPDATE ON public.site_daily_rates FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_site_daily_machinery_updated_at BEFORE UPDATE ON public.site_daily_machinery FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_site_daily_suppliers_updated_at BEFORE UPDATE ON public.site_daily_suppliers FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_site_daily_items_updated_at BEFORE UPDATE ON public.site_daily_items FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_site_daily_accounting_heads_updated_at BEFORE UPDATE ON public.site_daily_accounting_heads FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_site_daily_nmr_reports_updated_at BEFORE UPDATE ON public.site_daily_nmr_reports FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_site_daily_rate_reports_updated_at BEFORE UPDATE ON public.site_daily_rate_reports FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_site_daily_machinery_logs_updated_at BEFORE UPDATE ON public.site_daily_machinery_logs FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_site_daily_purchases_updated_at BEFORE UPDATE ON public.site_daily_purchases FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_site_daily_store_issues_updated_at BEFORE UPDATE ON public.site_daily_store_issues FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_site_daily_cash_book_updated_at BEFORE UPDATE ON public.site_daily_cash_book FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_site_daily_reports_updated_at BEFORE UPDATE ON public.site_daily_reports FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
