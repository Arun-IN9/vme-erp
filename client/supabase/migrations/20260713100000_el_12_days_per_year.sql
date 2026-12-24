-- Update EL (Earned Leave) max_days_per_year from 15 to 12 (1 EL per month)
UPDATE public.hr_leave_types
SET max_days_per_year = 12
WHERE code = 'EL';
