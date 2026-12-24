-- =============================================================================
-- Tank Division: one unique ID per tank piece, shared with production
-- =============================================================================
-- Run after 20261213100000_tank_reserve_stock_for_order.sql. Safe to run more than once.
--
-- STARTS FRESH: all tank pieces and their history are deleted.
--
-- Piece IDs (serial_no)
--   Order pieces   <SO>-<size>-T<nn>-<piece>     99-25KL-T01-LW1   (tank 01 of SO 99)
--                  PT tank:   LW1 LW2 SW1 SW2 BS CS MH1 (MH2, MH3 on 2-3 manhole tanks)
--                  Monolithic: TB CS MH1
--   Loose pieces   <SO>-<size>-EX-<piece><n>     99-25KL-EX-CS1    (ordered on their own)
--   Free stock     STK-<size>-<piece>-<nnnn>     STK-25KL-LW-0007
--
-- When a stock piece is given to an order it takes the order's ID (the Planned
-- piece it replaces is removed); its STK number is kept in previous_serial.
-- When an order piece goes back to stock it gets a new STK number.
--
-- Production link
--   tank_units.element_id = project_elements.id of the production element
--   (the element's mark is the same piece ID). Production status updates the
--   piece's stage and the Tanks Division's stage moves update the element.
-- =============================================================================

-- 0. Start fresh -----------------------------------------------------------------
DELETE FROM public.tank_unit_stage_log;
DELETE FROM public.tank_units;
DROP FUNCTION IF EXISTS public.reserve_tank_stock_for_order(TEXT, TEXT, TEXT, JSONB);

-- 1. Columns ----------------------------------------------------------------------
ALTER TABLE public.tank_units ADD COLUMN IF NOT EXISTS tank_no INTEGER;          -- tank number within the order (NULL = stock / loose)
ALTER TABLE public.tank_units ADD COLUMN IF NOT EXISTS piece_no INTEGER;         -- LW1 / LW2, MH1 / MH2 ...
ALTER TABLE public.tank_units ADD COLUMN IF NOT EXISTS previous_serial TEXT;     -- ID before the last rename (e.g. its STK number)
ALTER TABLE public.tank_units ADD COLUMN IF NOT EXISTS element_id UUID;          -- project_elements.id in production
CREATE INDEX IF NOT EXISTS idx_tank_units_element ON public.tank_units(element_id);
CREATE INDEX IF NOT EXISTS idx_tank_units_order_slot ON public.tank_units(order_no, size_label, tank_no, item, piece_no);

-- 2. Piece codes and IDs ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tank_piece_code(p_item TEXT) RETURNS TEXT
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_item
    WHEN 'Tank Body'     THEN 'TB'
    WHEN 'Long Wall'     THEN 'LW'
    WHEN 'Short Wall'    THEN 'SW'
    WHEN 'Base Slab'     THEN 'BS'
    WHEN 'Cover Slab'    THEN 'CS'
    WHEN 'Manhole Cover' THEN 'MH'
  END;
$$;

-- Order piece ID: 99-25KL-T01-LW1, 99-25KL-T01-CS, loose: 99-25KL-EX-CS1
CREATE OR REPLACE FUNCTION public.tank_order_serial(
  p_order TEXT, p_litres INTEGER, p_tank_no INTEGER, p_item TEXT, p_piece_no INTEGER
) RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  SELECT upper(trim(p_order)) || '-' || public.tank_size_code(p_litres) || '-'
      || CASE WHEN p_tank_no IS NULL THEN 'EX' ELSE 'T' || lpad(p_tank_no::TEXT, 2, '0') END || '-'
      || public.tank_piece_code(p_item)
      || CASE WHEN p_tank_no IS NULL OR p_item IN ('Long Wall', 'Short Wall', 'Manhole Cover')
              THEN COALESCE(p_piece_no, 1)::TEXT ELSE '' END;
$$;

-- Stock piece ID: STK-25KL-LW-0007
CREATE OR REPLACE FUNCTION public.next_stock_serial(p_item TEXT, p_litres INTEGER) RETURNS TEXT
LANGUAGE plpgsql AS $$
DECLARE
  v_prefix TEXT := 'STK-' || public.tank_size_code(p_litres) || '-' || public.tank_piece_code(p_item) || '-';
  v_max INT;
BEGIN
  IF public.tank_piece_code(p_item) IS NULL THEN RAISE EXCEPTION 'Unknown tank piece %', p_item; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('tank_serial_' || v_prefix));
  SELECT COALESCE(MAX((substring(s FROM length(v_prefix) + 1))::INT), 0) INTO v_max
    FROM (SELECT serial_no AS s FROM public.tank_units
          UNION ALL SELECT previous_serial FROM public.tank_units WHERE previous_serial IS NOT NULL) x
   WHERE s LIKE v_prefix || '%' AND substring(s FROM length(v_prefix) + 1) ~ '^\d+$';
  RETURN v_prefix || lpad((v_max + 1)::TEXT, 4, '0');
