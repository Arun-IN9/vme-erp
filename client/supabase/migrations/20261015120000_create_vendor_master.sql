-- Migration: Create Vendor Master Table
-- Contains Vendor ID, Vendor Name, Company, Type (Business, Individual), Mobile, Email, Address, GST No, Credit Limit, Payment Terms, Bank Details

CREATE TABLE IF NOT EXISTS public.vendor_master (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vendor_id TEXT NOT NULL UNIQUE,
    vendor_name TEXT NOT NULL,
    company_name TEXT NOT NULL,
    vendor_type TEXT NOT NULL DEFAULT 'Business' CHECK (vendor_type IN ('Business', 'Individual')),
    mobile TEXT NOT NULL,
    email TEXT,
    address TEXT,
    city TEXT,
    state TEXT,
    pincode TEXT,
    gst_no TEXT,
    pan_no TEXT,
    credit_limit NUMERIC NOT NULL DEFAULT 0,
    payment_terms TEXT NOT NULL DEFAULT '100% Advance' CHECK (
        payment_terms IN (
            '100% Advance',
            '50% advance + 50% dispatch',
            '50% Advance + 50% After Delivery',
            '100% after Dispatch',
            '100% After Delivery'
        )
    ),
    -- Bank Details
    bank_name TEXT,
    account_number TEXT,
    ifsc_code TEXT,
    branch TEXT,
    -- Audit & Status
    status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive')),
    remarks TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_vendor_master_vendor_id ON public.vendor_master(vendor_id);
CREATE INDEX IF NOT EXISTS idx_vendor_master_company_name ON public.vendor_master(company_name);
CREATE INDEX IF NOT EXISTS idx_vendor_master_vendor_type ON public.vendor_master(vendor_type);
CREATE INDEX IF NOT EXISTS idx_vendor_master_status ON public.vendor_master(status);

-- Permissions & RLS
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vendor_master TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vendor_master TO anon;
GRANT ALL ON public.vendor_master TO service_role;

ALTER TABLE public.vendor_master ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow all users to manage vendor_master" ON public.vendor_master;
CREATE POLICY "Allow all users to manage vendor_master" ON public.vendor_master
    FOR ALL USING (true) WITH CHECK (true);

-- Seed 4 Vendors directly into the DB
INSERT INTO public.vendor_master (
    vendor_id, vendor_name, company_name, vendor_type, mobile, email, address, city, state, pincode, gst_no, credit_limit, payment_terms, bank_name, account_number, ifsc_code, branch, status, remarks
) VALUES
('VND-0001', 'Rajesh Sharma', 'Ultratech Cement Ltd', 'Business', '9845012345', 'orders@ultratechcement.com', 'Plot 45, Industrial Suburb, Peenya', 'Bangalore', 'Karnataka', '560058', '29AAACU4225K1ZQ', 2500000, '50% advance + 50% dispatch', 'HDFC Bank', '50200012345678', 'HDFC0000053', 'Peenya Industrial Area', 'Active', 'Primary Portland & Slag cement supplier'),
('VND-0002', 'Mahesh Verma', 'Tata Steel Reinforcement Corp', 'Business', '9811023456', 'sales.south@tatasteel.com', 'Tower B, World Trade Center', 'Chennai', 'Tamil Nadu', '600001', '33AAACT2727Q1ZW', 5000000, '100% After Delivery', 'State Bank of India', '30998877665', 'SBIN0000800', 'Chennai Main Branch', 'Active', 'Fe550D TMT rebars & prestressing strands'),
('VND-0003', 'Suresh Patel', 'Fosroc Chemicals India Pvt Ltd', 'Business', '9724034567', 'commercial@fosroc.in', 'GIDC Estate, Phase II, Vatva', 'Ahmedabad', 'Gujarat', '382445', '24AAACF1890M1Z2', 800000, '50% Advance + 50% After Delivery', 'ICICI Bank', '004705001234', 'ICIC0000047', 'Ashram Road', 'Active', 'Superplasticizers, curing compounds & mould release agents'),
('VND-0004', 'Kavita Nair', 'Nair Hardware & Fasteners', 'Individual', '9447045678', 'kavita.nair@fasteners.in', '18/4, Near Bypass Junction, Edapally', 'Kochi', 'Kerala', '682024', '32AAPPN8899K1Z5', 200000, '100% Advance', 'Axis Bank', '915010023456789', 'UTIB0000125', 'Edapally Branch', 'Active', 'Lifting anchors, expansion anchors & grout tubes')
ON CONFLICT (vendor_id) DO NOTHING;
