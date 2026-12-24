CREATE POLICY "auth read hr buckets" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id IN ('hr-documents','payslips','employee-photos'));
CREATE POLICY "auth write hr buckets" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id IN ('hr-documents','payslips','employee-photos'));
CREATE POLICY "auth update hr buckets" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id IN ('hr-documents','payslips','employee-photos'));
CREATE POLICY "auth delete hr buckets" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id IN ('hr-documents','payslips','employee-photos'));