END;
$$;

-- Slots of one tank: (item, piece_no)
CREATE OR REPLACE FUNCTION public.tank_set_slots(p_litres INTEGER, p_manholes INTEGER)
RETURNS TABLE (item TEXT, piece_no INTEGER) LANGUAGE sql IMMUTABLE AS $$
  SELECT x.item, x.piece_no FROM (
    SELECT 'Tank Body' AS item, 1 AS piece_no, 1 AS ord WHERE COALESCE(p_litres, 0) <= 12500
    UNION ALL SELECT 'Long Wall', 1, 2 WHERE COALESCE(p_litres, 0) > 12500
    UNION ALL SELECT 'Long Wall', 2, 3 WHERE COALESCE(p_litres, 0) > 12500
    UNION ALL SELECT 'Short Wall', 1, 4 WHERE COALESCE(p_litres, 0) > 12500
    UNION ALL SELECT 'Short Wall', 2, 5 WHERE COALESCE(p_litres, 0) > 12500
    UNION ALL SELECT 'Base Slab', 1, 6 WHERE COALESCE(p_litres, 0) > 12500
    UNION ALL SELECT 'Cover Slab', 1, 7
    UNION ALL SELECT 'Manhole Cover', g, 7 + g FROM generate_series(1, GREATEST(COALESCE(p_manholes, 1), 1)) g
  ) x ORDER BY x.ord;
$$;

-- 3. Rules: the ID may change only through the functions below ------------------------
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
      WHEN 'Planned' THEN NEW.cast_date := NULL;
      WHEN 'Ready' THEN
        NEW.ready_date := COALESCE(NEW.ready_date, CURRENT_DATE);
        IF OLD.stage = 'Dispatched' THEN NEW.dispatched_at := NULL; NEW.dc_no := NULL; END IF;
      WHEN 'Dispatched' THEN NEW.dispatched_at := COALESCE(NEW.dispatched_at, now()); NEW.delivered_at := NULL;
      WHEN 'Delivered' THEN NEW.delivered_at := COALESCE(NEW.delivered_at, now());
      ELSE NULL;
    END CASE;
  END IF;
  RETURN NEW;
END;
$$;

-- Rename a piece (keeps its history); the production element's mark follows.
CREATE OR REPLACE FUNCTION public.tank_rename_unit(
  p_id UUID, p_serial TEXT, p_order TEXT, p_customer TEXT, p_tank_no INTEGER, p_piece_no INTEGER,
  p_stage TEXT, p_note TEXT
) RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE
  v_el UUID;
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
  IF v_el IS NOT NULL THEN
    BEGIN
      PERFORM set_config('app.tank_sync', 'on', true);
      UPDATE public.project_elements SET mark = p_serial, wo = COALESCE(NULLIF(trim(p_order), ''), 'STOCK') WHERE id = v_el;
      PERFORM set_config('app.tank_sync', '', true);
    EXCEPTION WHEN OTHERS THEN
      PERFORM set_config('app.tank_sync', '', true);
      RAISE WARNING 'Production element % not renamed: %', v_el, SQLERRM;
    END;
  END IF;
END;
$$;

-- Order pieces that are no longer needed: Planned pieces not in production are
-- deleted; the rest go to free stock with a new STK number (Reserved -> Ready).
CREATE OR REPLACE FUNCTION public.tank_release_units(p_ids UUID[], p_note TEXT) RETURNS INTEGER
LANGUAGE plpgsql AS $$
DECLARE
  u RECORD;
  n INT := 0;
