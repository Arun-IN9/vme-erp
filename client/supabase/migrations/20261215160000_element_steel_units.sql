-- Element steel units: one fixed unit per field, no guessing from the size of a number.
--
--   steel_data.matValues.steel_06 … steel_32, strands_*, 3mm_3ply_wire   tonnes
--   steel_data.matValues.welded_mesh_tmt                                kg
--   steel_data.totalWeightKg / total_weight_kg, mould_data.steel_kg     kg
--   mould_data.steel_weight                                             kg (every current loader)
--   mould_data.actuals.Reinforcement / Strands                          tonnes (Production Order consumption card)
--
-- The casting cost allocation (allocate_casted_element_cost_fn) summed every matValues key containing
-- "steel"/"bar"/"dia" and treated the sum as kg. The per-size values are tonnes, so steel and strand cost
-- was booked about 1000 times too low. It is rewritten here to use the rules above, and the ledger
-- entries it already posted are recalculated.

-- Safe numeric read of a JSON value ('' or text gives 0 instead of an error that would block casting)
CREATE OR REPLACE FUNCTION public.jsonb_num(p JSONB)
RETURNS NUMERIC LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN p IS NULL THEN 0
    WHEN jsonb_typeof(p) = 'number' THEN (p #>> '{}')::numeric
    WHEN jsonb_typeof(p) = 'string' AND (p #>> '{}') ~ '^\s*-?[0-9]+(\.[0-9]+)?\s*$' THEN trim(p #>> '{}')::numeric
    ELSE 0
  END;
$$;

-- Steel of an element in kg: { rebar_kg, strands_kg }. Actual consumption first, then the design schedule,
-- then declared kg totals.
CREATE OR REPLACE FUNCTION public.element_steel_kg(p_steel JSONB, p_mould JSONB, OUT rebar_kg NUMERIC, OUT strands_kg NUMERIC)
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  mv JSONB := COALESCE(p_mould->'matValues', '{}'::jsonb) || COALESCE(p_steel->'matValues', '{}'::jsonb);
  act JSONB := COALESCE(p_mould->'actuals', '{}'::jsonb);
  v_dia NUMERIC := 0;
BEGIN
  rebar_kg := 0;
  strands_kg := 0;

  -- 1. Actual consumption (tonnes)
  IF jsonb_typeof(act->'steelByDia') = 'object' THEN
    SELECT COALESCE(SUM(public.jsonb_num(v.value)), 0) * 1000 INTO v_dia FROM jsonb_each(act->'steelByDia') v;
  END IF;
  rebar_kg := CASE WHEN v_dia > 0 THEN v_dia ELSE public.jsonb_num(act->'Reinforcement') * 1000 END;
  strands_kg := public.jsonb_num(act->'Strands') * 1000;

  -- 2. Design schedule (tonnes per size; welded mesh in kg)
  IF rebar_kg <= 0 THEN
    SELECT COALESCE(SUM(public.jsonb_num(v.value)), 0) * 1000 INTO rebar_kg
    FROM jsonb_each(mv) v
    WHERE v.key IN ('steel_06','steel_08','steel_10','steel_12','steel_16','steel_20','steel_25','steel_32');
  END IF;
  IF strands_kg <= 0 THEN
    SELECT COALESCE(SUM(public.jsonb_num(v.value)), 0) * 1000 INTO strands_kg
    FROM jsonb_each(mv) v
    WHERE v.key IN ('strands_12_9','strands_15_2','strands_9_5','3mm_3ply_wire');
  END IF;

  -- 3. Declared totals (kg)
  IF rebar_kg <= 0 THEN
    rebar_kg := GREATEST(
      public.jsonb_num(p_steel->'totalWeightKg'),
      public.jsonb_num(p_steel->'total_weight_kg'),
      public.jsonb_num(p_mould->'steel_kg'),
      public.jsonb_num(p_mould->'steel_weight')
    );
  END IF;
END;
$$;

-- Raw material cost of a cast element (concrete + steel + strands), with the rates the allocation uses
CREATE OR REPLACE FUNCTION public.element_casting_material_cost(p_steel JSONB, p_mould JSONB)
RETURNS NUMERIC LANGUAGE plpgsql STABLE SET search_path = public AS $$
DECLARE
  v_volume NUMERIC;
  v_rebar NUMERIC;
  v_strands NUMERIC;
  v_concrete_rate NUMERIC;
  v_steel_rate NUMERIC;   -- per tonne
  v_strand_rate NUMERIC;  -- per tonne
BEGIN
  v_volume := COALESCE(NULLIF(public.jsonb_num(p_mould->'actuals'->'Concrete'), 0),
                       NULLIF(public.jsonb_num(p_mould->'paramValues'->'volume'), 0),
                       NULLIF(public.jsonb_num(p_mould->'volume'), 0),
                       NULLIF(public.jsonb_num(p_mould->'info'->'volume'), 0),
                       0);
  SELECT s.rebar_kg, s.strands_kg INTO v_rebar, v_strands FROM public.element_steel_kg(p_steel, p_mould) s;

  IF v_rebar <= 0 AND public.jsonb_num(p_steel->'paramValues'->'steelDensity') > 0 THEN
    v_rebar := v_volume * public.jsonb_num(p_steel->'paramValues'->'steelDensity');
  END IF;

  SELECT COALESCE(MIN(rate), 5000.00) INTO v_concrete_rate FROM public.rate_masters WHERE name ILIKE '%M40%' OR name ILIKE '%Concrete%';
  SELECT COALESCE(MIN(rate), 62000.00) INTO v_steel_rate FROM public.rate_masters WHERE category = 'Steel' AND name NOT ILIKE '%GST%' AND name NOT ILIKE '%strand%';
  SELECT COALESCE(MIN(rate), 82000.00) INTO v_strand_rate FROM public.rate_masters WHERE category = 'Steel' AND name ILIKE '%strand%' AND name NOT ILIKE '%GST%';

  RETURN ROUND(v_volume * v_concrete_rate + (v_rebar / 1000.0) * v_steel_rate + (v_strands / 1000.0) * v_strand_rate, 2);
END;
$$;

CREATE OR REPLACE FUNCTION public.allocate_casted_element_cost_fn()
RETURNS TRIGGER AS $$
DECLARE
    v_proj_id UUID;
    v_proj_cc_id UUID;
    v_fact_cc_id UUID;
    v_total_cost NUMERIC(15, 2) := 0;
BEGIN
    -- On delete or if status changed away from 'Casted', remove any allocation entries
    IF TG_OP = 'DELETE' OR (TG_OP = 'UPDATE' AND OLD.status = 'Casted' AND NEW.status != 'Casted') THEN
        DELETE FROM public.cost_ledger_entries
        WHERE (source_table = 'project_elements' OR source_table = 'project_elements_credit') AND source_id = OLD.id;
        RETURN OLD;
    END IF;

    IF NEW.status != 'Casted' THEN
        RETURN NEW;
    END IF;

    SELECT id INTO v_proj_id FROM public.project_master WHERE project_code = NEW.project_code LIMIT 1;
    IF v_proj_id IS NULL THEN
        RETURN NEW;
    END IF;

    SELECT id INTO v_proj_cc_id FROM public.cost_centre_master WHERE project_id = v_proj_id AND type = 'Site' LIMIT 1;
    IF v_proj_cc_id IS NULL THEN
        SELECT id INTO v_proj_cc_id FROM public.cost_centre_master WHERE project_id = v_proj_id LIMIT 1;
    END IF;

    SELECT id INTO v_fact_cc_id
    FROM public.cost_centre_master
    WHERE type = 'Factory' OR cost_centre_id = 'FACTORY_STOCK'
    ORDER BY created_at
    LIMIT 1;

    IF v_proj_cc_id IS NULL OR v_fact_cc_id IS NULL THEN
        RETURN NEW;
    END IF;

    v_total_cost := public.element_casting_material_cost(NEW.steel_data, NEW.mould_data);
    IF v_total_cost <= 0 THEN
        RETURN NEW;
    END IF;

    IF EXISTS (SELECT 1 FROM public.cost_ledger_entries WHERE source_table = 'project_elements' AND source_id = NEW.id AND cost_centre_id = v_proj_cc_id) THEN
        UPDATE public.cost_ledger_entries
        SET amount = v_total_cost, date = COALESCE(NEW.casted_date::date, CURRENT_DATE)
        WHERE source_table = 'project_elements' AND source_id = NEW.id AND cost_centre_id = v_proj_cc_id;
    ELSE
        INSERT INTO public.cost_ledger_entries (cost_centre_id, source_table, source_id, date, cost_category, amount, transaction_type)
        VALUES (v_proj_cc_id, 'project_elements', NEW.id, COALESCE(NEW.casted_date::date, CURRENT_DATE), 'RAW_MATERIAL', v_total_cost, 'DEBIT');
    END IF;

    IF EXISTS (SELECT 1 FROM public.cost_ledger_entries WHERE source_table = 'project_elements_credit' AND source_id = NEW.id) THEN
        UPDATE public.cost_ledger_entries
        SET amount = v_total_cost, date = COALESCE(NEW.casted_date::date, CURRENT_DATE)
        WHERE source_table = 'project_elements_credit' AND source_id = NEW.id;
    ELSE
        INSERT INTO public.cost_ledger_entries (cost_centre_id, source_table, source_id, date, cost_category, amount, transaction_type)
        VALUES (v_fact_cc_id, 'project_elements_credit', NEW.id, COALESCE(NEW.casted_date::date, CURRENT_DATE), 'RAW_MATERIAL', v_total_cost, 'CREDIT');
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Recalculate the allocation entries already posted for cast elements (amounts only; no element is touched)
DO $$
BEGIN
  IF to_regclass('public.cost_ledger_entries') IS NOT NULL AND to_regclass('public.rate_masters') IS NOT NULL THEN
    UPDATE public.cost_ledger_entries cle
    SET amount = public.element_casting_material_cost(pe.steel_data, pe.mould_data)
    FROM public.project_elements pe
    WHERE cle.source_id = pe.id
      AND cle.source_table IN ('project_elements', 'project_elements_credit')
      AND pe.status = 'Casted'
      AND public.element_casting_material_cost(pe.steel_data, pe.mould_data) > 0;
  END IF;
END $$;
