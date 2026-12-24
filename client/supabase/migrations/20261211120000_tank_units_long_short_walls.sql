-- =============================================================================
-- Tank Division: post-tensioned walls as Long Wall / Short Wall
-- =============================================================================
-- Run after 20261211100000_tank_units_pieces.sql. Safe to run more than once.
--
-- Opposite walls of a post-tensioned tank are identical: PW-01 = PW-03 (short
-- wall) and PW-02 = PW-04 (long wall). A post-tensioned set is now
--   2 x Long Wall, 2 x Short Wall, Base Slab, Cover Slab, Manhole Cover (7 pieces)
-- Monolithic sets are unchanged: Tank Body, Cover Slab, Manhole Cover.
--
-- Existing wall pieces are converted (PW-01 / PW-03 -> Short Wall,
-- PW-02 / PW-04 -> Long Wall); their serial numbers and history are kept.
-- =============================================================================

-- 1. Convert existing wall pieces (item changes are normally refused by the rules trigger)
ALTER TABLE public.tank_units DISABLE TRIGGER trg_tank_units_rules;
ALTER TABLE public.tank_units DROP CONSTRAINT IF EXISTS tank_units_item_check;
UPDATE public.tank_units SET item = 'Short Wall' WHERE item IN ('Wall PW-01', 'Wall PW-03');
UPDATE public.tank_units SET item = 'Long Wall'  WHERE item IN ('Wall PW-02', 'Wall PW-04');
ALTER TABLE public.tank_units ENABLE TRIGGER trg_tank_units_rules;

ALTER TABLE public.tank_units ADD CONSTRAINT tank_units_item_check CHECK (item IN (
  'Tank Body', 'Long Wall', 'Short Wall', 'Base Slab', 'Cover Slab', 'Manhole Cover'));

-- 2. Pieces of a set, and how many of each per set
CREATE OR REPLACE FUNCTION public.tank_set_pieces(p_litres INTEGER) RETURNS TEXT[]
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN COALESCE(p_litres, 0) <= 12500
    THEN ARRAY['Tank Body', 'Cover Slab', 'Manhole Cover']
    ELSE ARRAY['Long Wall', 'Short Wall', 'Base Slab', 'Cover Slab', 'Manhole Cover']
  END;
$$;

CREATE OR REPLACE FUNCTION public.tank_piece_per_set(p_item TEXT, p_litres INTEGER) RETURNS INTEGER
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN NOT (p_item = ANY (public.tank_set_pieces(p_litres))) THEN 0
    WHEN p_item IN ('Long Wall', 'Short Wall') THEN 2
    ELSE 1
  END;
$$;

CREATE OR REPLACE FUNCTION public.tank_piece_code(p_item TEXT) RETURNS TEXT
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_item
    WHEN 'Tank Body'     THEN 'TB'
    WHEN 'Long Wall'     THEN 'LW'
    WHEN 'Short Wall'    THEN 'SW'
    WHEN 'Base Slab'     THEN 'BS'
    WHEN 'Cover Slab'    THEN 'CS'
    WHEN 'Manhole Cover' THEN 'MC'
  END;
$$;

-- 3. Cast for stock: N complete sets (2 long + 2 short walls each) + loose pieces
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
    v_qty := GREATEST(COALESCE(p_sets, 0), 0) * public.tank_piece_per_set(it, p_litres)
           + GREATEST(COALESCE((p_pieces ->> it)::INT, 0), 0);
    SELECT count(*) INTO v_n FROM public.create_tank_units(it, p_size_label, p_litres, v_qty, NULL, NULL, p_remarks);
    v_total := v_total + v_n;
  END LOOP;
  RETURN jsonb_build_object('pieces_created', v_total);
END;
$$;

GRANT EXECUTE ON FUNCTION public.tank_piece_per_set(TEXT, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cast_for_stock(TEXT, INTEGER, INTEGER, JSONB, TEXT) TO authenticated;