BEGIN
  FOR u IN SELECT * FROM public.tank_units WHERE id = ANY (p_ids) AND stage NOT IN ('Dispatched', 'Delivered') LOOP
    IF u.stage = 'Planned' AND u.element_id IS NULL THEN
      DELETE FROM public.tank_units WHERE id = u.id;
    ELSE
      PERFORM public.tank_rename_unit(u.id, public.next_stock_serial(u.item, u.capacity_litres), NULL, NULL, NULL, NULL,
                                      CASE WHEN u.stage = 'Reserved' THEN 'Ready' ELSE u.stage END, p_note);
    END IF;
    n := n + 1;
  END LOOP;
  RETURN n;
END;
$$;

CREATE OR REPLACE FUNCTION public.tank_insert_unit(
  p_serial TEXT, p_item TEXT, p_size TEXT, p_litres INTEGER, p_order TEXT, p_customer TEXT,
  p_tank_no INTEGER, p_piece_no INTEGER, p_remarks TEXT
) RETURNS UUID LANGUAGE plpgsql AS $$
DECLARE
  v_id UUID;
BEGIN
  INSERT INTO public.tank_units (serial_no, item, size_label, capacity_litres, order_no, customer_name, tank_no, piece_no, remarks)
  VALUES (p_serial, p_item, trim(p_size), p_litres, NULLIF(trim(p_order), ''), NULLIF(trim(p_customer), ''), p_tank_no, p_piece_no, p_remarks)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

-- 4. Stock pieces -------------------------------------------------------------------
-- Creates free stock pieces {"Long Wall": 2, ...}; returns the new pieces.
CREATE OR REPLACE FUNCTION public.create_stock_pieces(
  p_size_label TEXT, p_litres INTEGER, p_pieces JSONB, p_remarks TEXT DEFAULT NULL
) RETURNS TABLE (id UUID, serial_no TEXT, item TEXT) LANGUAGE plpgsql AS $$
DECLARE
  it TEXT;
  v_qty INT;
  i INT;
  v_serial TEXT;
BEGIN
  IF COALESCE(trim(p_size_label), '') = '' OR COALESCE(p_litres, 0) <= 0 THEN RAISE EXCEPTION 'Size is required'; END IF;
  FOREACH it IN ARRAY public.tank_set_pieces(p_litres) LOOP
    v_qty := GREATEST(COALESCE((p_pieces ->> it)::INT, 0), 0);
    IF v_qty > 500 THEN RAISE EXCEPTION 'At most 500 pieces at a time'; END IF;
    FOR i IN 1..v_qty LOOP
      v_serial := public.next_stock_serial(it, p_litres);
      id := public.tank_insert_unit(v_serial, it, p_size_label, p_litres, NULL, NULL, NULL, NULL, p_remarks);
      serial_no := v_serial;
      item := it;
      RETURN NEXT;
    END LOOP;
  END LOOP;
END;
$$;

-- N complete sets (2 long + 2 short walls, 1 manhole each) + loose pieces
CREATE OR REPLACE FUNCTION public.cast_for_stock(
  p_size_label TEXT, p_litres INTEGER, p_sets INTEGER, p_pieces JSONB DEFAULT '{}'::JSONB, p_remarks TEXT DEFAULT NULL
) RETURNS JSONB LANGUAGE plpgsql AS $$
DECLARE
  it TEXT;
  v_req JSONB := '{}'::JSONB;
  v_n INT;
BEGIN
  FOREACH it IN ARRAY public.tank_set_pieces(p_litres) LOOP
    v_req := v_req || jsonb_build_object(it,
      GREATEST(COALESCE(p_sets, 0), 0) * public.tank_piece_per_set(it, p_litres) + GREATEST(COALESCE((p_pieces ->> it)::INT, 0), 0));
  END LOOP;
  SELECT count(*) INTO v_n FROM public.create_stock_pieces(p_size_label, p_litres, v_req, p_remarks);
  RETURN jsonb_build_object('pieces_created', v_n);
END;
$$;

