-- Rename the table
ALTER TABLE IF EXISTS designations RENAME TO departments;

-- Rename columns
ALTER TABLE IF EXISTS departments RENAME COLUMN designation_id TO department_id;
ALTER TABLE IF EXISTS departments RENAME COLUMN designation_name TO department_name;

-- Note: You may also need to update the employee_code table if it references designation_id
-- If employee_code has designation_id, we rename it to department_id
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'employee_code' AND column_name = 'designation_id') THEN
    ALTER TABLE employee_code RENAME COLUMN designation_id TO department_id;
  END IF;
END $$;
