ALTER TABLE hr_employees
ADD COLUMN IF NOT EXISTS age integer,
ADD COLUMN IF NOT EXISTS father_name text,
ADD COLUMN IF NOT EXISTS marital_status text,
ADD COLUMN IF NOT EXISTS emergency_contact_name text,
ADD COLUMN IF NOT EXISTS emergency_contact_relationship text,
ADD COLUMN IF NOT EXISTS language text,
ADD COLUMN IF NOT EXISTS work_location text;

ALTER TABLE hr_salary_structures
ADD COLUMN IF NOT EXISTS gross_salary numeric DEFAULT 0;

ALTER TABLE salary_records
ADD COLUMN IF NOT EXISTS paid_days numeric DEFAULT 30,
ADD COLUMN IF NOT EXISTS lop_days numeric DEFAULT 0;
