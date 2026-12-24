-- =============================================================================
-- 05 ROLLBACK  Removes what 05-section-c-columns-and-tables.sql added.
-- Normally NOT needed: the old code ignores the new columns and tables, so going
-- back to the previous code release is enough. Use this only to undo the SQL too.
-- It STOPS without changing anything if any new column or table already has data.
-- Release the previous code first, and take a backup.
-- =============================================================================
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TEMP TABLE _added (tbl text, col text) ON COMMIT DROP;
INSERT INTO _added VALUES
  ('blue_collar_employees','epf_deduction'), ('blue_collar_employees','esi_deduction'),
  ('blue_collar_employees','final_salary'),  ('blue_collar_employees','effective_from'),
  ('sales_enquiries','mobile'), ('sales_enquiries','address_line1'), ('sales_enquiries','address_line2'),
  ('sales_enquiries','city'),   ('sales_enquiries','state'),         ('sales_enquiries','gst_no'),
  ('rate_history','old_rate'),  ('rate_history','reason'),
  ('purchase_order_lines','received_quantity'), ('purchase_orders','total_amount'),
  ('sales_invoices','cost_centre_id'), ('sales_invoices','project_id'),  ('sales_invoices','place_of_supply'),
  ('sales_invoices','cgst_rate'),      ('sales_invoices','cgst_amount'), ('sales_invoices','sgst_rate'),
  ('sales_invoices','sgst_amount'),    ('sales_invoices','igst_rate'),   ('sales_invoices','igst_amount'),
  ('sales_invoices','freight_charges'), ('sales_invoices','freight_gst_rate'), ('sales_invoices','freight_gst_amount'),
  ('sales_invoices','eway_bill_no'),   ('sales_invoices','irn_no'),      ('sales_invoices','reverse_charge'),
  ('delivery_challans','cost_centre_id'), ('purchase_invoices','attachments');

DO $$
DECLARE
  r record;
  found_data boolean;
  t text;
BEGIN
  -- Hold off writers, so nothing is entered between the check and the removal.
  LOCK TABLE public.blue_collar_employees, public.sales_enquiries, public.rate_history,
             public.purchase_order_lines, public.purchase_orders, public.sales_invoices,
             public.delivery_challans, public.purchase_invoices,
             public.ra_bills, public.bank_guarantees, public.fixed_assets,
             public.post_production_expenses, public.enquiry_topography_surveys,
             public.project_3d_layouts IN ACCESS EXCLUSIVE MODE;
  FOR r IN SELECT * FROM _added LOOP
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM public.%I WHERE %I IS NOT NULL)', r.tbl, r.col) INTO found_data;
    IF found_data THEN
      RAISE EXCEPTION 'Rollback stopped: %.% has data. Nothing was changed.', r.tbl, r.col;
    END IF;
  END LOOP;
  FOREACH t IN ARRAY ARRAY['ra_bills','bank_guarantees','fixed_assets','post_production_expenses',
                           'enquiry_topography_surveys','project_3d_layouts'] LOOP
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM public.%I)', t) INTO found_data;
    IF found_data THEN
      RAISE EXCEPTION 'Rollback stopped: table % has rows. Nothing was changed.', t;
    END IF;
  END LOOP;

  DROP FUNCTION public.save_post_production_expenses(text, jsonb);
  DROP FUNCTION public.project_has_ra_bills(uuid, text[]);
  FOREACH t IN ARRAY ARRAY['ra_bills','bank_guarantees','fixed_assets','post_production_expenses',
                           'enquiry_topography_surveys','project_3d_layouts'] LOOP
    EXECUTE format('DROP TABLE public.%I', t);
  END LOOP;
  DROP FUNCTION public.can_use_finance_table(text);
  FOR r IN SELECT * FROM _added LOOP
    EXECUTE format('ALTER TABLE public.%I DROP COLUMN %I', r.tbl, r.col);
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
