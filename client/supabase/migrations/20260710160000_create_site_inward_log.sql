-- ============================================================
-- Inward Log: Tracks raw materials arriving at a site
-- from another site or factory.
-- ============================================================
CREATE TABLE IF NOT EXISTS public.site_daily_inward_log (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id           UUID        NOT NULL REFERENCES public.site_master(id) ON DELETE CASCADE,
  date              DATE        NOT NULL,

  -- Source (from_site_id can point to a factory or another site)
  from_site_id      UUID        REFERENCES public.site_master(id) ON DELETE SET NULL,

  -- Item received
  item_id           UUID        REFERENCES public.site_daily_items(id) ON DELETE SET NULL,
  qty               NUMERIC     NOT NULL DEFAULT 0,
  rate              NUMERIC     NOT NULL DEFAULT 0,
  amount            NUMERIC     GENERATED ALWAYS AS (qty * rate) STORED,

  -- Acknowledgement
  received_by       TEXT,

  -- Transport (optional)
  vehicle_no        TEXT,
  driver_name       TEXT,

  -- Documentation
  dc_no             TEXT,        -- Delivery Challan Number
  remarks           TEXT,

  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Index for fast lookups by site and date
CREATE INDEX IF NOT EXISTS idx_site_daily_inward_site_date
  ON public.site_daily_inward_log (site_id, date);

-- Updated_at trigger
CREATE OR REPLACE FUNCTION public.set_site_daily_inward_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_site_daily_inward_updated_at ON public.site_daily_inward_log;
CREATE TRIGGER trg_site_daily_inward_updated_at
BEFORE UPDATE ON public.site_daily_inward_log
FOR EACH ROW EXECUTE FUNCTION public.set_site_daily_inward_updated_at();
