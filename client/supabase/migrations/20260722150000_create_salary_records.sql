-- ============================================================
-- Migration: Create salary_records table for Monthly Payroll
-- Purpose   : Admin-side monthly PENDING/PAID tracking per employee
--             Salary revision safe: full snapshot stored on recording
-- NOTE      : No FK to hr_employees/hr_salary_structures — this file
--             can run standalone on any Supabase project.
--             The RPC gracefully handles missing tables.
-- ============================================================

-- 1. salary_records — core monthly payroll record per employee
CREATE TABLE IF NOT EXISTS public.salary_records (
  id                  UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id         UUID          NOT NULL,    -- refs hr_employees.id (no FK for portability)
  month               INT           NOT NULL CHECK (month BETWEEN 1 AND 12),
  year                INT           NOT NULL CHECK (year >= 2024),

  -- Salary snapshot (captured from hr_salary_structures at time of recording)
  gross_salary        NUMERIC(14,2) NOT NULL DEFAULT 0,
  basic               NUMERIC(12,2) NOT NULL DEFAULT 0,
  hra                 NUMERIC(12,2) NOT NULL DEFAULT 0,
  pf_amount           NUMERIC(12,2) NOT NULL DEFAULT 0,
  tax_amount          NUMERIC(12,2) NOT NULL DEFAULT 0,
  leave_deduction     NUMERIC(12,2) NOT NULL DEFAULT 0,
  other_deductions    NUMERIC(12,2) NOT NULL DEFAULT 0,
  net_salary          NUMERIC(14,2) NOT NULL DEFAULT 0,

  -- Full earnings / deductions blobs for payslip display
  earnings_snapshot   JSONB         NOT NULL DEFAULT '{}'::jsonb,
  deductions_snapshot JSONB         NOT NULL DEFAULT '{}'::jsonb,

  -- Status & metadata
  status              TEXT          NOT NULL DEFAULT 'PENDING'
                        CHECK (status IN ('PENDING', 'PAID')),
  employee_type       TEXT          NOT NULL DEFAULT 'staff',
  notes               TEXT,
  paid_by             UUID,         -- refs auth.users.id (no FK for portability)
  paid_at             TIMESTAMPTZ,
  created_at          TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ   NOT NULL DEFAULT NOW(),

  UNIQUE (employee_id, month, year)
);

-- Indexes for common query patterns
CREATE INDEX IF NOT EXISTS sr_emp_idx    ON public.salary_records (employee_id);
CREATE INDEX IF NOT EXISTS sr_period_idx ON public.salary_records (month, year);
CREATE INDEX IF NOT EXISTS sr_status_idx ON public.salary_records (status);
CREATE INDEX IF NOT EXISTS sr_type_idx   ON public.salary_records (employee_type);

-- Auto-updated_at trigger
CREATE OR REPLACE FUNCTION public.set_salary_records_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_salary_records_updated ON public.salary_records;
CREATE TRIGGER trg_salary_records_updated
  BEFORE UPDATE ON public.salary_records
  FOR EACH ROW EXECUTE FUNCTION public.set_salary_records_updated_at();

-- RLS
ALTER TABLE public.salary_records ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "salary_records_read"  ON public.salary_records;
CREATE POLICY "salary_records_read" ON public.salary_records
  FOR SELECT USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "salary_records_write" ON public.salary_records;
CREATE POLICY "salary_records_write" ON public.salary_records
  FOR ALL USING (auth.uid() IS NOT NULL)
  WITH CHECK (auth.uid() IS NOT NULL);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.salary_records TO authenticated;
GRANT ALL ON public.salary_records TO service_role;

-- ============================================================
-- 2. RPC: initialize_monthly_payroll
--    Creates PENDING salary_records for all active employees
--    for a given month/year. Gracefully returns 0 if
--    hr_employees or hr_salary_structures do not exist.
-- ============================================================
CREATE OR REPLACE FUNCTION public.initialize_monthly_payroll(
  p_month INT,
  p_year  INT
)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_emp     RECORD;
  v_struct  RECORD;
  v_count   INT     := 0;
  v_gross   NUMERIC := 0;
  v_basic   NUMERIC := 0;
  v_hra     NUMERIC := 0;
  v_pf      NUMERIC := 0;
  v_net     NUMERIC := 0;
  v_has_emp_table   BOOLEAN;
  v_has_sal_table   BOOLEAN;
BEGIN
  -- Graceful check: does hr_employees exist?
  SELECT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'hr_employees'
  ) INTO v_has_emp_table;

  IF NOT v_has_emp_table THEN
    RETURN 0;
  END IF;

  -- Graceful check: does hr_salary_structures exist?
  SELECT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'hr_salary_structures'
  ) INTO v_has_sal_table;

  FOR v_emp IN
    EXECUTE 'SELECT id, category FROM public.hr_employees WHERE status = ''active'''
  LOOP
    -- Skip if record already exists for this month/year
    IF EXISTS (
      SELECT 1 FROM public.salary_records
      WHERE employee_id = v_emp.id
        AND month       = p_month
        AND year        = p_year
    ) THEN
      CONTINUE;
    END IF;

    -- Fetch active salary structure (if table exists)
    v_basic  := 0;
    v_hra    := 0;
    v_gross  := 0;
    v_pf     := 0;
    v_struct := NULL;

    IF v_has_sal_table THEN
      EXECUTE format(
        'SELECT basic, hra, allowances, deductions FROM public.hr_salary_structures
          WHERE employee_id = %L AND is_active = true
          ORDER BY effective_from DESC LIMIT 1',
        v_emp.id
      ) INTO v_struct;
    END IF;

    IF v_struct IS NOT NULL THEN
      v_basic := COALESCE((v_struct).basic, 0);
      v_hra   := COALESCE((v_struct).hra,   0);
      -- Sum numeric values in allowances JSONB
      BEGIN
        SELECT v_basic + v_hra + COALESCE(SUM(val::NUMERIC), 0)
        INTO   v_gross
        FROM   jsonb_each_text(
                 COALESCE((v_struct).allowances, '{}'::jsonb)
               ) AS kv(key, val);
      EXCEPTION WHEN OTHERS THEN
        v_gross := v_basic + v_hra;
      END;
    END IF;

    -- PF = 12% of basic for VME staff only
    IF v_emp.category::text = 'staff' THEN
      v_pf := ROUND(v_basic * 0.12, 2);
    ELSE
      v_pf := 0;
    END IF;

    v_net := GREATEST(0, v_gross - v_pf);

    INSERT INTO public.salary_records (
      employee_id, month, year,
      gross_salary, basic, hra,
      pf_amount, tax_amount, leave_deduction, other_deductions,
      net_salary, status, employee_type,
      earnings_snapshot, deductions_snapshot
    ) VALUES (
      v_emp.id, p_month, p_year,
      v_gross, v_basic, v_hra,
      v_pf, 0, 0, 0,
      v_net, 'PENDING',
      CASE WHEN v_emp.category::text = 'rathinam' THEN 'rathinam' ELSE 'staff' END,
      CASE WHEN v_struct IS NOT NULL THEN
        jsonb_build_object('Basic', v_basic, 'HRA', v_hra)
      ELSE '{}'::jsonb END,
      jsonb_build_object('PF', v_pf)
    );

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

GRANT EXECUTE ON FUNCTION public.initialize_monthly_payroll(INT, INT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.initialize_monthly_payroll(INT, INT) TO service_role;
