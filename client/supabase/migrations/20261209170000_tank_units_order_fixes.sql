-- =============================================================================
-- Tank Division: order / stock fixes for tank_units
-- =============================================================================
-- Run after 20261209160000_create_tank_units.sql. Safe to run more than once.
--
-- 1. ensure_order_units: when an order is reduced or cancelled, extra units
--    that are still Planned (nothing cast yet) are DELETED instead of being
--    moved to stock. Cast / Ready units are real pieces and still go to stock.
-- 2. allocate_tank_stock: Ready stock given to an order REPLACES the order's
--    own Planned units of the same size and item (they are deleted), so the
--    order does not end up with more units than it needs. If the order has no
--    Planned units left for that size, allocation is refused.
-- 3. unallocate_tank_units: a Reserved unit returned to stock gets a Planned
--    unit back on its order, so the order's demand is still covered.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. ensure_order_units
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
                 AS x(size_label TEXT, capacity_litres INT, tanks INT, covers INT)
  LOOP
    IF COALESCE(trim(d.size_label), '') = '' OR COALESCE(d.capacity_litres, 0) <= 0 THEN
      RAISE EXCEPTION 'Each demand line needs size_label and capacity_litres';
    END IF;
    INSERT INTO _tank_demand VALUES (trim(d.size_label), d.capacity_litres, 'Tank', GREATEST(COALESCE(d.tanks, 0), 0)),
                                    (trim(d.size_label), d.capacity_litres, 'Cover Slab', GREATEST(COALESCE(d.covers, 0), 0));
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
-- 2. allocate_tank_stock: stock replaces the order's Planned units
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.allocate_tank_stock(
  p_order_no TEXT, p_customer TEXT, p_size_label TEXT, p_tanks INTEGER, p_covers INTEGER
) RETURNS JSONB LANGUAGE plpgsql AS $$
DECLARE
  v_order TEXT := NULLIF(trim(p_order_no), '');
  v_size TEXT := trim(p_size_label);
  it TEXT;
  v_qty INT;
  v_open INT;
  v_ids UUID[];
  v_drop UUID[];
  v_out JSONB := '{}'::JSONB;
BEGIN
  IF v_order IS NULL THEN RAISE EXCEPTION 'Order number is required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('tank_order_' || v_order));

  FOREACH it IN ARRAY ARRAY['Tank', 'Cover Slab'] LOOP
    v_qty := CASE WHEN it = 'Tank' THEN COALESCE(p_tanks, 0) ELSE COALESCE(p_covers, 0) END;
    CONTINUE WHEN v_qty <= 0;

    -- The order must still need these: count its Planned (not yet cast) units
    SELECT count(*) INTO v_open FROM public.tank_units
     WHERE order_no = v_order AND item = it AND size_label = v_size AND stage = 'Planned';
    IF v_open < v_qty THEN
      RAISE EXCEPTION 'Order % has only % % of % not yet cast; cannot give % from stock.',
        v_order, v_open, lower(it) || 's', v_size, v_qty;
    END IF;

    SELECT array_agg(id) INTO v_ids FROM (
      SELECT id FROM public.tank_units
       WHERE order_no IS NULL AND stage = 'Ready' AND item = it AND size_label = v_size
       ORDER BY ready_date NULLS LAST, created_at
       LIMIT v_qty
       FOR UPDATE SKIP LOCKED
    ) s;

    IF COALESCE(array_length(v_ids, 1), 0) < v_qty THEN
      RAISE EXCEPTION 'Only % Ready % in stock for %; % requested.',
        COALESCE(array_length(v_ids, 1), 0), lower(it) || 's', v_size, v_qty;
    END IF;

    -- Drop the order's newest Planned units that the stock replaces
    SELECT array_agg(id) INTO v_drop FROM (
      SELECT id FROM public.tank_units
       WHERE order_no = v_order AND item = it AND size_label = v_size AND stage = 'Planned'
       ORDER BY created_at DESC, serial_no DESC
       LIMIT v_qty
    ) s;
    DELETE FROM public.tank_units WHERE id = ANY (v_drop);

    PERFORM set_config('app.tank_note', 'Allocated from stock', true);
    UPDATE public.tank_units
       SET order_no = v_order, customer_name = NULLIF(trim(p_customer), ''), stage = 'Reserved'
     WHERE id = ANY (v_ids);
    PERFORM set_config('app.tank_note', '', true);

    v_out := v_out || jsonb_build_object(CASE WHEN it = 'Tank' THEN 'tanks' ELSE 'covers' END,
                                         (SELECT jsonb_agg(serial_no ORDER BY serial_no) FROM public.tank_units WHERE id = ANY (v_ids)));
  END LOOP;

  RETURN v_out;
END;
$$;


-- -----------------------------------------------------------------------------
-- 3. unallocate_tank_units: the order gets a Planned unit back
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.unallocate_tank_units(p_unit_ids UUID[]) RETURNS INTEGER
LANGUAGE plpgsql AS $$
DECLARE
  n INT;
  r RECORD;
BEGIN
  IF EXISTS (SELECT 1 FROM public.tank_units WHERE id = ANY (p_unit_ids) AND stage <> 'Reserved') THEN
    RAISE EXCEPTION 'Only Reserved units can be returned to stock.';
  END IF;

  -- Replacement Planned units for the orders, per order / size / item
  FOR r IN SELECT order_no, customer_name, item, size_label, max(capacity_litres) AS litres, count(*)::INT AS qty
             FROM public.tank_units WHERE id = ANY (p_unit_ids)
            GROUP BY order_no, customer_name, item, size_label
  LOOP
    PERFORM public.create_tank_units(r.item, r.size_label, r.litres, r.qty, r.order_no, r.customer_name,
                                     'Replaces stock returned from this order');
  END LOOP;

  PERFORM set_config('app.tank_note', 'Returned to stock', true);
  UPDATE public.tank_units SET order_no = NULL, customer_name = NULL, stage = 'Ready' WHERE id = ANY (p_unit_ids);
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM set_config('app.tank_note', '', true);
  RETURN n;
END;
$$;

GRANT EXECUTE ON FUNCTION public.ensure_order_units(TEXT, TEXT, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.allocate_tank_stock(TEXT, TEXT, TEXT, INTEGER, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.unallocate_tank_units(UUID[]) TO authenticated;
