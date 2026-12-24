-- Migration: Consolidate Vendor Master directly into site_daily_suppliers
-- Adds all vendor fields into site_daily_suppliers and drops vendor_master table

-- 1. Add vendor columns to site_daily_suppliers if they do not exist
ALTER TABLE public.site_daily_suppliers 
    ADD COLUMN IF NOT EXISTS vendor_id TEXT,
    ADD COLUMN IF NOT EXISTS vendor_name TEXT,
    ADD COLUMN IF NOT EXISTS company_name TEXT,
    ADD COLUMN IF NOT EXISTS vendor_type TEXT DEFAULT 'Business',
    ADD COLUMN IF NOT EXISTS mobile TEXT,
    ADD COLUMN IF NOT EXISTS email TEXT,
    ADD COLUMN IF NOT EXISTS city TEXT,
    ADD COLUMN IF NOT EXISTS state TEXT,
    ADD COLUMN IF NOT EXISTS pincode TEXT,
    ADD COLUMN IF NOT EXISTS gst_no TEXT,
    ADD COLUMN IF NOT EXISTS pan_no TEXT,
    ADD COLUMN IF NOT EXISTS credit_limit NUMERIC DEFAULT 0,
    ADD COLUMN IF NOT EXISTS payment_terms TEXT DEFAULT '100% Advance',
    ADD COLUMN IF NOT EXISTS bank_name TEXT,
    ADD COLUMN IF NOT EXISTS account_number TEXT,
    ADD COLUMN IF NOT EXISTS ifsc_code TEXT,
    ADD COLUMN IF NOT EXISTS branch TEXT,
    ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'Active',
    ADD COLUMN IF NOT EXISTS remarks TEXT;

-- 2. Indexes for site_daily_suppliers
CREATE INDEX IF NOT EXISTS idx_site_daily_suppliers_vendor_id ON public.site_daily_suppliers(vendor_id);
CREATE INDEX IF NOT EXISTS idx_site_daily_suppliers_company_name ON public.site_daily_suppliers(company_name);
CREATE INDEX IF NOT EXISTS idx_site_daily_suppliers_vendor_type ON public.site_daily_suppliers(vendor_type);
CREATE INDEX IF NOT EXISTS idx_site_daily_suppliers_status ON public.site_daily_suppliers(status);

-- 3. Ensure full permissions & RLS on site_daily_suppliers
GRANT SELECT, INSERT, UPDATE, DELETE ON public.site_daily_suppliers TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.site_daily_suppliers TO anon;
GRANT ALL ON public.site_daily_suppliers TO service_role;

ALTER TABLE public.site_daily_suppliers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow all users to manage site_daily_suppliers" ON public.site_daily_suppliers;
CREATE POLICY "Allow all users to manage site_daily_suppliers" ON public.site_daily_suppliers
    FOR ALL USING (true) WITH CHECK (true);

-- 4. If vendor_master table existed, migrate all rows into site_daily_suppliers
DO $$
BEGIN
    IF EXISTS (
        SELECT FROM information_schema.tables 
        WHERE table_schema = 'public' AND table_name = 'vendor_master'
    ) THEN
        INSERT INTO public.site_daily_suppliers (
            id,
            name,
            address,
            gst_details,
            active,
            vendor_id,
            vendor_name,
            company_name,
            vendor_type,
            mobile,
            email,
            city,
            state,
            pincode,
            gst_no,
            pan_no,
            credit_limit,
            payment_terms,
            bank_name,
            account_number,
            ifsc_code,
            branch,
            status,
            remarks
        )
        SELECT 
            v.id,
            COALESCE(NULLIF(TRIM(v.company_name), ''), v.vendor_name, 'Vendor'),
            v.address,
            COALESCE(v.gst_no, ''),
            (v.status = 'Active'),
            v.vendor_id,
            v.vendor_name,
            v.company_name,
            v.vendor_type,
            v.mobile,
            v.email,
            v.city,
            v.state,
            v.pincode,
            v.gst_no,
            v.pan_no,
            COALESCE(v.credit_limit, 0),
            COALESCE(v.payment_terms, '100% Advance'),
            v.bank_name,
            v.account_number,
            v.ifsc_code,
            v.branch,
            COALESCE(v.status, 'Active'),
            v.remarks
        FROM public.vendor_master v
        ON CONFLICT (id) DO UPDATE SET
            name = EXCLUDED.name,
            address = EXCLUDED.address,
            gst_details = EXCLUDED.gst_details,
            active = EXCLUDED.active,
            vendor_id = EXCLUDED.vendor_id,
            vendor_name = EXCLUDED.vendor_name,
            company_name = EXCLUDED.company_name,
            vendor_type = EXCLUDED.vendor_type,
            mobile = EXCLUDED.mobile,
            email = EXCLUDED.email,
            city = EXCLUDED.city,
            state = EXCLUDED.state,
            pincode = EXCLUDED.pincode,
            gst_no = EXCLUDED.gst_no,
            pan_no = EXCLUDED.pan_no,
            credit_limit = EXCLUDED.credit_limit,
            payment_terms = EXCLUDED.payment_terms,
            bank_name = EXCLUDED.bank_name,
            account_number = EXCLUDED.account_number,
            ifsc_code = EXCLUDED.ifsc_code,
            branch = EXCLUDED.branch,
            status = EXCLUDED.status,
            remarks = EXCLUDED.remarks;
    END IF;
