-- Fix Manian.T department to QC Lab in vme_staff
UPDATE public.vme_staff
SET department = 'QC Lab'
WHERE emp_id IN ('00002', '2') OR (name ILIKE '%Manian%' AND (department ILIKE 'Quality' OR department IS NULL));
