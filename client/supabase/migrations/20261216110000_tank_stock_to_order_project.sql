-- =============================================================================
-- Tank Division: free stock given to an order moves into the order's project
-- =============================================================================
-- Run after 20261216100000_tank_casted_is_ready.sql. Safe to run more than once.
--
-- Before: a free stock piece given to a sales order kept its production element
-- in the FREE-STOCK project, so the order's project (e.g. PR-TANKS) did not list it.
-- Now: the element moves to the order's project (with its labour log and cost
-- actuals) and shows there as Casted. Returned to stock, it moves back to FREE-STOCK.
-- The last block moves pieces that were already given to orders.
-- =============================================================================

-- Project an order's elements belong in: the order's project, else the project
-- holding most of its elements, else PR-TANKS. Never FREE-STOCK.
CREATE OR REPLACE FUNCTION public.tank_order_project(p_order TEXT)
RETURNS TEXT LANGUAGE plpgsql STABLE AS $$
DECLARE
  v_order TEXT := upper(NULLIF(trim(p_order), ''));
  v_pc TEXT;
BEGIN
  IF v_order IS NULL OR v_order = 'STOCK' THEN RETURN NULL; END IF;
  BEGIN
    SELECT pm.project_code INTO v_pc
      FROM public.work_orders wo JOIN public.project_master pm ON pm.id = wo.project_id
     WHERE upper(trim(wo.wo_number)) = v_order AND upper(pm.project_code) <> 'FREE-STOCK'
     LIMIT 1;
  EXCEPTION WHEN undefined_table OR undefined_column OR invalid_text_representation THEN v_pc := NULL;
  END;
  IF v_pc IS NOT NULL THEN RETURN v_pc; END IF;

  SELECT pe.project_code INTO v_pc
    FROM public.project_elements pe
   WHERE upper(trim(pe.wo)) = v_order AND pe.project_code IS NOT NULL AND upper(pe.project_code) <> 'FREE-STOCK'
   GROUP BY pe.project_code ORDER BY count(*) DESC LIMIT 1;
  IF v_pc IS NOT NULL THEN RETURN v_pc; END IF;

  SELECT project_code INTO v_pc FROM public.project_master WHERE upper(project_code) = 'PR-TANKS' LIMIT 1;
  RETURN v_pc;
END;
$$;

-- Move one production element (and its history) to another project.
CREATE OR REPLACE FUNCTION public.tank_move_element_project(p_el UUID, p_to TEXT)
RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE
  v_mark TEXT;
  v_from TEXT;
BEGIN
  IF p_el IS NULL OR NULLIF(trim(p_to), '') IS NULL THEN RETURN; END IF;
  SELECT mark, project_code INTO v_mark, v_from FROM public.project_elements WHERE id = p_el;
  IF NOT FOUND OR v_from IS NOT DISTINCT FROM p_to THEN RETURN; END IF;

  PERFORM set_config('app.tank_sync', 'on', true);
  UPDATE public.project_elements SET project_code = p_to WHERE id = p_el;
  PERFORM set_config('app.tank_sync', '', true);

  BEGIN
    UPDATE public.daily_progress_reports SET project_code = p_to WHERE element_id = v_mark AND project_code = v_from;
  EXCEPTION WHEN undefined_table OR undefined_column THEN NULL;
  END;
  BEGIN
    UPDATE public.element_actuals_log
       SET project_id = (SELECT id FROM public.project_master WHERE project_code = p_to LIMIT 1)
     WHERE element_id = v_mark
       AND project_id = (SELECT id FROM public.project_master WHERE project_code = v_from LIMIT 1)
       AND EXISTS (SELECT 1 FROM public.project_master WHERE project_code = p_to);
  EXCEPTION WHEN undefined_table OR undefined_column OR datatype_mismatch THEN NULL;
  END;
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('app.tank_sync', '', true);
  RAISE WARNING 'Production element % not moved to %: %', p_el, p_to, SQLERRM;
END;
$$;

-- Same as before, plus: the element follows the piece into the order's project
-- (or back to FREE-STOCK when returned to stock).
CREATE OR REPLACE FUNCTION public.tank_rename_unit(
  p_id UUID, p_serial TEXT, p_order TEXT, p_customer TEXT, p_tank_no INTEGER, p_piece_no INTEGER,
  p_stage TEXT, p_note TEXT
) RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE
  v_el UUID;
  v_old_mark TEXT;
  v_pc TEXT;
  v_to TEXT;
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

  -- Production element: new mark and the order it now belongs to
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

  IF v_old_mark IS NOT NULL AND v_old_mark <> p_serial THEN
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
  END IF;

  -- The element goes where the piece now belongs
  IF NULLIF(trim(p_order), '') IS NOT NULL THEN
    v_to := public.tank_order_project(p_order);
  ELSIF upper(COALESCE(v_pc, '')) <> 'FREE-STOCK' THEN
    SELECT project_code INTO v_to FROM public.project_master WHERE upper(project_code) = 'FREE-STOCK' LIMIT 1;
  END IF;
  IF v_to IS NOT NULL THEN
    PERFORM public.tank_move_element_project(v_el, v_to);
  END IF;
END;
$$;

-- Pieces already given to orders whose element is still in FREE-STOCK
DO $$
DECLARE
  r RECORD;
  v_to TEXT;
BEGIN
  FOR r IN
    SELECT u.element_id, u.order_no
      FROM public.tank_units u JOIN public.project_elements pe ON pe.id = u.element_id
     WHERE u.order_no IS NOT NULL AND upper(pe.project_code) = 'FREE-STOCK'
  LOOP
    v_to := public.tank_order_project(r.order_no);
    IF v_to IS NOT NULL THEN
      PERFORM public.tank_move_element_project(r.element_id, v_to);
    END IF;
  END LOOP;
END;
$$;