-- 5. Orders -------------------------------------------------------------------------
-- Demand per size: [{size_label, capacity_litres, tanks, manholes, extra: {"Cover Slab": 1}}]
-- Creates tanks T01..Tn with every piece; tanks / pieces no longer needed are released.
DROP FUNCTION IF EXISTS public.ensure_order_units(TEXT, TEXT, JSONB);
CREATE OR REPLACE FUNCTION public.ensure_order_units(p_order_no TEXT, p_customer TEXT, p_demand JSONB)
RETURNS JSONB LANGUAGE plpgsql AS $$
DECLARE
  v_order TEXT := upper(NULLIF(trim(p_order_no), ''));
  d RECORD;
  s RECORD;
  it TEXT;
  t INT;
  v_want INT;
  v_have INT;
  v_next INT;
  v_ids UUID[];
  v_created INT := 0;
  v_released INT := 0;
BEGIN
  IF v_order IS NULL THEN RAISE EXCEPTION 'Order number is required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('tank_order_' || v_order));

  CREATE TEMP TABLE IF NOT EXISTS _tank_dem (size_label TEXT, litres INT, tanks INT, manholes INT, extra JSONB) ON COMMIT DROP;
  DELETE FROM _tank_dem;
  INSERT INTO _tank_dem
  SELECT trim(x.size_label), x.capacity_litres, GREATEST(COALESCE(x.tanks, 0), 0),
         LEAST(GREATEST(COALESCE(x.manholes, 1), 1), 5), COALESCE(x.extra, '{}'::JSONB)
    FROM jsonb_to_recordset(COALESCE(p_demand, '[]'::JSONB))
      AS x(size_label TEXT, capacity_litres INT, tanks INT, manholes INT, extra JSONB);
  IF EXISTS (SELECT 1 FROM _tank_dem WHERE COALESCE(size_label, '') = '' OR COALESCE(litres, 0) <= 0) THEN
    RAISE EXCEPTION 'Each demand line needs size_label and capacity_litres';
  END IF;

  FOR d IN SELECT size_label, max(litres) AS litres, sum(tanks)::INT AS tanks, max(manholes) AS manholes
             FROM _tank_dem GROUP BY size_label LOOP
    -- Tanks 1..n: every slot present
    FOR t IN 1..GREATEST(d.tanks, 0) LOOP
      EXIT WHEN d.tanks = 0;
      FOR s IN SELECT * FROM public.tank_set_slots(d.litres, d.manholes) LOOP
        IF NOT EXISTS (SELECT 1 FROM public.tank_units u WHERE u.order_no = v_order AND u.size_label = d.size_label
                         AND u.tank_no = t AND u.item = s.item AND u.piece_no = s.piece_no) THEN
          PERFORM public.tank_insert_unit(public.tank_order_serial(v_order, d.litres, t, s.item, s.piece_no),
                                          s.item, d.size_label, d.litres, v_order, p_customer, t, s.piece_no, NULL);
          v_created := v_created + 1;
        END IF;
      END LOOP;
    END LOOP;
    -- Extra manholes in a tank, and tanks beyond n
    SELECT array_agg(u.id) INTO v_ids FROM public.tank_units u
     WHERE u.order_no = v_order AND u.size_label = d.size_label AND u.tank_no IS NOT NULL
       AND (u.tank_no > d.tanks OR (u.item = 'Manhole Cover' AND u.piece_no > d.manholes));
    IF v_ids IS NOT NULL THEN
      v_released := v_released + public.tank_release_units(v_ids, 'Order ' || v_order || ' reduced');
    END IF;

    -- Loose pieces
    FOREACH it IN ARRAY public.tank_set_pieces(d.litres) LOOP
      SELECT COALESCE(sum(COALESCE((extra ->> it)::INT, 0)), 0)::INT INTO v_want FROM _tank_dem WHERE size_label = d.size_label;
      SELECT count(*) INTO v_have FROM public.tank_units u
       WHERE u.order_no = v_order AND u.size_label = d.size_label AND u.tank_no IS NULL AND u.item = it;
      IF v_want > v_have THEN
        SELECT COALESCE(max(u.piece_no), 0) INTO v_next FROM public.tank_units u
         WHERE u.order_no = v_order AND u.size_label = d.size_label AND u.tank_no IS NULL AND u.item = it;
        FOR t IN 1..(v_want - v_have) LOOP
          PERFORM public.tank_insert_unit(public.tank_order_serial(v_order, d.litres, NULL, it, v_next + t),
                                          it, d.size_label, d.litres, v_order, p_customer, NULL, v_next + t, NULL);
          v_created := v_created + 1;
        END LOOP;
      ELSIF v_have > v_want THEN
        SELECT array_agg(x.id) INTO v_ids FROM (
          SELECT u.id FROM public.tank_units u
           WHERE u.order_no = v_order AND u.size_label = d.size_label AND u.tank_no IS NULL AND u.item = it
             AND u.stage NOT IN ('Dispatched', 'Delivered')
           ORDER BY CASE u.stage WHEN 'Planned' THEN 1 WHEN 'Cast' THEN 2 ELSE 3 END, u.piece_no DESC
           LIMIT v_have - v_want) x;
        IF v_ids IS NOT NULL THEN
          v_released := v_released + public.tank_release_units(v_ids, 'Order ' || v_order || ' reduced');
        END IF;
      END IF;
    END LOOP;
  END LOOP;

  -- Sizes no longer on the order
  SELECT array_agg(u.id) INTO v_ids FROM public.tank_units u
   WHERE u.order_no = v_order AND u.size_label NOT IN (SELECT size_label FROM _tank_dem);
  IF v_ids IS NOT NULL THEN
    v_released := v_released + public.tank_release_units(v_ids, 'Order ' || v_order || ' changed or cancelled');
  END IF;

  IF NULLIF(trim(p_customer), '') IS NOT NULL THEN
    UPDATE public.tank_units SET customer_name = trim(p_customer)
     WHERE order_no = v_order AND customer_name IS DISTINCT FROM trim(p_customer);
  END IF;
  RETURN jsonb_build_object('created', v_created, 'released_to_stock', v_released);
