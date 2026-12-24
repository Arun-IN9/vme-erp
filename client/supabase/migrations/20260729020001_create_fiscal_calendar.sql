-- Phase 2: Fiscal Calendar & Period Controls

CREATE TABLE IF NOT EXISTS public.fiscal_years (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    year_name TEXT UNIQUE NOT NULL, -- e.g., 'FY 2026-27'
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Closed')),
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
    CHECK (start_date < end_date)
);

CREATE TABLE IF NOT EXISTS public.fiscal_periods (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    year_id UUID NOT NULL REFERENCES public.fiscal_years(id) ON DELETE CASCADE,
    period_name TEXT NOT NULL, -- e.g., 'April 2026'
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Soft-Close', 'Closed')),
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
    CHECK (start_date <= end_date)
);

-- Ensure periods don't overlap within a year (requires btree_gist extension for strict constraint, but we'll enforce via triggers or application logic for simplicity)
-- Instead, we ensure period names are unique per year
ALTER TABLE public.fiscal_periods ADD CONSTRAINT unique_period_per_year UNIQUE (year_id, period_name);

-- RLS
ALTER TABLE public.fiscal_years ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiscal_periods ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can manage fiscal years" ON public.fiscal_years FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated users can manage fiscal periods" ON public.fiscal_periods FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Seed initial Fiscal Year (April 2026 to March 2027) since user confirmed April start
INSERT INTO public.fiscal_years (year_name, start_date, end_date, status) 
VALUES ('FY 2026-27', '2026-04-01', '2027-03-31', 'Open');

-- Seed periods for FY 2026-27
WITH fy AS (SELECT id FROM public.fiscal_years WHERE year_name = 'FY 2026-27')
INSERT INTO public.fiscal_periods (year_id, period_name, start_date, end_date, status) VALUES
  ((SELECT id FROM fy), 'April 2026', '2026-04-01', '2026-04-30', 'Open'),
  ((SELECT id FROM fy), 'May 2026', '2026-05-01', '2026-05-31', 'Open'),
  ((SELECT id FROM fy), 'June 2026', '2026-06-01', '2026-06-30', 'Open'),
  ((SELECT id FROM fy), 'July 2026', '2026-07-01', '2026-07-31', 'Open'),
  ((SELECT id FROM fy), 'August 2026', '2026-08-01', '2026-08-31', 'Open'),
  ((SELECT id FROM fy), 'September 2026', '2026-09-01', '2026-09-30', 'Open'),
  ((SELECT id FROM fy), 'October 2026', '2026-10-01', '2026-10-31', 'Open'),
  ((SELECT id FROM fy), 'November 2026', '2026-11-01', '2026-11-30', 'Open'),
  ((SELECT id FROM fy), 'December 2026', '2026-12-01', '2026-12-31', 'Open'),
  ((SELECT id FROM fy), 'January 2027', '2027-01-01', '2027-01-31', 'Open'),
  ((SELECT id FROM fy), 'February 2027', '2027-02-01', '2027-02-28', 'Open'),
  ((SELECT id FROM fy), 'March 2027', '2027-03-01', '2027-03-31', 'Open');
