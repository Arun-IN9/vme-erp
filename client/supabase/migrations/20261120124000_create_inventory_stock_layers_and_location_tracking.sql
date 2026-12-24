-- ============================================================================
-- FIFO STOCK LAYERS & MULTI-LOCATION PRECAST ELEMENT TRACKING
-- ============================================================================

-- 1. Create inventory_stock_layers for FIFO depletion (GRN Receipts & Stock Transfers)
CREATE TABLE IF NOT EXISTS public.inventory_stock_layers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  material_id UUID NOT NULL REFERENCES public.inventory_raw_materials(id) ON DELETE CASCADE,
  material_name TEXT NOT NULL,
  location_name TEXT NOT NULL,
  layer_type TEXT NOT NULL CHECK (layer_type IN ('GRN_RECEIPT', 'STOCK_TRANSFER_IN', 'OPENING_STOCK')),
  receipt_date DATE NOT NULL DEFAULT CURRENT_DATE,
  received_qty NUMERIC(14, 4) NOT NULL CHECK (received_qty > 0),
  remaining_qty NUMERIC(14, 4) NOT NULL CHECK (remaining_qty >= 0),
  uom TEXT NOT NULL,
  unit_rate NUMERIC(12, 2) NOT NULL DEFAULT 0,
  reference_no TEXT NOT NULL,         -- GRN No (e.g. VME/GRN/2627/0010) or Transfer No (TRF/26-27/0001)
  reference_id TEXT,                 -- UUID or ID of the GRN or Transfer
  source_location TEXT,              -- For transfers: where the goods came from
  original_grn_no TEXT,              -- Traceability back to the vendor GRN / Heat No
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Fast Index for FIFO layer consumption (Oldest remaining stock first)
CREATE INDEX IF NOT EXISTS idx_stock_layers_fifo 
  ON public.inventory_stock_layers (location_name, material_id, receipt_date ASC, created_at ASC)
  WHERE remaining_qty > 0;

-- 2. Enable RLS and create policy for inventory_stock_layers
ALTER TABLE public.inventory_stock_layers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow all for inventory_stock_layers" ON public.inventory_stock_layers;
CREATE POLICY "Allow all for inventory_stock_layers"
  ON public.inventory_stock_layers FOR ALL TO public USING (true) WITH CHECK (true);
