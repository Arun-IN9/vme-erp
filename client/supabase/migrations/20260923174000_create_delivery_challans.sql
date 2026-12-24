-- Migration: Create delivery_challans table for Sales Delivery Challan Management

CREATE TABLE IF NOT EXISTS public.delivery_challans (
    id TEXT PRIMARY KEY,
    dc_number TEXT NOT NULL UNIQUE,
    dc_date DATE NOT NULL,
    project_id TEXT,
    project_code TEXT,
    project_name TEXT NOT NULL,
    client_id TEXT,
    client_name TEXT NOT NULL,
    client_gstin TEXT,
    site_address TEXT NOT NULL,
    site_state_code TEXT DEFAULT '33',
    site_pincode TEXT,
    transporter_name TEXT,
    transporter_gstin TEXT,
    vehicle_number TEXT NOT NULL,
    vehicle_type TEXT DEFAULT 'Trailer / Flatbed',
    driver_name TEXT,
    driver_phone TEXT,
    driver_license TEXT,
    lr_number TEXT,
    lr_date DATE,
    eway_bill_no TEXT,
    eway_bill_date DATE,
    eway_bill_valid_until DATE,
    items JSONB NOT NULL DEFAULT '[]'::jsonb,
    total_elements NUMERIC NOT NULL DEFAULT 0,
    total_weight_tonnes NUMERIC NOT NULL DEFAULT 0,
    total_volume_m3 NUMERIC NOT NULL DEFAULT 0,
    total_declared_value NUMERIC NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'Dispatched', -- 'Draft', 'Dispatched', 'In-Transit', 'Delivered', 'Cancelled'
    remarks TEXT,
    created_by TEXT,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now(),
    dispatched_at TIMESTAMPTZ,
    delivered_at TIMESTAMPTZ
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.delivery_challans TO authenticated;
GRANT ALL ON public.delivery_challans TO service_role;
ALTER TABLE public.delivery_challans ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow authenticated to manage delivery_challans" ON public.delivery_challans;
CREATE POLICY "Allow authenticated to manage delivery_challans" ON public.delivery_challans
    FOR ALL TO authenticated
    USING (true)
    WITH CHECK (true);

CREATE INDEX IF NOT EXISTS idx_delivery_challans_dc_number ON public.delivery_challans(dc_number);
CREATE INDEX IF NOT EXISTS idx_delivery_challans_project_code ON public.delivery_challans(project_code);
CREATE INDEX IF NOT EXISTS idx_delivery_challans_dc_date ON public.delivery_challans(dc_date);
CREATE INDEX IF NOT EXISTS idx_delivery_challans_status ON public.delivery_challans(status);
