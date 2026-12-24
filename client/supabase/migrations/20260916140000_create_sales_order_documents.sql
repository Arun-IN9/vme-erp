-- Create sales_order_documents table for storing order confirmation, dispatch, erection, and QC documents
CREATE TABLE IF NOT EXISTS public.sales_order_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quotation_id TEXT,
  quote_no TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  contact_person TEXT,
  phone TEXT,
  email TEXT,
  project_title TEXT,
  project_code TEXT,
  converted_ref_no TEXT,
  quoted_amount NUMERIC(15,2),

  category TEXT NOT NULL CHECK (category IN ('ORDER_CONFIRMATION', 'DISPATCH_REPORT', 'ERECTION_REPORT', 'QA_QC_REPORT', 'OTHER')),
  sub_type TEXT NOT NULL,
  title TEXT NOT NULL,
  document_ref_no TEXT,

  file_name TEXT NOT NULL,
  file_size_kb NUMERIC(10,2) DEFAULT 0,
  file_type TEXT NOT NULL DEFAULT 'pdf',
  file_data_url TEXT,

  status TEXT NOT NULL DEFAULT 'Pending Verification',
  verified_by TEXT,
  verified_at TIMESTAMPTZ,

  document_date DATE DEFAULT CURRENT_DATE,
  uploaded_by TEXT DEFAULT 'Sales Manager',
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- RLS policies
ALTER TABLE public.sales_order_documents ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow public select sales_order_documents" ON public.sales_order_documents FOR SELECT USING (true);
CREATE POLICY "Allow public insert sales_order_documents" ON public.sales_order_documents FOR INSERT WITH CHECK (true);
CREATE POLICY "Allow public update sales_order_documents" ON public.sales_order_documents FOR UPDATE USING (true);
CREATE POLICY "Allow public delete sales_order_documents" ON public.sales_order_documents FOR DELETE USING (true);
