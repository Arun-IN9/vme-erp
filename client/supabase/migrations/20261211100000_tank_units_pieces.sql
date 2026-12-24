-- =============================================================================
-- Tank Division: track every PIECE of a tank
-- =============================================================================
-- Run after 20261209160000_create_tank_units.sql and
-- 20261209170000_tank_units_order_fixes.sql. Safe to run more than once.
--
-- A tank is a SET of pieces; each piece is one row in tank_units:
--   Monolithic (6 / 10.5 / 12.5 KL, up to 12,500 L): 3 pieces
--     Tank Body (base + walls cast as one), Cover Slab, Manhole Cover
--   Post-tensioned (above 12,500 L): 7 pieces
--     Wall PW-01, Wall PW-02, Wall PW-03, Wall PW-04, Base Slab, Cover Slab,
--     Manhole Cover
-- A set counts as one tank in stock only when all its pieces are Ready
-- (worked out in the app from the per-piece counts).
--
-- STARTS FRESH: existing tank units (old items 'Tank' / 'Cover Slab'), their
-- history and the old per-item stock plan are deleted.
--
-- Changes
--   tank_units.item           the piece names above
--   tank_stock_plan           min / target in complete SETS per size (item = 'Set')
--   tank_set_pieces(litres)   pieces of one set for a size
--   cast_for_stock(...)       N complete sets + optional loose pieces
--   ensure_order_units(...)   demand per piece: [{size_label, capacity_litres, item, qty}]
--   allocate_tank_stock(...)  Ready stock per piece: {"Cover Slab": 2, ...}
--   tank_stock_summary        counts per size and piece (no plan columns)
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 0. Start fresh
-- -----------------------------------------------------------------------------
DELETE FROM public.tank_unit_stage_log;
DELETE FROM public.tank_units;
DELETE FROM public.tank_stock_plan;


-- -----------------------------------------------------------------------------
-- 1. Pieces
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tank_set_pieces(p_litres INTEGER) RETURNS TEXT[]
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN COALESCE(p_litres, 0) <= 12500
    THEN ARRAY['Tank Body', 'Cover Slab', 'Manhole Cover']
    ELSE ARRAY['Wall PW-01', 'Wall PW-02', 'Wall PW-03', 'Wall PW-04', 'Base Slab', 'Cover Slab', 'Manhole Cover']
  END;
$$;

CREATE OR REPLACE FUNCTION public.tank_piece_code(p_item TEXT) RETURNS TEXT
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_item
    WHEN 'Tank Body'     THEN 'TB'
    WHEN 'Wall PW-01'    THEN 'PW1'
    WHEN 'Wall PW-02'    THEN 'PW2'
    WHEN 'Wall PW-03'    THEN 'PW3'
    WHEN 'Wall PW-04'    THEN 'PW4'
    WHEN 'Base Slab'     THEN 'BS'
    WHEN 'Cover Slab'    THEN 'CS'
    WHEN 'Manhole Cover' THEN 'MC'
  END;
$$;

ALTER TABLE public.tank_units DROP CONSTRAINT IF EXISTS tank_units_item_check;
ALTER TABLE public.tank_units ADD CONSTRAINT tank_units_item_check CHECK (item IN (
  'Tank Body', 'Wall PW-01', 'Wall PW-02', 'Wall PW-03', 'Wall PW-04', 'Base Slab', 'Cover Slab', 'Manhole Cover'));

-- A piece must belong to its size's set (no PT walls on a monolithic size, etc.)
CREATE OR REPLACE FUNCTION public.trg_tank_units_piece_fits() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT (NEW.item = ANY (public.tank_set_pieces(NEW.capacity_litres))) THEN
    RAISE EXCEPTION '% is not a piece of a % tank.', NEW.item, NEW.size_label;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_tank_units_piece_fits ON public.tank_units;
CREATE TRIGGER trg_tank_units_piece_fits
BEFORE INSERT ON public.tank_units
FOR EACH ROW EXECUTE FUNCTION public.trg_tank_units_piece_fits();

-- Stock plan in complete sets
ALTER TABLE public.tank_stock_plan DROP CONSTRAINT IF EXISTS tank_stock_plan_item_check;
ALTER TABLE public.tank_stock_plan ADD CONSTRAINT tank_stock_plan_item_check CHECK (item = 'Set');
ALTER TABLE public.tank_stock_plan ALTER COLUMN item SET DEFAULT 'Set';

