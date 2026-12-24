-- =============================================================================
-- Tank Division: a casted piece is ready. No curing stage.
-- =============================================================================
-- Run after 20261215100000_tank_free_stock_assign.sql. Safe to run more than once.
--
-- 1. Production element Casted -> its tank piece goes straight to Ready
--    (shown as "Casted" in the app); no separate curing / "Mark Ready" step.
-- 2. Ready keeps the cast date (set when it becomes Ready if not set).
-- 3. Planned <-> Ready moves are allowed directly (mark casted / undo).
-- 4. A piece moved to Ready in the Tanks Division sets its element to Casted.
-- 5. Pieces now in the old Cast stage become Ready (Reserved when the order got
--    them from free stock).
-- The 'Cast' stage value stays allowed in the table so old rows / logs stay valid.
-- =============================================================================

-- 1. Element status -> piece stage
CREATE OR REPLACE FUNCTION public.tank_stage_for_element_status(p_status TEXT) RETURNS TEXT
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN s IN ('planned', 'scheduled', 'rebar ready') THEN 'Planned'
    WHEN s IN ('cast', 'casted', 'poured', 'curing', 'cured', 'demoulded',
               'yard', 'in yard', 'ready', 'ready for dispatch', 'qc passed', 'qc approved', 'stacked') THEN 'Ready'
    WHEN s IN ('dispatched', 'in-transit', 'in transit') THEN 'Dispatched'
    WHEN s IN ('delivered', 'erected') THEN 'Delivered'
  END FROM (SELECT lower(trim(COALESCE(p_status, ''))) AS s) x;
$$;

-- 3. Allowed moves: casted (Ready) directly from / back to Planned
CREATE OR REPLACE FUNCTION public.tank_stage_move_allowed(p_from TEXT, p_to TEXT) RETURNS BOOLEAN
LANGUAGE sql IMMUTABLE AS $$
  SELECT p_from = p_to OR (p_from, p_to) IN (
    ('Planned',    'Ready'),       -- casted
    ('Ready',      'Planned'),     -- casted by mistake
    ('Planned',    'Cast'),        -- old stage, kept for old data
    ('Cast',       'Planned'),
    ('Cast',       'Ready'),
    ('Ready',      'Cast'),
    ('Cast',       'Reserved'),
    ('Ready',      'Reserved'),
    ('Reserved',   'Ready'),
    ('Ready',      'Dispatched'),
    ('Reserved',   'Dispatched'),
    ('Dispatched', 'Ready'),       -- dispatch cancelled / returned
    ('Dispatched', 'Delivered'),
    ('Delivered',  'Dispatched')   -- delivery confirmed by mistake
  );
$$;

-- 2. Stage rules: Ready carries the cast date
CREATE OR REPLACE FUNCTION public.trg_tank_units_rules() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  NEW.size_label := trim(NEW.size_label);

  IF TG_OP = 'INSERT' THEN
    NEW.created_by := COALESCE(NEW.created_by, auth.uid());
    IF NEW.stage <> 'Planned' AND NEW.stage <> 'Ready' THEN
      RAISE EXCEPTION 'New units start as Planned (or Ready for opening stock), not %.', NEW.stage;
    END IF;
    IF NEW.stage = 'Ready' THEN NEW.ready_date := COALESCE(NEW.ready_date, CURRENT_DATE); END IF;
    RETURN NEW;
  END IF;

  IF NEW.item IS DISTINCT FROM OLD.item OR NEW.size_label IS DISTINCT FROM OLD.size_label
     OR NEW.capacity_litres IS DISTINCT FROM OLD.capacity_litres THEN
    RAISE EXCEPTION 'Unit %: piece and size cannot be changed.', OLD.serial_no;
  END IF;
  IF NEW.serial_no IS DISTINCT FROM OLD.serial_no AND COALESCE(current_setting('app.tank_rename', true), '') <> 'on' THEN
    RAISE EXCEPTION 'Unit %: the ID changes only when stock is given to an order or returned.', OLD.serial_no;
  END IF;

  IF NOT public.tank_stage_move_allowed(OLD.stage, NEW.stage) THEN
    RAISE EXCEPTION 'Unit %: cannot move from % to %.', OLD.serial_no, OLD.stage, NEW.stage;
  END IF;
  IF OLD.stage IN ('Dispatched', 'Delivered') AND NEW.order_no IS DISTINCT FROM OLD.order_no THEN
    RAISE EXCEPTION 'Unit % is % and cannot be moved to another order.', OLD.serial_no, OLD.stage;
  END IF;

  IF NEW.stage IS DISTINCT FROM OLD.stage THEN
    CASE NEW.stage
      WHEN 'Cast' THEN NEW.cast_date := COALESCE(NEW.cast_date, CURRENT_DATE); NEW.ready_date := NULL;
      WHEN 'Planned' THEN NEW.cast_date := NULL; NEW.ready_date := NULL;
      WHEN 'Ready' THEN
        NEW.cast_date := COALESCE(NEW.cast_date, CURRENT_DATE);
        NEW.ready_date := COALESCE(NEW.ready_date, NEW.cast_date, CURRENT_DATE);
        IF OLD.stage = 'Dispatched' THEN NEW.dispatched_at := NULL; NEW.dc_no := NULL; END IF;
      WHEN 'Reserved' THEN
        NEW.cast_date := COALESCE(NEW.cast_date, CURRENT_DATE);
        NEW.ready_date := COALESCE(NEW.ready_date, NEW.cast_date, CURRENT_DATE);
      WHEN 'Dispatched' THEN NEW.dispatched_at := COALESCE(NEW.dispatched_at, now()); NEW.delivered_at := NULL;
      WHEN 'Delivered' THEN NEW.delivered_at := COALESCE(NEW.delivered_at, now());
      ELSE NULL;
    END CASE;
  END IF;
  RETURN NEW;