END;
$$;

-- Add tanks to an order for one size (Configurator load when the sales order has
-- none of this size yet). Returns the new tank numbers.
CREATE OR REPLACE FUNCTION public.add_order_tanks(
  p_order_no TEXT, p_customer TEXT, p_size_label TEXT, p_litres INTEGER, p_count INTEGER, p_manholes INTEGER DEFAULT 1
) RETURNS INTEGER[] LANGUAGE plpgsql AS $$
DECLARE
  v_order TEXT := upper(NULLIF(trim(p_order_no), ''));
  v_max INT;
  t INT;
  s RECORD;
  v_out INT[] := '{}';
BEGIN
  IF v_order IS NULL OR v_order = 'STOCK' THEN RAISE EXCEPTION 'A sales order number is required'; END IF;
  IF COALESCE(p_count, 0) <= 0 THEN RETURN v_out; END IF;
  IF p_count > 100 THEN RAISE EXCEPTION 'At most 100 tanks at a time'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('tank_order_' || v_order));
  SELECT COALESCE(max(tank_no), 0) INTO v_max FROM public.tank_units WHERE order_no = v_order AND size_label = trim(p_size_label);
  FOR t IN v_max + 1 .. v_max + p_count LOOP
    FOR s IN SELECT * FROM public.tank_set_slots(p_litres, p_manholes) LOOP
      PERFORM public.tank_insert_unit(public.tank_order_serial(v_order, p_litres, t, s.item, s.piece_no),
                                      s.item, p_size_label, p_litres, v_order, p_customer, t, s.piece_no, 'Added from Configurator');
    END LOOP;
    v_out := v_out || t;
  END LOOP;
  RETURN v_out;
END;
$$;

-- Give free Ready stock to an order {"Long Wall": 2, ...}: each stock piece takes the
-- ID of one of the order's Planned pieces not yet in production (lowest tank first).
DROP FUNCTION IF EXISTS public.allocate_tank_stock(TEXT, TEXT, TEXT, JSONB);
CREATE OR REPLACE FUNCTION public.allocate_tank_stock(
  p_order_no TEXT, p_customer TEXT, p_size_label TEXT, p_pieces JSONB
) RETURNS JSONB LANGUAGE plpgsql AS $$
DECLARE
  v_order TEXT := upper(NULLIF(trim(p_order_no), ''));
  v_size TEXT := trim(p_size_label);
  e RECORD;
  v_qty INT;
  v_targets UUID[];
  v_stock UUID[];
  tg RECORD;
  i INT;
  v_serials JSONB;
  v_out JSONB := '{}'::JSONB;
