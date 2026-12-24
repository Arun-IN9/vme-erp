-- Add site_id FK to project_master (one project = one site)
ALTER TABLE public.project_master
  ADD COLUMN IF NOT EXISTS site_id UUID REFERENCES public.site_master(id) ON DELETE SET NULL;

-- Back-fill existing rows where possible using name matching
-- Apollo Hostel Project -> Apollo site
UPDATE public.project_master pm
SET site_id = sm.id
FROM public.site_master sm
WHERE pm.site_id IS NULL
  AND sm.name ILIKE '%apollo%'
  AND (pm.project_name ILIKE '%apollo%' OR pm.project_code ILIKE '%apollo%');

-- KPR / Test Project -> KPR site
UPDATE public.project_master pm
SET site_id = sm.id
FROM public.site_master sm
WHERE pm.site_id IS NULL
  AND sm.name ILIKE '%kpr%'
  AND (
    pm.project_name ILIKE '%kpr%' OR pm.project_code ILIKE '%kpr%'
    OR pm.project_name ILIKE '%test%' OR pm.project_code ILIKE '%test%'
  );
