
CREATE POLICY "auth read ifc-models" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'ifc-models');
CREATE POLICY "auth insert ifc-models" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'ifc-models');
CREATE POLICY "auth update ifc-models" ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = 'ifc-models') WITH CHECK (bucket_id = 'ifc-models');
CREATE POLICY "auth delete ifc-models" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'ifc-models');
