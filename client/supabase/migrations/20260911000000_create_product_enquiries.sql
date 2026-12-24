-- Migration: Create product_enquiries table for Customer RFQs and Quotations
CREATE TABLE IF NOT EXISTS public.product_enquiries (
  id TEXT PRIMARY KEY,
  enquiry_no TEXT NOT NULL,
  quote_no TEXT,
  enquiry_date DATE NOT NULL DEFAULT CURRENT_DATE,
  quotation_type TEXT DEFAULT 'EX_FACTORY',
  customer_name TEXT NOT NULL,
  address_line1 TEXT,
  address_line2 TEXT,
  city TEXT,
  pincode TEXT,
  state TEXT DEFAULT 'Tamil Nadu',
  contact_salutation TEXT DEFAULT 'Mr.',
  contact_person TEXT,
  mobile TEXT,
  email TEXT,
  landline TEXT,
  project_name TEXT,
  site_location TEXT,
  product_categories JSONB DEFAULT '[]'::jsonb,
  items_requested JSONB DEFAULT '[]'::jsonb,
  sub_total NUMERIC DEFAULT 0,
  transport_charges NUMERIC DEFAULT 0,
  gst_amount NUMERIC DEFAULT 0,
  grand_total NUMERIC DEFAULT 0,
  estimated_value NUMERIC DEFAULT 0,
  target_delivery_date TEXT,
  source TEXT DEFAULT 'Direct Client',
  priority TEXT DEFAULT 'Medium',
  status TEXT DEFAULT 'New',
  assigned_to TEXT DEFAULT 'Sales Team',
  notes TEXT,
  gst_no TEXT DEFAULT '33AATFV6546M1ZB',
  validity TEXT DEFAULT '21 Working Days',
  delivery_terms TEXT DEFAULT '25 Working Days from the release of work order along with advance',
  concrete_grade TEXT DEFAULT 'Concrete – M40 to M60 Grade (High durability watertight mix)',
  steel_grade TEXT DEFAULT 'Steel – Fe500 / Fe550 Grade thermo-mechanically treated rebar',
  payment_advance TEXT DEFAULT 'a. 75% advance along with work order.',
  payment_balance TEXT DEFAULT 'b. Balance 25% amount to be released on the readiness of goods.',
  scope_of_work JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Ensure grand_total and quotation_type columns exist if table was created previously without them
ALTER TABLE public.product_enquiries ADD COLUMN IF NOT EXISTS grand_total NUMERIC DEFAULT 0;
ALTER TABLE public.product_enquiries ADD COLUMN IF NOT EXISTS quotation_type TEXT DEFAULT 'EX_FACTORY';

-- Enable Row Level Security (RLS)
ALTER TABLE public.product_enquiries ENABLE ROW LEVEL SECURITY;

-- Allow read/write access for all ERP users (anon & authenticated)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'product_enquiries' AND policyname = 'Allow all access to product_enquiries'
  ) THEN
    CREATE POLICY "Allow all access to product_enquiries"
      ON public.product_enquiries
      FOR ALL
      TO public, anon, authenticated
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;

-- Indexes for fast querying
CREATE INDEX IF NOT EXISTS idx_product_enquiries_date ON public.product_enquiries(enquiry_date DESC);
CREATE INDEX IF NOT EXISTS idx_product_enquiries_status ON public.product_enquiries(status);
CREATE INDEX IF NOT EXISTS idx_product_enquiries_enq_no ON public.product_enquiries(enquiry_no);

