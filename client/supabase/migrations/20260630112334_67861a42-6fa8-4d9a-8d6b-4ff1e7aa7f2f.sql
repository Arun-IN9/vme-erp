
DROP POLICY IF EXISTS "Authenticated can insert notifications" ON public.hr_notifications;
CREATE POLICY "Authenticated can insert notifications"
  ON public.hr_notifications FOR INSERT TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL);
