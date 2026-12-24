-- Drop redundant location column from face_registration table
-- Location is dynamically resolved from employee master tables (vme_staff, subcontractor_labour, blue_collar_employees)
ALTER TABLE public.face_registration 
DROP COLUMN IF EXISTS location;