-- Serial per piece and size: PW1-25KL-0001, TB-6KL-0001, MC-25KL-0001, ...
CREATE OR REPLACE FUNCTION public.next_tank_serial(p_item TEXT, p_litres INTEGER) RETURNS TEXT
LANGUAGE plpgsql AS $$
DECLARE
  v_code TEXT := public.tank_piece_code(p_item);
  v_prefix TEXT;
  v_max INT;
BEGIN
  IF v_code IS NULL THEN RAISE EXCEPTION 'Unknown tank piece %', p_item; END IF;
  v_prefix := v_code || '-' || public.tank_size_code(p_litres) || '-';
  PERFORM pg_advisory_xact_lock(hashtext('tank_serial_' || v_prefix));
  SELECT COALESCE(MAX((substring(serial_no FROM length(v_prefix) + 1))::INT), 0)
    INTO v_max
    FROM public.tank_units
   WHERE serial_no LIKE v_prefix || '%'
     AND substring(serial_no FROM length(v_prefix) + 1) ~ '^\d+$';
  RETURN v_prefix || lpad((v_max + 1)::TEXT, 4, '0');
END;
$$;

CREATE OR REPLACE FUNCTION public.create_tank_units(
  p_item TEXT, p_size_label TEXT, p_litres INTEGER, p_qty INTEGER,
  p_order_no TEXT DEFAULT NULL, p_customer TEXT DEFAULT NULL, p_remarks TEXT DEFAULT NULL
) RETURNS SETOF UUID LANGUAGE plpgsql AS $$
DECLARE
  i INT;
  v_id UUID;
BEGIN
  IF public.tank_piece_code(p_item) IS NULL THEN RAISE EXCEPTION 'Unknown tank piece %', p_item; END IF;
  IF COALESCE(trim(p_size_label), '') = '' OR COALESCE(p_litres, 0) <= 0 THEN RAISE EXCEPTION 'Size is required'; END IF;
  IF COALESCE(p_qty, 0) <= 0 THEN RETURN; END IF;
  IF p_qty > 500 THEN RAISE EXCEPTION 'At most 500 pieces at a time'; END IF;

  FOR i IN 1..p_qty LOOP
    INSERT INTO public.tank_units (serial_no, item, size_label, capacity_litres, order_no, customer_name, remarks)
    VALUES (public.next_tank_serial(p_item, p_litres), p_item, trim(p_size_label), p_litres,
            NULLIF(trim(p_order_no), ''), NULLIF(trim(p_customer), ''), p_remarks)
    RETURNING id INTO v_id;
    RETURN NEXT v_id;
  END LOOP;
END;
$$;


-- -----------------------------------------------------------------------------
-- 2. Cast for stock: N complete sets + loose pieces {"Cover Slab": 2}
-- -----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.cast_for_stock(TEXT, INTEGER, INTEGER, INTEGER, TEXT);
CREATE OR REPLACE FUNCTION public.cast_for_stock(
  p_size_label TEXT, p_litres INTEGER, p_sets INTEGER, p_pieces JSONB DEFAULT '{}'::JSONB, p_remarks TEXT DEFAULT NULL
) RETURNS JSONB LANGUAGE plpgsql AS $$
DECLARE
  it TEXT;
  v_qty INT;
  v_n INT;
  v_total INT := 0;
BEGIN
  FOREACH it IN ARRAY public.tank_set_pieces(p_litres) LOOP
    v_qty := GREATEST(COALESCE(p_sets, 0), 0) + GREATEST(COALESCE((p_pieces ->> it)::INT, 0), 0);
    SELECT count(*) INTO v_n FROM public.create_tank_units(it, p_size_label, p_litres, v_qty, NULL, NULL, p_remarks);
    v_total := v_total + v_n;
  END LOOP;
  RETURN jsonb_build_object('pieces_created', v_total);
END;
$$;


-- -----------------------------------------------------------------------------
-- 3. Order demand per piece
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ensure_order_units(p_order_no TEXT, p_customer TEXT, p_demand JSONB)
RETURNS JSONB LANGUAGE plpgsql AS $$
DECLARE
  v_order TEXT := NULLIF(trim(p_order_no), '');
  d RECORD;
  v_want INT;
  v_have INT;
  v_created INT := 0;
  v_released INT := 0;
  v_removed INT := 0;
  v_ids UUID[];
  v_planned UUID[];
  v_rest UUID[];