-- Seed Initial Product Enquiries (Thivagar ₹4,76,130 & In9Plus ₹2,10,630)
INSERT INTO public.product_enquiries (
  id,
  enquiry_no,
  quote_no,
  enquiry_date,
  customer_name,
  address_line1,
  address_line2,
  city,
  pincode,
  state,
  contact_salutation,
  contact_person,
  mobile,
  email,
  landline,
  project_name,
  site_location,
  product_categories,
  items_requested,
  sub_total,
  transport_charges,
  gst_amount,
  grand_total,
  estimated_value,
  target_delivery_date,
  source,
  priority,
  status,
  assigned_to,
  notes,
  gst_no,
  validity,
  delivery_terms,
  concrete_grade,
  steel_grade,
  payment_advance,
  payment_balance,
  scope_of_work,
  created_at,
  updated_at
) VALUES 
(
  'enq-2026-001',
  'ENQ-2026-001',
  'QUO/26-27/00229/1',
  '2026-09-08',
  'Thivagar',
  '7928 Texas Ave',
  '',
  'Miami',
  '35094',
  'Tamil Nadu',
  'Mr.',
  'THIVAGAR',
  '7373132093',
  'thivagar151999@gmail.com',
  '',
  'Easzz',
  'Chennai',
  '["Tanks"]'::jsonb,
  '[{"product_id":"prod-tk-10-5kl","product_name":"10,500 Litre Precast Water Tank (10.5 KL)","category":"Tanks","tank_capacity":"10.5 KL","capacity_litres":10500,"description":"10500 Ltrs/Water Tank/Rectangular/Heavy Duty/With Cover\n10.5 KL Tank size LX W X H = 3 m X 1.8 m X 2 m ( Inner size )","hsn_sac":"68109100","qty":1,"unit":"Litres","dimensions":"3 m X 1.8 m X 2 m ( Inner size )","rate_per_unit":17,"taxable_amount":178500,"target_rate":17},{"product_id":"prod-tk-15kl","product_name":"15,000 Litre Precast Water Tank (15 KL)","category":"Tanks","tank_capacity":"15 KL","capacity_litres":15000,"description":"15000 Ltrs/Water Tank/Rectangular/Heavy Duty/With Cover\n15 KL Tank size LX W X H = 3 m X 2.5 m X 2 m ( Inner size )","hsn_sac":"68109100","qty":1,"unit":"Litres","dimensions":"3 m X 2.5 m X 2 m ( Inner size )","rate_per_unit":15,"taxable_amount":225000,"target_rate":15}]'::jsonb,
  403500,
  0,
  72630,
  476130,
  476130,
  '2026-10-08',
  'Direct Client',
  'High',
  'Client Approved',
  'Sales Team',
  'Client confirmed quotation for 10.5KL and 15KL Water Tanks.',
  '33AATFV6546M1ZB',
  '21 Working Days',
  '25 Working Days from the release of work order along with advance',
  'Concrete – M40 to M60 Grade (High durability watertight mix)',
  'Steel – Fe500 / Fe550 Grade thermo-mechanically treated rebar',
  'a. 75% advance along with work order.',
  'b. Balance 25% amount to be released on the readiness of goods.',
  '[{"item":"Design of all standard products, which are in the list of VME Products Brochure","inclusion":true,"exclusion":false},{"item":"Transportation from VME factory to the designated site","inclusion":false,"exclusion":true},{"item":"Erection of the Tank at site – supervisor","inclusion":false,"exclusion":true},{"item":"Required crane, tools and tackles for unloading the Tank at site","inclusion":false,"exclusion":true},{"item":"Choice of trailer that can move inside the site to be chosen by the client","inclusion":false,"exclusion":true},{"item":"Necessary safety harness for unloading the Tank at site.","inclusion":false,"exclusion":true},{"item":"Power supply for using power tools, necessary lighting arrangements or for any other purpose while erection of the Tank","inclusion":false,"exclusion":true},{"item":"Excavation of the pits","inclusion":false,"exclusion":true},{"item":"Dewatering","inclusion":false,"exclusion":true},{"item":"Base preparation to proper level and PCC/Quarry dust","inclusion":false,"exclusion":true}]'::jsonb,
  '2026-09-08 10:00:00+00',
  '2026-09-08 10:00:00+00'
),
(
  'enq-2026-002',
  'ENQ-2026-002',
  'QUO/26-27/00230/1',
  '2026-09-08',
  'In9Plus',
  'Adambakkam',
  '',
  'Chennai',
  '600054',
  'Tamil Nadu',
  'Mr.',
  'Davis',
  '7871854533',
  'thivagar151999@gmail.com',
  '',
  'Sample Project',
  'Adambakkam',
  '["Tanks"]'::jsonb,
  '[{"product_id":"prod-tk-10-5kl","product_name":"10,500 Litre Precast Water Tank (10.5 KL)","category":"Tanks","tank_capacity":"10.5 KL","capacity_litres":10500,"description":"10500 Ltrs/Water Tank/Rectangular/Heavy Duty/With Cover\n10.5 KL Tank size LX W X H = 3 m X 1.8 m X 2 m ( Inner size )","hsn_sac":"68109100","qty":1,"unit":"Litres","dimensions":"3 m X 1.8 m X 2 m ( Inner size )","rate_per_unit":17,"taxable_amount":178500,"target_rate":17}]'::jsonb,
  178500,
  0,
  32130,
  210630,
  210630,
  '2026-10-08',
  'Direct Client',
  'Medium',
  'Quotation Prepared',
  'Sales Team',
  'Sample project quotation for 10.5KL rectangular tank.',
  '33AATFV6546M1ZB',
  '21 Working Days',
  '25 Working Days from the release of work order along with advance',
  'Concrete – M40 to M60 Grade (High durability watertight mix)',
  'Steel – Fe500 / Fe550 Grade thermo-mechanically treated rebar',
  'a. 75% advance along with work order.',
  'b. Balance 25% amount to be released on the readiness of goods.',
  '[{"item":"Design of all standard products, which are in the list of VME Products Brochure","inclusion":true,"exclusion":false},{"item":"Transportation from VME factory to the designated site","inclusion":false,"exclusion":true},{"item":"Erection of the Tank at site – supervisor","inclusion":false,"exclusion":true},{"item":"Required crane, tools and tackles for unloading the Tank at site","inclusion":false,"exclusion":true},{"item":"Choice of trailer that can move inside the site to be chosen by the client","inclusion":false,"exclusion":true},{"item":"Necessary safety harness for unloading the Tank at site.","inclusion":false,"exclusion":true},{"item":"Power supply for using power tools, necessary lighting arrangements or for any other purpose while erection of the Tank","inclusion":false,"exclusion":true},{"item":"Excavation of the pits","inclusion":false,"exclusion":true},{"item":"Dewatering","inclusion":false,"exclusion":true},{"item":"Base preparation to proper level and PCC/Quarry dust","inclusion":false,"exclusion":true}]'::jsonb,
  '2026-09-08 10:30:00+00',
  '2026-09-08 10:30:00+00'
)
ON CONFLICT (id) DO UPDATE SET
  enquiry_no = EXCLUDED.enquiry_no,
  quote_no = EXCLUDED.quote_no,
  customer_name = EXCLUDED.customer_name,
  items_requested = EXCLUDED.items_requested,
  sub_total = EXCLUDED.sub_total,
  gst_amount = EXCLUDED.gst_amount,
  grand_total = EXCLUDED.grand_total,
  estimated_value = EXCLUDED.estimated_value,
  status = EXCLUDED.status,
  updated_at = NOW();
