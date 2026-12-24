-- Ensure hr_attendance_overrides has a unique index on (employee_id, attendance_date)
-- so upsert({ onConflict: 'employee_id,attendance_date' }) always succeeds cleanly.
CREATE UNIQUE INDEX IF NOT EXISTS uq_hr_attendance_overrides_emp_date
  ON public.hr_attendance_overrides (employee_id, attendance_date);

NOTIFY pgrst, 'reload schema';
