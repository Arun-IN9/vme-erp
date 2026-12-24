-- =============================================================================
-- 05  Section C: missing columns and tables
-- STATUS: tested on local vme_erp_dev only. NOT APPLIED on live.
-- Run this BEFORE releasing the matching client code. Safe to run twice.
-- Add-only: 31 nullable columns, 6 tables, 3 functions. Nothing is dropped,
-- renamed or updated, and no existing row changes (no column has a default).
-- Same SQL as server/db/migrations/0004_section_c.sql.
-- Rollback: docs/sql/05-rollback.sql
--
-- NOT here, because it changes a cost shown today: cost_centre_id on
-- site_daily_store_issues (docs/section-c-pending-amounts.md, P6).
-- =============================================================================
BEGIN;
SET LOCAL lock_timeout = '5s';  -- give up instead of blocking users if a table is busy

-- ---------- 1. Columns ----------

-- Salary Master, blue-collar. No default: 0 would hide employee_salary_details.
ALTER TABLE public.blue_collar_employees ADD COLUMN IF NOT EXISTS epf_deduction  numeric;
ALTER TABLE public.blue_collar_employees ADD COLUMN IF NOT EXISTS esi_deduction  numeric;
ALTER TABLE public.blue_collar_employees ADD COLUMN IF NOT EXISTS final_salary   numeric;
ALTER TABLE public.blue_collar_employees ADD COLUMN IF NOT EXISTS effective_from date;

-- Sales Order and Configurator: customer details
ALTER TABLE public.sales_enquiries ADD COLUMN IF NOT EXISTS mobile        text;
ALTER TABLE public.sales_enquiries ADD COLUMN IF NOT EXISTS address_line1 text;
ALTER TABLE public.sales_enquiries ADD COLUMN IF NOT EXISTS address_line2 text;
ALTER TABLE public.sales_enquiries ADD COLUMN IF NOT EXISTS city          text;
ALTER TABLE public.sales_enquiries ADD COLUMN IF NOT EXISTS state         text;
ALTER TABLE public.sales_enquiries ADD COLUMN IF NOT EXISTS gst_no        text;

-- Masters > Rates
ALTER TABLE public.rate_history ADD COLUMN IF NOT EXISTS old_rate numeric;
ALTER TABLE public.rate_history ADD COLUMN IF NOT EXISTS reason   text;

-- Purchase Orders after a GRN
ALTER TABLE public.purchase_order_lines ADD COLUMN IF NOT EXISTS received_quantity numeric(15,3);
ALTER TABLE public.purchase_orders      ADD COLUMN IF NOT EXISTS total_amount      numeric(15,2);

-- Sales & RA Billing: invoices
ALTER TABLE public.sales_invoices ADD COLUMN IF NOT EXISTS cost_centre_id     uuid REFERENCES public.cost_centre_master(id) ON DELETE SET NULL;
ALTER TABLE public.sales_invoices ADD COLUMN IF NOT EXISTS project_id         uuid REFERENCES public.project_master(id) ON DELETE SET NULL;
ALTER TABLE public.sales_invoices ADD COLUMN IF NOT EXISTS place_of_supply    text;
ALTER TABLE public.sales_invoices ADD COLUMN IF NOT EXISTS cgst_rate          numeric(5,2);
ALTER TABLE public.sales_invoices ADD COLUMN IF NOT EXISTS cgst_amount        numeric(15,2);
ALTER TABLE public.sales_invoices ADD COLUMN IF NOT EXISTS sgst_rate          numeric(5,2);
ALTER TABLE public.sales_invoices ADD COLUMN IF NOT EXISTS sgst_amount        numeric(15,2);
ALTER TABLE public.sales_invoices ADD COLUMN IF NOT EXISTS igst_rate          numeric(5,2);
ALTER TABLE public.sales_invoices ADD COLUMN IF NOT EXISTS igst_amount        numeric(15,2);
ALTER TABLE public.sales_invoices ADD COLUMN IF NOT EXISTS freight_charges    numeric(15,2);
ALTER TABLE public.sales_invoices ADD COLUMN IF NOT EXISTS freight_gst_rate   numeric(5,2);
ALTER TABLE public.sales_invoices ADD COLUMN IF NOT EXISTS freight_gst_amount numeric(15,2);
ALTER TABLE public.sales_invoices ADD COLUMN IF NOT EXISTS eway_bill_no       text;
ALTER TABLE public.sales_invoices ADD COLUMN IF NOT EXISTS irn_no             text;
ALTER TABLE public.sales_invoices ADD COLUMN IF NOT EXISTS reverse_charge     boolean;