END;
$$;

-- 1. Element casted: move its piece forward (Planned goes straight to Ready)
CREATE OR REPLACE FUNCTION public.trg_project_elements_tank_sync() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE
  v_target TEXT;
  u RECORD;
  v_next TEXT;
  v_guard INT;
BEGIN
  IF COALESCE(current_setting('app.tank_sync', true), '') = 'on' THEN RETURN NEW; END IF;
  v_target := public.tank_stage_for_element_status(NEW.status);
  IF v_target IS NULL THEN RETURN NEW; END IF;
  BEGIN
    PERFORM set_config('app.tank_sync', 'on', true);
    PERFORM set_config('app.tank_note', 'Production status: ' || NEW.status, true);
    FOR u IN SELECT id, stage, order_no FROM public.tank_units WHERE element_id = NEW.id LOOP
      v_guard := 0;
      WHILE public.tank_stage_rank(u.stage) < public.tank_stage_rank(v_target) AND v_guard < 5 LOOP
        v_next := CASE u.stage WHEN 'Planned' THEN 'Ready' WHEN 'Cast' THEN 'Ready'
                               WHEN 'Ready' THEN 'Dispatched' WHEN 'Reserved' THEN 'Dispatched'
                               WHEN 'Dispatched' THEN 'Delivered' END;
        EXIT WHEN v_next IS NULL OR (v_next = 'Dispatched' AND u.order_no IS NULL); -- stock is not dispatched
        UPDATE public.tank_units SET stage = v_next WHERE id = u.id;
        u.stage := v_next;
        v_guard := v_guard + 1;
      END LOOP;
    END LOOP;
    PERFORM set_config('app.tank_sync', '', true);
    PERFORM set_config('app.tank_note', '', true);
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('app.tank_sync', '', true);
    PERFORM set_config('app.tank_note', '', true);
    RAISE WARNING 'Tank piece not updated from production element %: %', NEW.id, SQLERRM;
  END;
  RETURN NEW;
END;
$$;

-- 4. Piece moved in the Tanks Division -> production element status
CREATE OR REPLACE FUNCTION public.trg_tank_units_element_sync() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE
  v_status TEXT;
BEGIN
  IF NEW.element_id IS NULL OR NEW.stage IS NOT DISTINCT FROM OLD.stage
     OR COALESCE(current_setting('app.tank_sync', true), '') = 'on' THEN
    RETURN NEW;
  END IF;
  v_status := CASE NEW.stage WHEN 'Planned' THEN 'Planned' WHEN 'Cast' THEN 'Casted' WHEN 'Ready' THEN 'Casted'
                             WHEN 'Reserved' THEN 'Casted' WHEN 'Dispatched' THEN 'Dispatched' ELSE NULL END;
  IF v_status IS NULL THEN RETURN NEW; END IF;
  BEGIN
    PERFORM set_config('app.tank_sync', 'on', true);
    UPDATE public.project_elements SET status = v_status WHERE id = NEW.element_id AND status IS DISTINCT FROM v_status;
    PERFORM set_config('app.tank_sync', '', true);
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('app.tank_sync', '', true);
    RAISE WARNING 'Production element % not updated: %', NEW.element_id, SQLERRM;
  END;
  RETURN NEW;
END;
$$;

-- 5. Pieces in the old Cast stage are casted = Ready
DO $$
BEGIN
  PERFORM set_config('app.tank_sync', 'on', true);
  PERFORM set_config('app.tank_note', 'Casted = Ready (no curing stage)', true);
  UPDATE public.tank_units
     SET stage = CASE WHEN order_no IS NOT NULL AND previous_serial LIKE 'STK-%' THEN 'Reserved' ELSE 'Ready' END
   WHERE stage = 'Cast';
  -- Pieces whose production element is already casted but were left Planned
  UPDATE public.tank_units u
     SET stage = 'Ready'
    FROM public.project_elements e
   WHERE u.element_id = e.id
     AND u.stage = 'Planned'
     AND public.tank_stage_for_element_status(e.status) IN ('Ready', 'Dispatched', 'Delivered');
  PERFORM set_config('app.tank_sync', '', true);
  PERFORM set_config('app.tank_note', '', true);
END $$;
