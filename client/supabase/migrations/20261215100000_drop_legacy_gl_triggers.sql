-- =============================================================================
-- Remove the July 2026 "auto GL" triggers from the old purchase / stock module
-- =============================================================================
-- Run together with (or before) 20261214120000_journal_engine_hardening.sql.
-- Safe to run more than once.
--
-- Why
--   These triggers were written for the first chart of accounts (fixed codes
--   AST-020 Raw Material, LIA-001 Accounts Payable, LIA-004 GR/IR ...). Those
--   ledgers were deleted on 23-09-2026, and new ledgers now get codes
--   automatically (AST-001, AST-002 ...). So when a GRN is accepted or a vendor
--   bill is approved, the triggers could post to whichever new ledger happens
--   to have code AST-020 / LIA-001 (e.g. a bank or a vendor), dated today, in
--   the first open period found.
--   After the journal hardening they would instead fail with
--   "permission denied for table journal_entries" and block saving the GRN /
--   bill.
--
--   The app already sets the GRN QC result ("Pass" by default) and handles
--   PO status itself, so nothing on the pages depends on these triggers.
--   Purchase postings will be rebuilt on the new posting engine (same way as
--   bank vouchers) in a later step.
--
-- The trigger functions are left in place (unused) so nothing that references
-- them breaks; they can be dropped later.
-- =============================================================================

DO $$
BEGIN
  IF to_regclass('public.goods_receipt_notes') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trigger_accept_grn_and_post_inventory ON public.goods_receipt_notes;
  END IF;
  IF to_regclass('public.purchase_invoices') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trigger_approve_purchase_invoice ON public.purchase_invoices;
  END IF;
  IF to_regclass('public.stock_ledger') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trigger_process_realtime_stock_valuation ON public.stock_ledger;
  END IF;
END $$;

-- What these triggers posted before (if anything) stays in the journal as it
-- was. To see it:
--   SELECT entry_date, entry_type, source_document_type, source_document_id, narration
--     FROM public.journal_entries
--    WHERE source_document_type IN ('GRN', 'PurchaseInvoice')
--       OR entry_type IN ('Purchase', 'Production', 'Sales');
