-- =============================================================================
-- Tank Division: Free Stock project and assigning stock pieces to sales orders
-- =============================================================================
-- Run after 20261214100000_tank_unique_ids.sql. Safe to run more than once.
--
-- 1. When a piece is renamed (stock given to an order, or returned), its history
--    follows the new ID: the production element's mark, the labour / activity
--    log (daily_progress_reports) and the cost actuals (element_actuals_log).
-- 2. assign_stock_units(order, customer, unit_ids): give chosen free stock pieces
--    (Planned, Cast or Ready - e.g. cast in the Free Stock project) to a sales
--    order. Each takes the ID of one of the order's pieces still to make.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.tank_rename_unit(
  p_id UUID, p_serial TEXT, p_order TEXT, p_customer TEXT, p_tank_no INTEGER, p_piece_no INTEGER,
  p_stage TEXT, p_note TEXT
) RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE
  v_el UUID;
  v_old_mark TEXT;
  v_pc TEXT;
BEGIN
  PERFORM set_config('app.tank_rename', 'on', true);
  PERFORM set_config('app.tank_note', COALESCE(p_note, ''), true);
  UPDATE public.tank_units
     SET previous_serial = serial_no, serial_no = p_serial,
         order_no = NULLIF(trim(p_order), ''), customer_name = NULLIF(trim(p_customer), ''),
         tank_no = p_tank_no, piece_no = p_piece_no, stage = COALESCE(p_stage, stage)
   WHERE id = p_id
   RETURNING element_id INTO v_el;
  PERFORM set_config('app.tank_rename', '', true);
  PERFORM set_config('app.tank_note', '', true);
  IF v_el IS NULL THEN RETURN; END IF;

  -- Production element: new mark, and the order it now belongs to (it stays in its project)
  BEGIN
    SELECT mark, project_code INTO v_old_mark, v_pc FROM public.project_elements WHERE id = v_el;
    PERFORM set_config('app.tank_sync', 'on', true);
    UPDATE public.project_elements SET mark = p_serial, wo = COALESCE(NULLIF(trim(p_order), ''), 'STOCK') WHERE id = v_el;
    PERFORM set_config('app.tank_sync', '', true);
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('app.tank_sync', '', true);
    RAISE WARNING 'Production element % not renamed: %', v_el, SQLERRM;
    RETURN;
  END;
  IF v_old_mark IS NULL OR v_old_mark = p_serial THEN RETURN; END IF;

  -- Labour / activity log and cost actuals are kept against the element's mark
  BEGIN
    UPDATE public.daily_progress_reports SET element_id = p_serial WHERE element_id = v_old_mark AND project_code = v_pc;
  EXCEPTION WHEN undefined_table THEN NULL;
  END;
  BEGIN
    UPDATE public.element_actuals_log SET element_id = p_serial
     WHERE element_id = v_old_mark
       AND (project_id IS NULL OR project_id = (SELECT id FROM public.project_master WHERE project_code = v_pc LIMIT 1));
  EXCEPTION WHEN undefined_table OR undefined_column THEN NULL;
  END;
END;
$$;

-- Give chosen free stock pieces to a sales order.
CREATE OR REPLACE FUNCTION public.assign_stock_units(p_order_no TEXT, p_customer TEXT, p_unit_ids UUID[])
RETURNS JSONB LANGUAGE plpgsql AS $$
DECLARE
  v_order TEXT := upper(NULLIF(trim(p_order_no), ''));
  u RECORD;
  tg RECORD;
  v_out JSONB := '[]'::JSONB;
BEGIN
  IF v_order IS NULL OR v_order = 'STOCK' THEN RAISE EXCEPTION 'A sales order number is required'; END IF;
  IF COALESCE(array_length(p_unit_ids, 1), 0) = 0 THEN RETURN v_out; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('tank_order_' || v_order));

  FOR u IN SELECT * FROM public.tank_units WHERE id = ANY (p_unit_ids) ORDER BY item, serial_no FOR UPDATE LOOP
    IF u.order_no IS NOT NULL THEN
      RAISE EXCEPTION '% already belongs to order %.', u.serial_no, u.order_no;
    END IF;
    IF u.stage NOT IN ('Planned', 'Cast', 'Ready') THEN
      RAISE EXCEPTION '% is % and cannot be assigned.', u.serial_no, u.stage;
    END IF;

    SELECT * INTO tg FROM public.tank_units t
     WHERE t.order_no = v_order AND t.size_label = u.size_label AND t.item = u.item
       AND t.stage = 'Planned' AND t.element_id IS NULL
     ORDER BY t.tank_no NULLS LAST, t.piece_no
     LIMIT 1 FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Order % has no % of % still to make for % (check the order has % tanks and they are not already in production).',
        v_order, u.item, u.size_label, u.serial_no, u.size_label;
    END IF;

    DELETE FROM public.tank_units WHERE id = tg.id;
    PERFORM public.tank_rename_unit(u.id, tg.serial_no, v_order, COALESCE(NULLIF(trim(p_customer), ''), tg.customer_name),
                                    tg.tank_no, tg.piece_no, CASE WHEN u.stage = 'Ready' THEN 'Reserved' ELSE u.stage END,
                                    'Assigned from stock (' || u.serial_no || ') to order ' || v_order);
    v_out := v_out || jsonb_build_object('from', u.serial_no, 'to', tg.serial_no);
  END LOOP;
  RETURN v_out;
END;
$$;

GRANT EXECUTE ON FUNCTION public.assign_stock_units(TEXT, TEXT, UUID[]) TO authenticated;
