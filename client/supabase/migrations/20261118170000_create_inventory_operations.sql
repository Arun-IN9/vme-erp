-- ============================================================================
-- Migration: Full Inventory Operations Suite (9-Tab ERP Inventory)
-- Extends: public.inventory_transactions (location_name + expanded types)
-- Creates: public.inventory_location_stock
--          public.inventory_material_issues
--          public.inventory_stock_transfers
--          public.inventory_stock_adjustments
--          public.inventory_stock_returns
-- ============================================================================

-- 1. Extend existing inventory_transactions with location_name & full movement types
ALTER TABLE public.inventory_transactions
  ADD COLUMN IF NOT EXISTS location_name TEXT DEFAULT 'Main Yard';

ALTER TABLE public.inventory_transactions
  DROP CONSTRAINT IF EXISTS inventory_transactions_transaction_type_check;

ALTER TABLE public.inventory_transactions
  ADD CONSTRAINT inventory_transactions_transaction_type_check CHECK (
    transaction_type IN (
      'GRN_RECEIPT',
      'GRN_REVERSAL',
      'CASTING_ISSUE',
      'PRODUCTION_ISSUE',
      'TRANSFER_OUT',
      'TRANSFER_IN',
      'ADJUSTMENT_ADD',
      'ADJUSTMENT_DEDUCT',
      'RETURN_TO_VENDOR',
      'RETURN_FROM_PRODUCTION',
      'MANUAL_ADJUSTMENT',
      'OPENING_STOCK'
    )
  );

CREATE INDEX IF NOT EXISTS idx_inv_tx_location ON public.inventory_transactions(location_name);

-- 2. Live Per-Location Stock Balance Matrix
CREATE TABLE IF NOT EXISTS public.inventory_location_stock (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  material_id UUID NOT NULL REFERENCES public.inventory_raw_materials(id) ON DELETE CASCADE,
  location_name TEXT NOT NULL,
  current_stock NUMERIC(14, 4) NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_inventory_location_stock UNIQUE (material_id, location_name)
);

CREATE INDEX IF NOT EXISTS idx_inv_loc_stock_material ON public.inventory_location_stock(material_id);
CREATE INDEX IF NOT EXISTS idx_inv_loc_stock_location ON public.inventory_location_stock(location_name);

