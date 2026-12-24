-- =============================================================================
-- Tank Division: catch-up for the piece set-up (safe on any earlier state)
-- =============================================================================
-- Fixes "function public.tank_set_pieces(integer) does not exist" when
-- 20261211100000_tank_units_pieces.sql / 20261211120000_tank_units_long_short_walls.sql
-- were not run. Creates only what the current functions need; it does not
-- replace any newer function. Safe to run more than once, and harmless if
-- those migrations were run.
-- =============================================================================

-- Pieces of one tank by size: monolithic up to 12,500 L, post-tensioned above
CREATE OR REPLACE FUNCTION public.tank_set_pieces(p_litres INTEGER) RETURNS TEXT[]
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN COALESCE(p_litres, 0) <= 12500
    THEN ARRAY['Tank Body', 'Cover Slab', 'Manhole Cover']
    ELSE ARRAY['Long Wall', 'Short Wall', 'Base Slab', 'Cover Slab', 'Manhole Cover']
  END;
$$;

-- How many of a piece one standard tank has (2 long + 2 short walls)
CREATE OR REPLACE FUNCTION public.tank_piece_per_set(p_item TEXT, p_litres INTEGER) RETURNS INTEGER
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN NOT (p_item = ANY (public.tank_set_pieces(p_litres))) THEN 0
    WHEN p_item IN ('Long Wall', 'Short Wall') THEN 2
    ELSE 1
  END;
$$;

-- Piece names allowed (old 'Tank' / 'Wall PW-0x' rows cannot be kept; tank data starts fresh)
ALTER TABLE public.tank_units DROP CONSTRAINT IF EXISTS tank_units_item_check;
DELETE FROM public.tank_units
 WHERE item NOT IN ('Tank Body', 'Long Wall', 'Short Wall', 'Base Slab', 'Cover Slab', 'Manhole Cover');
ALTER TABLE public.tank_units ADD CONSTRAINT tank_units_item_check CHECK (item IN (
  'Tank Body', 'Long Wall', 'Short Wall', 'Base Slab', 'Cover Slab', 'Manhole Cover'));

-- A piece must belong to its size (no post-tensioned walls on a monolithic size)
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

-- Old versions from the first tank migration (whole tanks + cover slabs) make
-- calls ambiguous ("function cast_for_stock(...) is not unique"): remove them.
DROP FUNCTION IF EXISTS public.cast_for_stock(TEXT, INTEGER, INTEGER, INTEGER, TEXT);
DROP FUNCTION IF EXISTS public.allocate_tank_stock(TEXT, TEXT, TEXT, INTEGER, INTEGER);

GRANT EXECUTE ON FUNCTION public.tank_set_pieces(INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tank_piece_per_set(TEXT, INTEGER) TO authenticated;