BEGIN
  IF v_order IS NULL OR v_order = 'STOCK' THEN RAISE EXCEPTION 'A sales order number is required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('tank_order_' || v_order));

  FOR e IN SELECT key AS item, value FROM jsonb_each_text(COALESCE(p_pieces, '{}'::JSONB)) LOOP
    v_qty := COALESCE(e.value::INT, 0);
    CONTINUE WHEN v_qty <= 0;
    IF public.tank_piece_code(e.item) IS NULL THEN RAISE EXCEPTION 'Unknown tank piece %', e.item; END IF;

    SELECT array_agg(x.id) INTO v_targets FROM (
      SELECT u.id FROM public.tank_units u
       WHERE u.order_no = v_order AND u.size_label = v_size AND u.item = e.item
         AND u.stage = 'Planned' AND u.element_id IS NULL
       ORDER BY u.tank_no NULLS LAST, u.piece_no
       LIMIT v_qty FOR UPDATE) x;
    IF COALESCE(array_length(v_targets, 1), 0) < v_qty THEN
      RAISE EXCEPTION 'Order % has only % % of % still to make; cannot give % from stock.',
        v_order, COALESCE(array_length(v_targets, 1), 0), e.item, v_size, v_qty;
    END IF;

    SELECT array_agg(x.id) INTO v_stock FROM (
      SELECT u.id FROM public.tank_units u
       WHERE u.order_no IS NULL AND u.stage = 'Ready' AND u.item = e.item AND u.size_label = v_size
       ORDER BY u.ready_date NULLS LAST, u.created_at
       LIMIT v_qty FOR UPDATE SKIP LOCKED) x;
    IF COALESCE(array_length(v_stock, 1), 0) < v_qty THEN
      RAISE EXCEPTION 'Only % free Ready % of % in stock; % needed.',
        COALESCE(array_length(v_stock, 1), 0), e.item, v_size, v_qty;
    END IF;

    v_serials := '[]'::JSONB;
    FOR i IN 1..v_qty LOOP
      SELECT * INTO tg FROM public.tank_units WHERE id = v_targets[i];
      DELETE FROM public.tank_units WHERE id = tg.id;
      PERFORM public.tank_rename_unit(v_stock[i], tg.serial_no, v_order, COALESCE(NULLIF(trim(p_customer), ''), tg.customer_name),
                                      tg.tank_no, tg.piece_no, 'Reserved', 'Given from stock to order ' || v_order);
      v_serials := v_serials || to_jsonb(tg.serial_no);
    END LOOP;
    v_out := v_out || jsonb_build_object(e.item, v_serials);
  END LOOP;
  RETURN v_out;
END;
$$;

-- Return Reserved pieces to stock: the piece gets its STK number back (or a new one)
-- and the order gets a Planned piece with the same order ID again.
CREATE OR REPLACE FUNCTION public.unallocate_tank_units(p_unit_ids UUID[]) RETURNS INTEGER
LANGUAGE plpgsql AS $$
DECLARE
  u RECORD;
  v_stk TEXT;
  n INT := 0;
BEGIN
  IF EXISTS (SELECT 1 FROM public.tank_units WHERE id = ANY (p_unit_ids) AND stage <> 'Reserved') THEN
    RAISE EXCEPTION 'Only Reserved pieces can be returned to stock.';
  END IF;
  FOR u IN SELECT * FROM public.tank_units WHERE id = ANY (p_unit_ids) LOOP
    v_stk := CASE WHEN u.previous_serial LIKE 'STK-%'
                   AND NOT EXISTS (SELECT 1 FROM public.tank_units x WHERE x.serial_no = u.previous_serial)
                  THEN u.previous_serial ELSE public.next_stock_serial(u.item, u.capacity_litres) END;
    PERFORM public.tank_rename_unit(u.id, v_stk, NULL, NULL, NULL, NULL, 'Ready', 'Returned to stock from order ' || u.order_no);
    PERFORM public.tank_insert_unit(u.serial_no, u.item, u.size_label, u.capacity_litres, u.order_no, u.customer_name,
                                    u.tank_no, u.piece_no, 'Replaces stock returned from this order');
    n := n + 1;
  END LOOP;
  RETURN n;