END $$;

-- 5. Seed default 4 vendors into site_daily_suppliers if not already present
INSERT INTO public.site_daily_suppliers (
    name, address, gst_details, active, vendor_id, vendor_name, company_name, vendor_type, mobile, email, city, state, pincode, gst_no, credit_limit, payment_terms, bank_name, account_number, ifsc_code, branch, status, remarks
) 
SELECT 
    'Ultratech Cement Ltd', 'Plot 45, Industrial Suburb, Peenya', '29AAACU4225K1ZQ', true,
    'VND-0001', 'Rajesh Sharma', 'Ultratech Cement Ltd', 'Business', '9845012345', 'orders@ultratechcement.com', 'Bangalore', 'Karnataka', '560058', '29AAACU4225K1ZQ', 2500000, '50% advance + 50% dispatch', 'HDFC Bank', '50200012345678', 'HDFC0000053', 'Peenya Industrial Area', 'Active', 'Primary Portland & Slag cement supplier'
WHERE NOT EXISTS (SELECT 1 FROM public.site_daily_suppliers WHERE vendor_id = 'VND-0001');

INSERT INTO public.site_daily_suppliers (
    name, address, gst_details, active, vendor_id, vendor_name, company_name, vendor_type, mobile, email, city, state, pincode, gst_no, credit_limit, payment_terms, bank_name, account_number, ifsc_code, branch, status, remarks
) 
SELECT 
    'Tata Steel Reinforcement Corp', 'Tower B, World Trade Center', '33AAACT2727Q1ZW', true,
    'VND-0002', 'Mahesh Verma', 'Tata Steel Reinforcement Corp', 'Business', '9811023456', 'sales.south@tatasteel.com', 'Chennai', 'Tamil Nadu', '600001', '33AAACT2727Q1ZW', 5000000, '100% After Delivery', 'State Bank of India', '30998877665', 'SBIN0000800', 'Chennai Main Branch', 'Active', 'Fe550D TMT rebars & prestressing strands'
WHERE NOT EXISTS (SELECT 1 FROM public.site_daily_suppliers WHERE vendor_id = 'VND-0002');

INSERT INTO public.site_daily_suppliers (
    name, address, gst_details, active, vendor_id, vendor_name, company_name, vendor_type, mobile, email, city, state, pincode, gst_no, credit_limit, payment_terms, bank_name, account_number, ifsc_code, branch, status, remarks
) 
SELECT 
    'Fosroc Chemicals India Pvt Ltd', 'GIDC Estate, Phase II, Vatva', '24AAACF1890M1Z2', true,
    'VND-0003', 'Suresh Patel', 'Fosroc Chemicals India Pvt Ltd', 'Business', '9724034567', 'commercial@fosroc.in', 'Ahmedabad', 'Gujarat', '382445', '24AAACF1890M1Z2', 800000, '50% Advance + 50% After Delivery', 'ICICI Bank', '004705001234', 'ICIC0000047', 'Ashram Road', 'Active', 'Superplasticizers, curing compounds & mould release agents'
WHERE NOT EXISTS (SELECT 1 FROM public.site_daily_suppliers WHERE vendor_id = 'VND-0003');

INSERT INTO public.site_daily_suppliers (
    name, address, gst_details, active, vendor_id, vendor_name, company_name, vendor_type, mobile, email, city, state, pincode, gst_no, credit_limit, payment_terms, bank_name, account_number, ifsc_code, branch, status, remarks
) 
SELECT 
    'Nair Hardware & Fasteners', '18/4, Near Bypass Junction, Edapally', '32AAPPN8899K1Z5', true,
    'VND-0004', 'Kavita Nair', 'Nair Hardware & Fasteners', 'Individual', '9447045678', 'kavita.nair@fasteners.in', 'Kochi', 'Kerala', '682024', '32AAPPN8899K1Z5', 200000, '100% Advance', 'Axis Bank', '915010023456789', 'UTIB0000125', 'Edapally Branch', 'Active', 'Lifting anchors, expansion anchors & grout tubes'
WHERE NOT EXISTS (SELECT 1 FROM public.site_daily_suppliers WHERE vendor_id = 'VND-0004');

-- 6. Clean up: Drop vendor_master table and any sync functions/triggers
DROP TRIGGER IF EXISTS trg_sync_vendor_to_site_suppliers ON public.vendor_master;
DROP FUNCTION IF EXISTS public.sync_vendor_master_to_site_suppliers CASCADE;
DROP TABLE IF EXISTS public.vendor_master CASCADE;
