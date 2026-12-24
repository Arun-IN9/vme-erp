-- Create historical rate revisions table for projects
CREATE TABLE IF NOT EXISTS public.project_rate_revisions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID REFERENCES public.project_master(id) ON DELETE CASCADE,
    element_name TEXT NOT NULL,
    concrete_revised NUMERIC,
    steel_revised NUMERIC,
    strands_revised NUMERIC,
    labour_revised NUMERIC,
    hcs_labour_revised NUMERIC,
    consumables_revised NUMERIC,
    plant_machinery_revised NUMERIC,
    hcs_machinery_revised NUMERIC,
    margin_revised NUMERIC,
    additional_costs JSONB,
    effective_date TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.project_rate_revisions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow authenticated read project_rate_revisions" ON public.project_rate_revisions FOR SELECT TO authenticated USING (true);
CREATE POLICY "Allow authenticated write project_rate_revisions" ON public.project_rate_revisions FOR ALL TO authenticated USING (true);

-- Create trigger function
CREATE OR REPLACE FUNCTION public.log_project_rate_revisions()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO public.project_rate_revisions (
        project_id, element_name,
        concrete_revised, steel_revised, strands_revised,
        labour_revised, hcs_labour_revised, consumables_revised,
        plant_machinery_revised, hcs_machinery_revised,
        margin_revised, additional_costs,
        effective_date
    ) VALUES (
        NEW.project_id, NEW.element_name,
        NEW.concrete_revised, NEW.steel_revised, NEW.strands_revised,
        NEW.labour_revised, NEW.hcs_labour_revised, NEW.consumables_revised,
        NEW.plant_machinery_revised, NEW.hcs_machinery_revised,
        NEW.margin_revised, NEW.additional_costs,
        now()
    );
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS log_project_rate_revisions_trigger ON public.project_rate_analysis;
CREATE TRIGGER log_project_rate_revisions_trigger
AFTER UPDATE ON public.project_rate_analysis
FOR EACH ROW
WHEN (
    OLD.concrete_revised IS DISTINCT FROM NEW.concrete_revised OR
    OLD.steel_revised IS DISTINCT FROM NEW.steel_revised OR
    OLD.strands_revised IS DISTINCT FROM NEW.strands_revised OR
    OLD.margin_revised IS DISTINCT FROM NEW.margin_revised OR
    OLD.additional_costs IS DISTINCT FROM NEW.additional_costs OR
    OLD.labour_revised IS DISTINCT FROM NEW.labour_revised OR
    OLD.hcs_labour_revised IS DISTINCT FROM NEW.hcs_labour_revised OR
    OLD.consumables_revised IS DISTINCT FROM NEW.consumables_revised OR
    OLD.plant_machinery_revised IS DISTINCT FROM NEW.plant_machinery_revised OR
    OLD.hcs_machinery_revised IS DISTINCT FROM NEW.hcs_machinery_revised
)
EXECUTE FUNCTION public.log_project_rate_revisions();

DROP TRIGGER IF EXISTS log_project_rate_revisions_insert_trigger ON public.project_rate_analysis;
CREATE TRIGGER log_project_rate_revisions_insert_trigger
AFTER INSERT ON public.project_rate_analysis
FOR EACH ROW
WHEN (
    NEW.concrete_revised IS NOT NULL
)
EXECUTE FUNCTION public.log_project_rate_revisions();

-- Backfill existing project_rate_analysis rows that have a revised value
INSERT INTO public.project_rate_revisions (
    project_id, element_name,
    concrete_revised, steel_revised, strands_revised,
    labour_revised, hcs_labour_revised, consumables_revised,
    plant_machinery_revised, hcs_machinery_revised,
    margin_revised, additional_costs,
    effective_date
)
SELECT 
    project_id, element_name,
    concrete_revised, steel_revised, strands_revised,
    labour_revised, hcs_labour_revised, consumables_revised,
    plant_machinery_revised, hcs_machinery_revised,
    margin_revised, additional_costs,
    '2000-01-01'::TIMESTAMPTZ
FROM public.project_rate_analysis
WHERE concrete_revised IS NOT NULL OR steel_revised IS NOT NULL;