END;
$$;

-- Link pieces to their production elements: [{"unit_id": "...", "element_id": "..."}]
CREATE OR REPLACE FUNCTION public.link_tank_elements(p_links JSONB) RETURNS INTEGER
LANGUAGE plpgsql AS $$
DECLARE
  n INT;
BEGIN
  UPDATE public.tank_units u SET element_id = x.element_id
    FROM jsonb_to_recordset(COALESCE(p_links, '[]'::JSONB)) AS x(unit_id UUID, element_id UUID)
   WHERE u.id = x.unit_id;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;

-- 6. Production <-> Tanks Division stage sync ----------------------------------------
CREATE OR REPLACE FUNCTION public.tank_stage_for_element_status(p_status TEXT) RETURNS TEXT
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN s IN ('planned', 'scheduled', 'rebar ready') THEN 'Planned'
    WHEN s IN ('cast', 'casted', 'poured', 'curing', 'cured', 'demoulded') THEN 'Cast'
    WHEN s IN ('yard', 'in yard', 'ready', 'ready for dispatch', 'qc passed', 'qc approved', 'stacked') THEN 'Ready'
    WHEN s IN ('dispatched', 'in-transit', 'in transit') THEN 'Dispatched'
    WHEN s IN ('delivered', 'erected') THEN 'Delivered'
  END FROM (SELECT lower(trim(COALESCE(p_status, ''))) AS s) x;
$$;

CREATE OR REPLACE FUNCTION public.tank_stage_rank(p_stage TEXT) RETURNS INTEGER
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_stage WHEN 'Planned' THEN 1 WHEN 'Cast' THEN 2 WHEN 'Ready' THEN 3 WHEN 'Reserved' THEN 3
                      WHEN 'Dispatched' THEN 4 WHEN 'Delivered' THEN 5 ELSE 0 END;
$$;

-- Production status changed: move the linked piece forward step by step.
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
        v_next := CASE u.stage WHEN 'Planned' THEN 'Cast' WHEN 'Cast' THEN 'Ready'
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

DROP TRIGGER IF EXISTS trg_project_elements_tank_sync ON public.project_elements;
CREATE TRIGGER trg_project_elements_tank_sync
AFTER UPDATE OF status ON public.project_elements
FOR EACH ROW WHEN (NEW.status IS DISTINCT FROM OLD.status)
EXECUTE FUNCTION public.trg_project_elements_tank_sync();

-- Tanks Division moved a piece: show it on the production element.
CREATE OR REPLACE FUNCTION public.trg_tank_units_element_sync() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE
  v_status TEXT;
BEGIN
  IF NEW.element_id IS NULL OR NEW.stage IS NOT DISTINCT FROM OLD.stage
     OR COALESCE(current_setting('app.tank_sync', true), '') = 'on' THEN
    RETURN NEW;
  END IF;
  v_status := CASE NEW.stage WHEN 'Planned' THEN 'Planned' WHEN 'Cast' THEN 'Casted' WHEN 'Ready' THEN 'Ready'
                             WHEN 'Dispatched' THEN 'Dispatched' ELSE NULL END;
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

DROP TRIGGER IF EXISTS trg_tank_units_element_sync ON public.tank_units;
CREATE TRIGGER trg_tank_units_element_sync
AFTER UPDATE OF stage ON public.tank_units
FOR EACH ROW EXECUTE FUNCTION public.trg_tank_units_element_sync();

-- 7. Grants --------------------------------------------------------------------------
GRANT EXECUTE ON FUNCTION public.tank_order_serial(TEXT, INTEGER, INTEGER, TEXT, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_stock_pieces(TEXT, INTEGER, JSONB, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cast_for_stock(TEXT, INTEGER, INTEGER, JSONB, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_order_units(TEXT, TEXT, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.add_order_tanks(TEXT, TEXT, TEXT, INTEGER, INTEGER, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.allocate_tank_stock(TEXT, TEXT, TEXT, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.unallocate_tank_units(UUID[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.link_tank_elements(JSONB) TO authenticated;
