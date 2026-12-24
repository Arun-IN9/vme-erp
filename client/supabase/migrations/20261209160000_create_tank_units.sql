-- =============================================================================
-- Tank Division: unit tracking for Tanks and Cover Slabs
-- =============================================================================
-- One row per physical piece. A Tank (base + walls) is ONE unit; a Cover Slab
-- is a separate unit. Order units and stock units live in the same table:
-- order_no IS NULL means the unit is stock.
--
-- Stages (fixed):
--   Planned -> Cast -> Ready -> (Reserved) -> Dispatched -> Delivered
--   Reserved: a Ready STOCK unit given to an order (allocate_tank_stock)
--
-- Safe to run more than once, and on a database where an earlier version of
-- this migration (with Curing / Rejected stages and QC fields) was run.
--
-- Every stage change is checked by a trigger (also for direct updates) and
-- written to tank_unit_stage_log.
--
-- Functions
--   create_tank_units(...)         create Planned units (for an order or stock)
--   cast_for_stock(...)            create stock units: N tanks and/or N cover slabs
--   ensure_order_units(...)        make an order's units match its demand;
--                                  extra units go back to stock
--   move_tank_stage(...)           move units to the next stage (checked)
--   allocate_tank_stock(...)       give the oldest Ready stock to an order
--   unallocate_tank_units(...)     undo an allocation (Reserved -> Ready stock)
--   tank_stock_summary (view)      counts per size and item, with min / target
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. Tables
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tank_units (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    serial_no         TEXT NOT NULL UNIQUE,                 -- TK-25KL-0001 / CS-25KL-0001
    item              TEXT NOT NULL CHECK (item IN ('Tank', 'Cover Slab')),
    size_label        TEXT NOT NULL,                         -- e.g. '25 KL'
    capacity_litres   INTEGER NOT NULL CHECK (capacity_litres > 0),
    stage             TEXT NOT NULL DEFAULT 'Planned'
                      CHECK (stage IN ('Planned', 'Cast', 'Ready', 'Reserved', 'Dispatched', 'Delivered')),
    order_no          TEXT,                                  -- NULL = stock
    customer_name     TEXT,
    cast_date         DATE,
    ready_date        DATE,                                  -- ready to dispatch
    yard_location     TEXT,
    dc_no             TEXT,                                  -- delivery challan
    dispatched_at     TIMESTAMPTZ,
    delivered_at      TIMESTAMPTZ,
    remarks           TEXT,
    created_by        UUID,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT tank_units_reserved_needs_order   CHECK (stage <> 'Reserved'   OR order_no IS NOT NULL),
    CONSTRAINT tank_units_dispatch_needs_order   CHECK (stage NOT IN ('Dispatched', 'Delivered') OR order_no IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_tank_units_order ON public.tank_units(order_no);
CREATE INDEX IF NOT EXISTS idx_tank_units_size_item_stage ON public.tank_units(size_label, item, stage);

CREATE TABLE IF NOT EXISTS public.tank_unit_stage_log (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    unit_id     UUID NOT NULL REFERENCES public.tank_units(id) ON DELETE CASCADE,
    from_stage  TEXT,
    to_stage    TEXT NOT NULL,
    order_no    TEXT,
    note        TEXT,
    changed_by  UUID,
    changed_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tank_unit_stage_log_unit ON public.tank_unit_stage_log(unit_id, changed_at);

-- Minimum / target stock per standard size and item
CREATE TABLE IF NOT EXISTS public.tank_stock_plan (
    size_label       TEXT NOT NULL,
    item             TEXT NOT NULL CHECK (item IN ('Tank', 'Cover Slab')),
    capacity_litres  INTEGER NOT NULL CHECK (capacity_litres > 0),
    min_qty          INTEGER NOT NULL DEFAULT 0 CHECK (min_qty >= 0),
    target_qty       INTEGER NOT NULL DEFAULT 0 CHECK (target_qty >= 0),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (size_label, item),
    CONSTRAINT tank_stock_plan_target_ge_min CHECK (target_qty >= min_qty)
);

-- Upgrade from the earlier version (Curing / Rejected stages, QC fields)
DROP TRIGGER IF EXISTS trg_tank_units_rules ON public.tank_units;
DROP TRIGGER IF EXISTS trg_tank_units_log ON public.tank_units;
DROP FUNCTION IF EXISTS public.move_tank_stage(UUID[], TEXT, TEXT, TEXT, TEXT, TEXT);
ALTER TABLE public.tank_units DROP CONSTRAINT IF EXISTS tank_units_stage_check;
UPDATE public.tank_units SET stage = 'Cast'    WHERE stage = 'Curing';
UPDATE public.tank_units SET stage = 'Planned', cast_date = NULL WHERE stage = 'Rejected';
ALTER TABLE public.tank_units ADD CONSTRAINT tank_units_stage_check
  CHECK (stage IN ('Planned', 'Cast', 'Ready', 'Reserved', 'Dispatched', 'Delivered'));
ALTER TABLE public.tank_units DROP COLUMN IF EXISTS qc_status;
ALTER TABLE public.tank_units DROP COLUMN IF EXISTS rejected_reason;
ALTER TABLE public.tank_stock_plan DROP COLUMN IF EXISTS curing_days;

-- Access (same pattern as the rest of the app: signed-in users)
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tank_units, public.tank_unit_stage_log, public.tank_stock_plan TO authenticated;
GRANT ALL ON public.tank_units, public.tank_unit_stage_log, public.tank_stock_plan TO service_role;
ALTER TABLE public.tank_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tank_unit_stage_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tank_stock_plan ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated manage tank_units" ON public.tank_units;
CREATE POLICY "Authenticated manage tank_units" ON public.tank_units FOR ALL TO authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Authenticated read tank_unit_stage_log" ON public.tank_unit_stage_log;
CREATE POLICY "Authenticated read tank_unit_stage_log" ON public.tank_unit_stage_log FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Authenticated insert tank_unit_stage_log" ON public.tank_unit_stage_log;
CREATE POLICY "Authenticated insert tank_unit_stage_log" ON public.tank_unit_stage_log FOR INSERT TO authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "Authenticated manage tank_stock_plan" ON public.tank_stock_plan;
CREATE POLICY "Authenticated manage tank_stock_plan" ON public.tank_stock_plan FOR ALL TO authenticated USING (true) WITH CHECK (true);


-- -----------------------------------------------------------------------------
-- 2. Stage rules (checked on every insert / update, then logged)
-- -----------------------------------------------------------------------------
-- Allowed moves. Each forward move has its undo one step back.
CREATE OR REPLACE FUNCTION public.tank_stage_move_allowed(p_from TEXT, p_to TEXT) RETURNS BOOLEAN
LANGUAGE sql IMMUTABLE AS $$
  SELECT p_from = p_to OR (p_from, p_to) IN (
    ('Planned',    'Cast'),
    ('Cast',       'Planned'),
    ('Cast',       'Ready'),
    ('Ready',      'Cast'),
    ('Ready',      'Reserved'),
    ('Reserved',   'Ready'),
    ('Ready',      'Dispatched'),
    ('Reserved',   'Dispatched'),
    ('Dispatched', 'Ready'),       -- dispatch cancelled / returned
    ('Dispatched', 'Delivered'),
    ('Delivered',  'Dispatched')   -- delivery confirmed by mistake
  );
$$;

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
    IF NEW.stage = 'Ready' THEN
      NEW.ready_date := COALESCE(NEW.ready_date, CURRENT_DATE);
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.item IS DISTINCT FROM OLD.item OR NEW.size_label IS DISTINCT FROM OLD.size_label
     OR NEW.capacity_litres IS DISTINCT FROM OLD.capacity_litres OR NEW.serial_no IS DISTINCT FROM OLD.serial_no THEN
    RAISE EXCEPTION 'Unit %: item, size and serial number cannot be changed.', OLD.serial_no;
  END IF;

  IF NOT public.tank_stage_move_allowed(OLD.stage, NEW.stage) THEN
    RAISE EXCEPTION 'Unit %: cannot move from % to %.', OLD.serial_no, OLD.stage, NEW.stage;
  END IF;

  IF OLD.stage IN ('Dispatched', 'Delivered') AND NEW.order_no IS DISTINCT FROM OLD.order_no THEN
    RAISE EXCEPTION 'Unit % is % and cannot be moved to another order.', OLD.serial_no, OLD.stage;
  END IF;

  IF NEW.stage IS DISTINCT FROM OLD.stage THEN
    CASE NEW.stage
      WHEN 'Cast' THEN
        NEW.cast_date := COALESCE(NEW.cast_date, CURRENT_DATE);
        NEW.ready_date := NULL;
      WHEN 'Planned' THEN
        NEW.cast_date := NULL;
      WHEN 'Ready' THEN
        NEW.ready_date := COALESCE(NEW.ready_date, CURRENT_DATE);
        IF OLD.stage = 'Dispatched' THEN
          NEW.dispatched_at := NULL;
          NEW.dc_no := NULL;
        END IF;
      WHEN 'Dispatched' THEN
        NEW.dispatched_at := COALESCE(NEW.dispatched_at, now());
        NEW.delivered_at  := NULL;
      WHEN 'Delivered' THEN
        NEW.delivered_at := COALESCE(NEW.delivered_at, now());
      ELSE NULL;
    END CASE;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_tank_units_rules ON public.tank_units;
CREATE TRIGGER trg_tank_units_rules
BEFORE INSERT OR UPDATE ON public.tank_units
FOR EACH ROW EXECUTE FUNCTION public.trg_tank_units_rules();

CREATE OR REPLACE FUNCTION public.trg_tank_units_log() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.stage IS DISTINCT FROM OLD.stage OR NEW.order_no IS DISTINCT FROM OLD.order_no THEN
    INSERT INTO public.tank_unit_stage_log (unit_id, from_stage, to_stage, order_no, note, changed_by)
    VALUES (NEW.id, CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE OLD.stage END, NEW.stage, NEW.order_no,
            NULLIF(current_setting('app.tank_note', true), ''), auth.uid());
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_tank_units_log ON public.tank_units;
CREATE TRIGGER trg_tank_units_log
AFTER INSERT OR UPDATE ON public.tank_units
FOR EACH ROW EXECUTE FUNCTION public.trg_tank_units_log();


-- -----------------------------------------------------------------------------
-- 3. Creating units
-- -----------------------------------------------------------------------------
-- '25 KL' / 25000 -> '25KL', '10.5 KL' / 10500 -> '10.5KL'
CREATE OR REPLACE FUNCTION public.tank_size_code(p_litres INTEGER) RETURNS TEXT
LANGUAGE sql IMMUTABLE AS $$
  SELECT rtrim(rtrim((p_litres / 1000.0)::NUMERIC(12, 3)::TEXT, '0'), '.') || 'KL';
$$;

-- Next serial for an item and size: TK-25KL-0001, CS-25KL-0001, ...
CREATE OR REPLACE FUNCTION public.next_tank_serial(p_item TEXT, p_litres INTEGER) RETURNS TEXT
LANGUAGE plpgsql AS $$
DECLARE
  v_prefix TEXT := (CASE WHEN p_item = 'Tank' THEN 'TK' ELSE 'CS' END) || '-' || public.tank_size_code(p_litres) || '-';
  v_max INT;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('tank_serial_' || v_prefix));
  SELECT COALESCE(MAX((substring(serial_no FROM length(v_prefix) + 1))::INT), 0)
    INTO v_max
    FROM public.tank_units
   WHERE serial_no LIKE v_prefix || '%'
     AND substring(serial_no FROM length(v_prefix) + 1) ~ '^\d+$';
  RETURN v_prefix || lpad((v_max + 1)::TEXT, 4, '0');
END;
$$;

-- Creates p_qty Planned units (order_no NULL = stock). Returns the new ids.
CREATE OR REPLACE FUNCTION public.create_tank_units(
  p_item TEXT, p_size_label TEXT, p_litres INTEGER, p_qty INTEGER,
  p_order_no TEXT DEFAULT NULL, p_customer TEXT DEFAULT NULL, p_remarks TEXT DEFAULT NULL
) RETURNS SETOF UUID LANGUAGE plpgsql AS $$
DECLARE
  i INT;
  v_id UUID;
BEGIN
  IF p_item NOT IN ('Tank', 'Cover Slab') THEN RAISE EXCEPTION 'Item must be Tank or Cover Slab'; END IF;
  IF COALESCE(trim(p_size_label), '') = '' OR COALESCE(p_litres, 0) <= 0 THEN RAISE EXCEPTION 'Size is required'; END IF;
  IF COALESCE(p_qty, 0) <= 0 THEN RETURN; END IF;
  IF p_qty > 500 THEN RAISE EXCEPTION 'At most 500 units at a time'; END IF;

  FOR i IN 1..p_qty LOOP
    INSERT INTO public.tank_units (serial_no, item, size_label, capacity_litres, order_no, customer_name, remarks)
    VALUES (public.next_tank_serial(p_item, p_litres), p_item, trim(p_size_label), p_litres,
            NULLIF(trim(p_order_no), ''), NULLIF(trim(p_customer), ''), p_remarks)
    RETURNING id INTO v_id;
    RETURN NEXT v_id;
  END LOOP;
END;
$$;

-- Cast for stock: N tanks and N cover slabs (either can be 0)
CREATE OR REPLACE FUNCTION public.cast_for_stock(
  p_size_label TEXT, p_litres INTEGER, p_tanks INTEGER, p_covers INTEGER, p_remarks TEXT DEFAULT NULL
) RETURNS JSONB LANGUAGE plpgsql AS $$
DECLARE
  n_t INT; n_c INT;
BEGIN
  SELECT count(*) INTO n_t FROM public.create_tank_units('Tank', p_size_label, p_litres, p_tanks, NULL, NULL, p_remarks);
  SELECT count(*) INTO n_c FROM public.create_tank_units('Cover Slab', p_size_label, p_litres, p_covers, NULL, NULL, p_remarks);
  RETURN jsonb_build_object('tanks_created', n_t, 'covers_created', n_c);
END;
$$;

-- Makes an order's units match its demand. p_demand:
--   [{"size_label":"25 KL","capacity_litres":25000,"tanks":3,"covers":3}, ...]
-- Missing units are created as Planned. Extra units (size or quantity reduced,
-- order cancelled = empty demand) go back to stock, the most advanced ones are
-- kept on the order; dispatched / delivered units are never taken back.
CREATE OR REPLACE FUNCTION public.ensure_order_units(p_order_no TEXT, p_customer TEXT, p_demand JSONB)
RETURNS JSONB LANGUAGE plpgsql AS $$
DECLARE
  v_order TEXT := NULLIF(trim(p_order_no), '');
  d RECORD;
  it TEXT;
  v_want INT;
  v_have INT;
  v_created INT := 0;
  v_released INT := 0;
  v_ids UUID[];
BEGIN
  IF v_order IS NULL THEN RAISE EXCEPTION 'Order number is required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('tank_order_' || v_order));

  -- Demand per size and item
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

  -- Release extras (per size and item present on the order)
  FOR d IN SELECT DISTINCT size_label, item FROM public.tank_units WHERE order_no = v_order LOOP
    SELECT COALESCE(sum(qty), 0)::INT INTO v_want FROM _tank_demand WHERE size_label = d.size_label AND item = d.item;
    SELECT count(*) INTO v_have FROM public.tank_units
     WHERE order_no = v_order AND size_label = d.size_label AND item = d.item;
    IF v_have > v_want THEN
      -- keep the most advanced units on the order; release the least advanced first
      SELECT array_agg(id) INTO v_ids FROM (
        SELECT id FROM public.tank_units
         WHERE order_no = v_order AND size_label = d.size_label AND item = d.item
           AND stage IN ('Planned', 'Cast', 'Ready', 'Reserved')
         ORDER BY CASE stage WHEN 'Planned' THEN 1 WHEN 'Cast' THEN 2 WHEN 'Ready' THEN 3 ELSE 4 END,
                  created_at DESC
         LIMIT v_have - v_want
      ) s;
      IF v_ids IS NOT NULL THEN
        PERFORM set_config('app.tank_note', 'Released to stock: order ' || v_order || ' reduced', true);
        UPDATE public.tank_units
           SET order_no = NULL, customer_name = NULL,
               stage = CASE WHEN stage = 'Reserved' THEN 'Ready' ELSE stage END
         WHERE id = ANY (v_ids);
        PERFORM set_config('app.tank_note', '', true);
        v_released := v_released + array_length(v_ids, 1);
      END IF;
    END IF;
  END LOOP;

  -- Keep the customer name current on the order's open units
  IF NULLIF(trim(p_customer), '') IS NOT NULL THEN
    UPDATE public.tank_units SET customer_name = trim(p_customer)
     WHERE order_no = v_order AND customer_name IS DISTINCT FROM trim(p_customer);
  END IF;

  RETURN jsonb_build_object('created', v_created, 'released_to_stock', v_released);
END;
$$;


-- -----------------------------------------------------------------------------
-- 4. Moving stages, allocating stock
-- -----------------------------------------------------------------------------
-- Moves units to a stage. Optional: note, delivery challan no, yard location.
CREATE OR REPLACE FUNCTION public.move_tank_stage(
  p_unit_ids UUID[], p_stage TEXT, p_note TEXT DEFAULT NULL,
  p_dc_no TEXT DEFAULT NULL, p_yard_location TEXT DEFAULT NULL
) RETURNS INTEGER LANGUAGE plpgsql AS $$
DECLARE
  n INT;
BEGIN
  IF p_stage = 'Reserved' THEN
    RAISE EXCEPTION 'Use allocate_tank_stock to reserve stock for an order.';
  END IF;
  PERFORM set_config('app.tank_note', COALESCE(p_note, ''), true);
  UPDATE public.tank_units
     SET stage           = p_stage,
         dc_no           = CASE WHEN p_stage = 'Dispatched' THEN COALESCE(NULLIF(trim(p_dc_no), ''), dc_no) ELSE dc_no END,
         yard_location   = COALESCE(NULLIF(trim(p_yard_location), ''), yard_location)
   WHERE id = ANY (p_unit_ids);
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM set_config('app.tank_note', '', true);
  RETURN n;
END;
$$;

-- Gives the oldest Ready stock units of a size to an order (Ready -> Reserved).
-- Fails without changing anything if there is not enough Ready stock.
CREATE OR REPLACE FUNCTION public.allocate_tank_stock(
  p_order_no TEXT, p_customer TEXT, p_size_label TEXT, p_tanks INTEGER, p_covers INTEGER
) RETURNS JSONB LANGUAGE plpgsql AS $$
DECLARE
  v_order TEXT := NULLIF(trim(p_order_no), '');
  it TEXT;
  v_qty INT;
  v_ids UUID[];
  v_out JSONB := '{}'::JSONB;
BEGIN
  IF v_order IS NULL THEN RAISE EXCEPTION 'Order number is required'; END IF;

  FOREACH it IN ARRAY ARRAY['Tank', 'Cover Slab'] LOOP
    v_qty := CASE WHEN it = 'Tank' THEN COALESCE(p_tanks, 0) ELSE COALESCE(p_covers, 0) END;
    CONTINUE WHEN v_qty <= 0;

    SELECT array_agg(id) INTO v_ids FROM (
      SELECT id FROM public.tank_units
       WHERE order_no IS NULL AND stage = 'Ready' AND item = it AND size_label = trim(p_size_label)
       ORDER BY ready_date NULLS LAST, created_at
       LIMIT v_qty
       FOR UPDATE SKIP LOCKED
    ) s;

    IF COALESCE(array_length(v_ids, 1), 0) < v_qty THEN
      RAISE EXCEPTION 'Only % Ready % in stock for %; % requested.',
        COALESCE(array_length(v_ids, 1), 0), lower(it) || 's', p_size_label, v_qty;
    END IF;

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

-- Undo an allocation: Reserved -> Ready stock
CREATE OR REPLACE FUNCTION public.unallocate_tank_units(p_unit_ids UUID[]) RETURNS INTEGER
LANGUAGE plpgsql AS $$
DECLARE
  n INT;
BEGIN
  IF EXISTS (SELECT 1 FROM public.tank_units WHERE id = ANY (p_unit_ids) AND stage <> 'Reserved') THEN
    RAISE EXCEPTION 'Only Reserved units can be returned to stock.';
  END IF;
  PERFORM set_config('app.tank_note', 'Returned to stock', true);
  UPDATE public.tank_units SET order_no = NULL, customer_name = NULL, stage = 'Ready' WHERE id = ANY (p_unit_ids);
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM set_config('app.tank_note', '', true);
  RETURN n;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_tank_units(TEXT, TEXT, INTEGER, INTEGER, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cast_for_stock(TEXT, INTEGER, INTEGER, INTEGER, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_order_units(TEXT, TEXT, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.move_tank_stage(UUID[], TEXT, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.allocate_tank_stock(TEXT, TEXT, TEXT, INTEGER, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.unallocate_tank_units(UUID[]) TO authenticated;


-- -----------------------------------------------------------------------------
-- 5. Stock summary per size and item
-- -----------------------------------------------------------------------------
DROP VIEW IF EXISTS public.tank_stock_summary;
CREATE VIEW public.tank_stock_summary
WITH (security_invoker = on) AS
WITH keys AS (
  SELECT size_label, item, max(capacity_litres) AS capacity_litres FROM public.tank_units GROUP BY size_label, item
  UNION
  SELECT size_label, item, capacity_litres FROM public.tank_stock_plan
), counts AS (
  SELECT size_label, item,
         count(*) FILTER (WHERE stage = 'Planned')                                  AS planned,
         count(*) FILTER (WHERE stage = 'Cast')                                     AS in_production,
         count(*) FILTER (WHERE stage = 'Ready' AND order_no IS NULL)               AS ready_free,
         count(*) FILTER (WHERE stage = 'Ready' AND order_no IS NOT NULL)           AS ready_for_orders,
         count(*) FILTER (WHERE stage = 'Reserved')                                 AS reserved,
         count(*) FILTER (WHERE stage IN ('Planned', 'Cast') AND order_no IS NULL)  AS stock_in_pipeline,
         count(*) FILTER (WHERE stage = 'Dispatched')                               AS dispatched,
         count(*) FILTER (WHERE stage = 'Delivered')                                AS delivered
    FROM public.tank_units
   GROUP BY size_label, item
)
SELECT
  k.size_label,
  k.item,
  max(k.capacity_litres)                       AS capacity_litres,
  COALESCE(max(c.planned), 0)                  AS planned,
  COALESCE(max(c.in_production), 0)            AS in_production,
  COALESCE(max(c.ready_free), 0)               AS ready_free,
  COALESCE(max(c.ready_for_orders), 0)         AS ready_for_orders,
  COALESCE(max(c.reserved), 0)                 AS reserved,
  COALESCE(max(c.stock_in_pipeline), 0)        AS stock_in_pipeline,
  COALESCE(max(c.dispatched), 0)               AS dispatched,
  COALESCE(max(c.delivered), 0)                AS delivered,
  COALESCE(max(p.min_qty), 0)                  AS min_qty,
  COALESCE(max(p.target_qty), 0)               AS target_qty,
  -- how many more to cast to reach target, counting free Ready stock and stock already in production
  GREATEST(COALESCE(max(p.target_qty), 0) - COALESCE(max(c.ready_free), 0) - COALESCE(max(c.stock_in_pipeline), 0), 0) AS to_cast_for_target,
  (COALESCE(max(c.ready_free), 0) < COALESCE(max(p.min_qty), 0)) AS below_min
FROM keys k
LEFT JOIN counts c ON c.size_label = k.size_label AND c.item = k.item
LEFT JOIN public.tank_stock_plan p ON p.size_label = k.size_label AND p.item = k.item
GROUP BY k.size_label, k.item;

GRANT SELECT ON public.tank_stock_summary TO authenticated;
