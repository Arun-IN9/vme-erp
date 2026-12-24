-- Ensure location column exists on face_registration table for biometric-specific punch location override
ALTER TABLE public.face_registration 
ADD COLUMN IF NOT EXISTS location text;

-- Populate default location from master tables if empty
UPDATE public.face_registration fr
SET location = COALESCE(
  (SELECT vs.location FROM public.vme_staff vs WHERE vs.emp_id ILIKE fr.employee_code LIMIT 1),
  (SELECT sl.working_location FROM public.subcontractor_labour sl WHERE sl.employee_code ILIKE fr.employee_code LIMIT 1),
  (SELECT bc.location FROM public.blue_collar_employees bc WHERE bc.emp_id ILIKE fr.employee_code LIMIT 1),
  'Factory'
)
WHERE fr.location IS NULL OR fr.location = '';
