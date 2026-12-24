-- =============================================================================
-- Tank Division: reserve free stock for an order from the Configurator
-- =============================================================================
-- Run after 20261211120000_tank_units_long_short_walls.sql. Safe to run more than once.
--
-- allocate_tank_stock (used by the Tanks Division page) only hands stock to an
-- order that already has Planned pieces, so it fails for an order the Tanks
-- Division has not set up yet. When tanks are loaded for production from the
-- Configurator, free Ready pieces are taken first and only the rest goes to
-- production, whether or not the order has Planned pieces yet.
--
-- For each piece: reserve up to p_pieces[item] free Ready pieces of the size;
-- any Planned pieces the order has for that item are dropped one for one.
-- Fails (nothing changes) if the stock is not there any more.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.reserve_tank_stock_for_order(
  p_order_no TEXT, p_customer TEXT, p_size_label TEXT, p_pieces JSONB
) RETURNS JSONB LANGUAGE plpgsql AS $$
DECLARE
  v_order TEXT := NULLIF(trim(p_order_no), '');
  v_size TEXT := trim(p_size_label);
  e RECORD;
  v_qty INT;
  v_ids UUID[];
  v_drop UUID[];
  v_out JSONB := '{}'::JSONB;
BEGIN
  IF v_order IS NULL THEN RAISE EXCEPTION 'Order number is required'; END IF;
  IF upper(v_order) = 'STOCK' THEN RAISE EXCEPTION 'Stock cannot be reserved for STOCK'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('tank_order_' || v_order));

  FOR e IN SELECT key AS item, value FROM jsonb_each_text(COALESCE(p_pieces, '{}'::JSONB)) LOOP
    v_qty := COALESCE(e.value::INT, 0);
    CONTINUE WHEN v_qty <= 0;
    IF public.tank_piece_code(e.item) IS NULL THEN RAISE EXCEPTION 'Unknown tank piece %', e.item; END IF;

    SELECT array_agg(id) INTO v_ids FROM (
      SELECT id FROM public.tank_units
       WHERE order_no IS NULL AND stage = 'Ready' AND item = e.item AND size_label = v_size
       ORDER BY ready_date NULLS LAST, created_at
       LIMIT v_qty
       FOR UPDATE SKIP LOCKED
    ) s;

    IF COALESCE(array_length(v_ids, 1), 0) < v_qty THEN
      RAISE EXCEPTION 'Only % free Ready % of % in stock now; % needed. Refresh and try again.',
        COALESCE(array_length(v_ids, 1), 0), e.item, v_size, v_qty;
    END IF;

    -- The stock replaces Planned pieces the order may already have
    SELECT array_agg(id) INTO v_drop FROM (
      SELECT id FROM public.tank_units
       WHERE order_no = v_order AND item = e.item AND size_label = v_size AND stage = 'Planned'
       ORDER BY created_at DESC, serial_no DESC
       LIMIT v_qty
    ) s;
    IF v_drop IS NOT NULL THEN DELETE FROM public.tank_units WHERE id = ANY (v_drop); END IF;

    PERFORM set_config('app.tank_note', 'Reserved from stock (Configurator load)', true);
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

GRANT EXECUTE ON FUNCTION public.reserve_tank_stock_for_order(TEXT, TEXT, TEXT, JSONB) TO authenticated;
