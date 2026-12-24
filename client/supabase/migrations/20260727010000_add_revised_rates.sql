-- Add revised rate columns to project_rate_analysis
ALTER TABLE public.project_rate_analysis 
ADD COLUMN concrete_revised NUMERIC DEFAULT 0,
ADD COLUMN steel_revised NUMERIC DEFAULT 0,
ADD COLUMN strands_revised NUMERIC DEFAULT 0,
ADD COLUMN labour_revised NUMERIC DEFAULT 0,
ADD COLUMN hcs_labour_revised NUMERIC DEFAULT 0,
ADD COLUMN consumables_revised NUMERIC DEFAULT 0,
ADD COLUMN plant_machinery_revised NUMERIC DEFAULT 0,
ADD COLUMN hcs_machinery_revised NUMERIC DEFAULT 0;

-- Optionally, if there are existing rows, we should initialize revised to be equal to the estimate
UPDATE public.project_rate_analysis SET
concrete_revised = concrete,
steel_revised = steel,
strands_revised = strands,
labour_revised = labour,
hcs_labour_revised = hcs_labour,
consumables_revised = consumables,
plant_machinery_revised = plant_machinery,
hcs_machinery_revised = hcs_machinery;