-- 3. Stock Outward (Manual Material Issue Slips to Production / Site)
CREATE TABLE IF NOT EXISTS public.inventory_material_issues (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  issue_no TEXT UNIQUE NOT NULL,
  issue_date DATE NOT NULL DEFAULT CURRENT_DATE,
  location_name TEXT NOT NULL,
  project_code TEXT,
  production_order_no TEXT,
  material_id UUID NOT NULL REFERENCES public.inventory_raw_materials(id) ON DELETE CASCADE,
  material_name TEXT NOT NULL,
  quantity NUMERIC(14, 4) NOT NULL CHECK (quantity > 0),
  uom TEXT NOT NULL,
  issued_to TEXT,
  purpose TEXT,
  remarks TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inv_issues_date ON public.inventory_material_issues(issue_date DESC);
CREATE INDEX IF NOT EXISTS idx_inv_issues_location ON public.inventory_material_issues(location_name);

-- 4. Stock Transfer (Warehouse / Yard / Plant Transfers)
CREATE TABLE IF NOT EXISTS public.inventory_stock_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transfer_no TEXT UNIQUE NOT NULL,
  transfer_date DATE NOT NULL DEFAULT CURRENT_DATE,
  from_location TEXT NOT NULL,
  to_location TEXT NOT NULL,
  material_id UUID NOT NULL REFERENCES public.inventory_raw_materials(id) ON DELETE CASCADE,
  material_name TEXT NOT NULL,
  quantity NUMERIC(14, 4) NOT NULL CHECK (quantity > 0),
  uom TEXT NOT NULL,
  vehicle_no TEXT,
  driver_name TEXT,
  requested_by TEXT,
  status TEXT NOT NULL DEFAULT 'Completed' CHECK (status IN ('Completed', 'In Transit', 'Cancelled')),
  remarks TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inv_transfers_date ON public.inventory_stock_transfers(transfer_date DESC);

-- 5. Stock Adjustment (Shortage, Excess, Damage, Wastage & Audit Corrections)
CREATE TABLE IF NOT EXISTS public.inventory_stock_adjustments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  adjustment_no TEXT UNIQUE NOT NULL,
  adjustment_date DATE NOT NULL DEFAULT CURRENT_DATE,
  location_name TEXT NOT NULL,
  material_id UUID NOT NULL REFERENCES public.inventory_raw_materials(id) ON DELETE CASCADE,
  material_name TEXT NOT NULL,
  adjustment_type TEXT NOT NULL CHECK (
    adjustment_type IN ('Shortage', 'Excess', 'Damage', 'Wastage', 'Audit Correction')
  ),
  previous_stock NUMERIC(14, 4) NOT NULL DEFAULT 0,
  quantity_delta NUMERIC(14, 4) NOT NULL,
  new_stock NUMERIC(14, 4) NOT NULL DEFAULT 0,
  uom TEXT NOT NULL,
  unit_rate NUMERIC(12, 2) NOT NULL DEFAULT 0,
  value_impact NUMERIC(14, 2) NOT NULL DEFAULT 0,
  reason TEXT NOT NULL,
  approved_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inv_adjustments_date ON public.inventory_stock_adjustments(adjustment_date DESC);

-- 6. Stock Returns (Return to Vendor & Return from Production)
CREATE TABLE IF NOT EXISTS public.inventory_stock_returns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  return_no TEXT UNIQUE NOT NULL,
  return_date DATE NOT NULL DEFAULT CURRENT_DATE,
  return_type TEXT NOT NULL CHECK (
    return_type IN ('Return to Vendor', 'Return from Production')
  ),
  location_name TEXT NOT NULL,
  material_id UUID NOT NULL REFERENCES public.inventory_raw_materials(id) ON DELETE CASCADE,
  material_name TEXT NOT NULL,
  quantity NUMERIC(14, 4) NOT NULL CHECK (quantity > 0),
  uom TEXT NOT NULL,
  vendor_name TEXT,
  linked_grn_no TEXT,
  linked_po_no TEXT,
  project_code TEXT,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Completed' CHECK (status IN ('Completed', 'Pending Credit Note')),
  remarks TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inv_returns_date ON public.inventory_stock_returns(return_date DESC);

-- 7. Enable RLS with open access for ERP clients
ALTER TABLE public.inventory_location_stock ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_material_issues ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_stock_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_stock_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_stock_returns ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow all access to inventory_location_stock" ON public.inventory_location_stock;
CREATE POLICY "Allow all access to inventory_location_stock"
  ON public.inventory_location_stock FOR ALL TO public USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all access to inventory_material_issues" ON public.inventory_material_issues;
CREATE POLICY "Allow all access to inventory_material_issues"
  ON public.inventory_material_issues FOR ALL TO public USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all access to inventory_stock_transfers" ON public.inventory_stock_transfers;
CREATE POLICY "Allow all access to inventory_stock_transfers"
  ON public.inventory_stock_transfers FOR ALL TO public USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all access to inventory_stock_adjustments" ON public.inventory_stock_adjustments;
CREATE POLICY "Allow all access to inventory_stock_adjustments"
  ON public.inventory_stock_adjustments FOR ALL TO public USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all access to inventory_stock_returns" ON public.inventory_stock_returns;
CREATE POLICY "Allow all access to inventory_stock_returns"
  ON public.inventory_stock_returns FOR ALL TO public USING (true) WITH CHECK (true);

-- 8. Backfill existing positive balances into inventory_location_stock under 'Main Yard' (Idempotent)
INSERT INTO public.inventory_location_stock (material_id, location_name, current_stock)
SELECT id, 'Main Yard', current_stock
FROM public.inventory_raw_materials
WHERE current_stock > 0
ON CONFLICT (material_id, location_name) DO NOTHING;
