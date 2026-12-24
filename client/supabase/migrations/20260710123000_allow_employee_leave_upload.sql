-- Allow authenticated users to upload leave attachments to hr-documents bucket
CREATE POLICY "Employees upload leave attachments"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'hr-documents'
  AND (storage.foldername(name))[1] = 'leave-attachments'
);

-- Allow authenticated users to read leave attachments in hr-documents bucket
CREATE POLICY "Employees read leave attachments"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'hr-documents'
  AND (storage.foldername(name))[1] = 'leave-attachments'
);