BEGIN
  IF v_order IS NULL THEN RAISE EXCEPTION 'Order number is required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('tank_order_' || v_order));

  CREATE TEMP TABLE IF NOT EXISTS _tank_demand (size_label TEXT, litres INT, item TEXT, qty INT) ON COMMIT DROP;
  DELETE FROM _tank_demand;
  FOR d IN SELECT * FROM jsonb_to_recordset(COALESCE(p_demand, '[]'::JSONB))
                 AS x(size_label TEXT, capacity_litres INT, item TEXT, qty INT)
  LOOP
    IF COALESCE(trim(d.size_label), '') = '' OR COALESCE(d.capacity_litres, 0) <= 0 OR public.tank_piece_code(d.item) IS NULL THEN
      RAISE EXCEPTION 'Each demand line needs size_label, capacity_litres and a tank piece';
    END IF;
    INSERT INTO _tank_demand VALUES (trim(d.size_label), d.capacity_litres, d.item, GREATEST(COALESCE(d.qty, 0), 0));
  END LOOP;

  -- Create what is missing
  FOR d IN SELECT size_label, max(litres) AS litres, item, sum(qty)::INT AS qty FROM _tank_demand GROUP BY size_label, item LOOP
    SELECT count(*) INTO v_have FROM public.tank_units
     WHERE order_no = v_order AND size_label = d.size_label AND item = d.item;
    IF d.qty > v_have THEN
      PERFORM public.create_tank_units(d.item, d.size_label, d.litres, d.qty - v_have, v_order, p_customer);
      v_created := v_created + (d.qty - v_have);
    END IF;
  END LOOP;

  -- Remove extras: Planned ones are deleted, cast ones go back to stock
  FOR d IN SELECT DISTINCT size_label, item FROM public.tank_units WHERE order_no = v_order LOOP
    SELECT COALESCE(sum(qty), 0)::INT INTO v_want FROM _tank_demand WHERE size_label = d.size_label AND item = d.item;
    SELECT count(*) INTO v_have FROM public.tank_units
     WHERE order_no = v_order AND size_label = d.size_label AND item = d.item;
    IF v_have > v_want THEN
      SELECT array_agg(id) INTO v_ids FROM (
        SELECT id FROM public.tank_units
         WHERE order_no = v_order AND size_label = d.size_label AND item = d.item
           AND stage IN ('Planned', 'Cast', 'Ready', 'Reserved')
         ORDER BY CASE stage WHEN 'Planned' THEN 1 WHEN 'Cast' THEN 2 WHEN 'Ready' THEN 3 ELSE 4 END,
                  created_at DESC
         LIMIT v_have - v_want
      ) s;
      IF v_ids IS NOT NULL THEN
        SELECT array_agg(id) FILTER (WHERE stage = 'Planned'),
               array_agg(id) FILTER (WHERE stage <> 'Planned')
          INTO v_planned, v_rest
          FROM public.tank_units WHERE id = ANY (v_ids);

        IF v_planned IS NOT NULL THEN
          DELETE FROM public.tank_units WHERE id = ANY (v_planned);
          v_removed := v_removed + array_length(v_planned, 1);
        END IF;

        IF v_rest IS NOT NULL THEN
          PERFORM set_config('app.tank_note', 'Released to stock: order ' || v_order || ' reduced', true);
          UPDATE public.tank_units
             SET order_no = NULL, customer_name = NULL,
                 stage = CASE WHEN stage = 'Reserved' THEN 'Ready' ELSE stage END
           WHERE id = ANY (v_rest);
          PERFORM set_config('app.tank_note', '', true);
          v_released := v_released + array_length(v_rest, 1);
        END IF;
      END IF;
    END IF;
  END LOOP;

  IF NULLIF(trim(p_customer), '') IS NOT NULL THEN
    UPDATE public.tank_units SET customer_name = trim(p_customer)
     WHERE order_no = v_order AND customer_name IS DISTINCT FROM trim(p_customer);
  END IF;

  RETURN jsonb_build_object('created', v_created, 'released_to_stock', v_released, 'removed', v_removed);
END;
$$;


-- -----------------------------------------------------------------------------
-- 4. Give Ready stock to an order, per piece: {"Wall PW-01": 1, "Cover Slab": 2}
-- -----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.allocate_tank_stock(TEXT, TEXT, TEXT, INTEGER, INTEGER);
CREATE OR REPLACE FUNCTION public.allocate_tank_stock(
  p_order_no TEXT, p_customer TEXT, p_size_label TEXT, p_pieces JSONB
) RETURNS JSONB LANGUAGE plpgsql AS $$
DECLARE
  v_order TEXT := NULLIF(trim(p_order_no), '');
  v_size TEXT := trim(p_size_label);
  e RECORD;
  v_qty INT;
  v_open INT;
  v_ids UUID[];
  v_drop UUID[];
  v_out JSONB := '{}'::JSONB;
