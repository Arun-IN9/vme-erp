-- Migration: Add batch_lot_no column to inventory_stock_transfers
-- Purpose: Automatic FIFO lot number inheritance when transferring stock between locations/sites.

ALTER TABLE public.inventory_stock_transfers
  ADD COLUMN IF NOT EXISTS batch_lot_no TEXT;

COMMENT ON COLUMN public.inventory_stock_transfers.batch_lot_no IS 'Vendor Batch / Lot number or original GRN reference inherited via FIFO from source location layers';
