-- Add punch_by column to face_attendance table to track which logged-in user recorded the attendance punch
ALTER TABLE public.face_attendance 
ADD COLUMN IF NOT EXISTS punch_by text;

-- Add index on punch_by for query performance
CREATE INDEX IF NOT EXISTS idx_face_attendance_punch_by 
ON public.face_attendance(punch_by);