BEGIN
  IF v_order IS NULL THEN RAISE EXCEPTION 'Order number is required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('tank_order_' || v_order));

  FOR e IN SELECT key AS item, value FROM jsonb_each_text(COALESCE(p_pieces, '{}'::JSONB)) LOOP
    v_qty := COALESCE(e.value::INT, 0);
    CONTINUE WHEN v_qty <= 0;
    IF public.tank_piece_code(e.item) IS NULL THEN RAISE EXCEPTION 'Unknown tank piece %', e.item; END IF;

    -- The order must still need these: count its Planned (not yet cast) pieces
    SELECT count(*) INTO v_open FROM public.tank_units
     WHERE order_no = v_order AND item = e.item AND size_label = v_size AND stage = 'Planned';
    IF v_open < v_qty THEN
      RAISE EXCEPTION 'Order % has only % % of % not yet cast; cannot give % from stock.',
        v_order, v_open, e.item, v_size, v_qty;
    END IF;

    SELECT array_agg(id) INTO v_ids FROM (
      SELECT id FROM public.tank_units
       WHERE order_no IS NULL AND stage = 'Ready' AND item = e.item AND size_label = v_size
       ORDER BY ready_date NULLS LAST, created_at
       LIMIT v_qty
       FOR UPDATE SKIP LOCKED
    ) s;

    IF COALESCE(array_length(v_ids, 1), 0) < v_qty THEN
      RAISE EXCEPTION 'Only % Ready % in stock for %; % requested.',
        COALESCE(array_length(v_ids, 1), 0), e.item, v_size, v_qty;
    END IF;

    -- Drop the order's newest Planned pieces that the stock replaces
    SELECT array_agg(id) INTO v_drop FROM (
      SELECT id FROM public.tank_units
       WHERE order_no = v_order AND item = e.item AND size_label = v_size AND stage = 'Planned'
       ORDER BY created_at DESC, serial_no DESC
       LIMIT v_qty
    ) s;
    DELETE FROM public.tank_units WHERE id = ANY (v_drop);

    PERFORM set_config('app.tank_note', 'Allocated from stock', true);
    UPDATE public.tank_units
       SET order_no = v_order, customer_name = NULLIF(trim(p_customer), ''), stage = 'Reserved'
     WHERE id = ANY (v_ids);
    PERFORM set_config('app.tank_note', '', true);

    v_out := v_out || jsonb_build_object(e.item,
               (SELECT jsonb_agg(serial_no ORDER BY serial_no) FROM public.tank_units WHERE id = ANY (v_ids)));
  END LOOP;

  RETURN v_out;
END;
$$;

GRANT EXECUTE ON FUNCTION public.tank_set_pieces(INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_tank_units(TEXT, TEXT, INTEGER, INTEGER, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cast_for_stock(TEXT, INTEGER, INTEGER, JSONB, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_order_units(TEXT, TEXT, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.allocate_tank_stock(TEXT, TEXT, TEXT, JSONB) TO authenticated;


-- -----------------------------------------------------------------------------
-- 5. Stock summary per size and piece
-- -----------------------------------------------------------------------------
DROP VIEW IF EXISTS public.tank_stock_summary;
CREATE VIEW public.tank_stock_summary
WITH (security_invoker = on) AS
SELECT size_label,
       item,
       max(capacity_litres)                                                       AS capacity_litres,
       count(*) FILTER (WHERE stage = 'Planned')                                  AS planned,
       count(*) FILTER (WHERE stage = 'Cast')                                     AS in_production,
       count(*) FILTER (WHERE stage = 'Ready' AND order_no IS NULL)               AS ready_free,
       count(*) FILTER (WHERE stage = 'Ready' AND order_no IS NOT NULL)           AS ready_for_orders,
       count(*) FILTER (WHERE stage = 'Reserved')                                 AS reserved,
       count(*) FILTER (WHERE stage = 'Cast' AND order_no IS NULL)                AS cast_free,
       count(*) FILTER (WHERE stage IN ('Planned', 'Cast') AND order_no IS NULL)  AS stock_in_pipeline,
       count(*) FILTER (WHERE stage = 'Dispatched')                               AS dispatched,
       count(*) FILTER (WHERE stage = 'Delivered')                                AS delivered
  FROM public.tank_units
 GROUP BY size_label, item;

GRANT SELECT ON public.tank_stock_summary TO authenticated;
