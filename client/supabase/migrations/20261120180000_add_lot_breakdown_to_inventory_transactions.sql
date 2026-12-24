-- Migration: Add batch_lot_no, unit_rate, total_value, and lot_breakdown to inventory_transactions
-- Purpose: FIFO multi-lot tracking for casting deductions in Stock Outward

ALTER TABLE public.inventory_transactions
  ADD COLUMN IF NOT EXISTS batch_lot_no TEXT,
  ADD COLUMN IF NOT EXISTS unit_rate NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS total_value NUMERIC(14, 2),
  ADD COLUMN IF NOT EXISTS lot_breakdown JSONB;

COMMENT ON COLUMN public.inventory_transactions.batch_lot_no IS 'Comma-separated list of vendor batch / lot numbers consumed via FIFO';
COMMENT ON COLUMN public.inventory_transactions.unit_rate IS 'Sum of rates across consumed lots (or single lot rate)';
COMMENT ON COLUMN public.inventory_transactions.total_value IS 'Total financial value of consumed material in INR';
COMMENT ON COLUMN public.inventory_transactions.lot_breakdown IS 'Array of individual consumed lots: [{ lotNo, qty, rate, value }]';
