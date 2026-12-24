
-- Multi-step approval workflow: add step tracking to request tables
ALTER TABLE public.hr_leave_requests
  ADD COLUMN IF NOT EXISTS workflow_step int NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS workflow_total int NOT NULL DEFAULT 2;
ALTER TABLE public.hr_od_requests
  ADD COLUMN IF NOT EXISTS workflow_step int NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS workflow_total int NOT NULL DEFAULT 2;
ALTER TABLE public.hr_permission_requests
  ADD COLUMN IF NOT EXISTS workflow_step int NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS workflow_total int NOT NULL DEFAULT 2;

-- Approval comments / activity timeline
CREATE TABLE IF NOT EXISTS public.hr_approval_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_type text NOT NULL CHECK (request_type IN ('leave','od','permission')),
  request_id uuid NOT NULL,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  action text NOT NULL, -- 'submitted' | 'commented' | 'forwarded' | 'approved' | 'rejected'
  from_step int,
  to_step int,
  comment text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.hr_approval_comments TO authenticated;
GRANT ALL ON public.hr_approval_comments TO service_role;
ALTER TABLE public.hr_approval_comments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated can read approval comments"
  ON public.hr_approval_comments FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated can write approval comments"
  ON public.hr_approval_comments FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);
CREATE INDEX IF NOT EXISTS hr_approval_comments_req_idx
  ON public.hr_approval_comments (request_type, request_id, created_at);

-- Notifications
CREATE TABLE IF NOT EXISTS public.hr_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text,
  link text,
  read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.hr_notifications TO authenticated;
GRANT ALL ON public.hr_notifications TO service_role;
ALTER TABLE public.hr_notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own notifications"
  ON public.hr_notifications FOR SELECT TO authenticated
  USING (auth.uid() = user_id);
CREATE POLICY "Users update own notifications"
  ON public.hr_notifications FOR UPDATE TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Authenticated can insert notifications"
  ON public.hr_notifications FOR INSERT TO authenticated
  WITH CHECK (true);
CREATE INDEX IF NOT EXISTS hr_notifications_user_idx
  ON public.hr_notifications (user_id, created_at DESC);