-- Sales & RA Billing: challans
ALTER TABLE public.delivery_challans ADD COLUMN IF NOT EXISTS cost_centre_id uuid REFERENCES public.cost_centre_master(id) ON DELETE SET NULL;

-- Purchase bills: every attached file, not only the first
ALTER TABLE public.purchase_invoices ADD COLUMN IF NOT EXISTS attachments jsonb;

-- ---------- 2. Tables ----------

-- project_id may be empty (a cost centre need not have a project).
-- RESTRICT: a project with RA bills cannot be deleted.
CREATE TABLE IF NOT EXISTS public.ra_bills (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_no                 text NOT NULL UNIQUE,
  date                    date NOT NULL DEFAULT CURRENT_DATE,
  project_id              uuid REFERENCES public.project_master(id) ON DELETE RESTRICT,
  cost_centre_id          uuid REFERENCES public.cost_centre_master(id) ON DELETE SET NULL,
  milestone_description   text NOT NULL,
  certified_value         numeric(15,2) NOT NULL DEFAULT 0,
  gst_rate                numeric(5,2)  NOT NULL DEFAULT 18,
  gst_amount              numeric(15,2) NOT NULL DEFAULT 0,
  retention_percent       numeric(5,2)  NOT NULL DEFAULT 5,
  retention_amount        numeric(15,2) NOT NULL DEFAULT 0,
  mobilization_adjustment numeric(15,2) NOT NULL DEFAULT 0,
  tds_deducted_by_client  numeric(15,2) NOT NULL DEFAULT 0,
  net_payable             numeric(15,2) NOT NULL DEFAULT 0,
  status                  text NOT NULL DEFAULT 'Pending',
  remarks                 text,
  created_at              timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ra_bills_project_id_idx ON public.ra_bills (project_id);

CREATE TABLE IF NOT EXISTS public.bank_guarantees (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bg_no             text NOT NULL UNIQUE,
  bg_type           text NOT NULL,
  project_id        uuid REFERENCES public.project_master(id) ON DELETE SET NULL,
  cost_centre_id    uuid REFERENCES public.cost_centre_master(id) ON DELETE SET NULL,
  amount            numeric(15,2) NOT NULL DEFAULT 0,
  issuing_bank      text NOT NULL,
  issue_date        date NOT NULL,
  expiry_date       date NOT NULL,
  claim_expiry_date date,
  bank_charges      numeric(15,2) NOT NULL DEFAULT 0,
  status            text NOT NULL DEFAULT 'Active',
  remarks           text,
  created_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.fixed_assets (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_name             text NOT NULL,
  asset_category         text NOT NULL,
  purchase_cost          numeric(15,2) NOT NULL DEFAULT 0,
  purchase_date          date NOT NULL,
  companies_act_dep_rate numeric(5,2) NOT NULL DEFAULT 0,
  income_tax_dep_rate    numeric(5,2) NOT NULL DEFAULT 0,
  project_id             uuid REFERENCES public.project_master(id) ON DELETE SET NULL,
  cost_centre_id         uuid REFERENCES public.cost_centre_master(id) ON DELETE SET NULL,
  status                 text NOT NULL DEFAULT 'Active',
  created_at             timestamptz NOT NULL DEFAULT now()
);

-- project_id is text: the app sends the project id, or the project code when there is no id.
CREATE TABLE IF NOT EXISTS public.post_production_expenses (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id text NOT NULL,
  category   text NOT NULL CHECK (category IN ('Transportation', 'Erection', 'Machinery', 'Other')),
  label      text,
  amount     numeric(15,2) NOT NULL DEFAULT 0 CHECK (amount >= 0),
  remarks    text,
  entered_by text,
  entered_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS post_production_expenses_project_idx ON public.post_production_expenses (project_id);

-- One survey per enquiry: the app saves with ON CONFLICT (enquiry_id).
CREATE TABLE IF NOT EXISTS public.enquiry_topography_surveys (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  enquiry_id      text NOT NULL UNIQUE,
  enquiry_no      text,
  customer_name   text,
  project_name    text,
  product_type    text DEFAULT 'Compound Wall',
  sides           jsonb NOT NULL DEFAULT '[]'::jsonb,
  generated_bays  jsonb DEFAULT '[]'::jsonb,
  survey_points   jsonb DEFAULT '[]'::jsonb,
  material_workout jsonb,  -- quotations use these saved figures
  total_length_m  numeric(10,2) DEFAULT 0,
  standard_slab_m numeric(10,2) DEFAULT 7.0,
  total_bays      integer DEFAULT 0,
  survey_date     date DEFAULT CURRENT_DATE,
  notes           text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.project_3d_layouts (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_code   text NOT NULL UNIQUE,
  project_name   text,
  product_key    text,
  product_name   text,
  boxes          jsonb NOT NULL DEFAULT '[]'::jsonb,
  rods           jsonb DEFAULT '[]'::jsonb,
  inputs         jsonb DEFAULT '{}'::jsonb,
  elements_count integer DEFAULT 0,
  created_at     timestamptz DEFAULT now(),
  updated_at     timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS project_3d_layouts_name_idx ON public.project_3d_layouts (project_name);

-- ---------- 3. Who may use the finance tables (D6: accounts team to confirm) ----------
-- To change it later, edit the two lists and run only this CREATE OR REPLACE.
CREATE OR REPLACE FUNCTION public.can_use_finance_table(p_table text) RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM unnest(
             CASE p_table
               WHEN 'ra_bills' THEN ARRAY['Admin', 'Management', 'Accounts', 'Billing Team', 'Sales']
               ELSE                 ARRAY['Admin', 'Management', 'Accounts', 'Billing Team']
             END::public.app_role[]
           ) AS allowed(role_name)
     WHERE public.has_role(auth.uid(), allowed.role_name)
  );
$$;

-- ---------- 4. Row security and grants: no anonymous access ----------
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['ra_bills', 'bank_guarantees', 'fixed_assets',
                           'post_production_expenses', 'enquiry_topography_surveys', 'project_3d_layouts'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    -- Supabase grants new tables to anon by default, so take that back explicitly.
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);

    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = t) THEN
      IF t IN ('ra_bills', 'bank_guarantees', 'fixed_assets') THEN
        EXECUTE format('CREATE POLICY "Finance roles" ON public.%I TO authenticated '
                       'USING ((SELECT public.can_use_finance_table(%L))) '
                       'WITH CHECK ((SELECT public.can_use_finance_table(%L)))', t, t, t);
      ELSE
        EXECUTE format('CREATE POLICY "Signed-in users" ON public.%I TO authenticated '
                       'USING ((SELECT auth.uid()) IS NOT NULL) '
                       'WITH CHECK ((SELECT auth.uid()) IS NOT NULL)', t);
      END IF;
    END IF;
  END LOOP;
END $$;

-- Two old app endpoints read and change expenses with the service key and no login check.
-- They are closed in the new code. This also blocks them while the old code is still running.
REVOKE ALL ON public.post_production_expenses FROM service_role;

-- ---------- 5. Functions ----------

-- Replaces a project's expenses in one transaction: all rows are saved, or none.
CREATE OR REPLACE FUNCTION public.save_post_production_expenses(p_project_id text, p_rows jsonb)
RETURNS SETOF public.post_production_expenses
LANGUAGE plpgsql SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Please sign in to save expenses' USING ERRCODE = '42501';
  END IF;
  IF coalesce(btrim(p_project_id), '') = '' THEN
    RAISE EXCEPTION 'A project is required';
  END IF;
  IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' THEN
    RAISE EXCEPTION 'Expenses must be a list';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('post_production_expenses:' || p_project_id));
  DELETE FROM public.post_production_expenses WHERE project_id = p_project_id;

  RETURN QUERY
  INSERT INTO public.post_production_expenses AS e
    (project_id, category, label, amount, remarks, entered_by, entered_at)
  SELECT p_project_id,
         r.value ->> 'category',
         r.value ->> 'label',
         coalesce((r.value ->> 'amount')::numeric, 0),
         r.value ->> 'remarks',
         coalesce(r.value ->> 'entered_by', auth.uid()::text),
         -- keeps the order of the list when no time is given
         coalesce((r.value ->> 'entered_at')::timestamptz, now() + r.ordinality * interval '1 millisecond')
    FROM jsonb_array_elements(p_rows) WITH ORDINALITY AS r(value, ordinality)
   ORDER BY r.ordinality
  RETURNING e.*;
END;
$$;

-- Lets "delete project" refuse up front, also for users who cannot read RA bills.
-- SECURITY DEFINER, but it only answers yes or no.
CREATE OR REPLACE FUNCTION public.project_has_ra_bills(p_project_id uuid, p_project_codes text[] DEFAULT '{}')
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.ra_bills b
      JOIN public.project_master p ON p.id = b.project_id
     WHERE p.id = p_project_id OR p.project_code = ANY (p_project_codes)
  );
$$;

REVOKE ALL ON FUNCTION public.can_use_finance_table(text)                 FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.save_post_production_expenses(text, jsonb)  FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.project_has_ra_bills(uuid, text[])          FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_use_finance_table(text)                TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.save_post_production_expenses(text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.project_has_ra_bills(uuid, text[])         TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';  -- Supabase API picks up the new columns at once
COMMIT;
