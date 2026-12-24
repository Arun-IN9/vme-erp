-- Create Work Orders Table
CREATE TABLE IF NOT EXISTS public.work_orders (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    project_id UUID REFERENCES public.project_master(id) ON DELETE CASCADE,
    contractor_id UUID REFERENCES public.subcontractor_master(id) ON DELETE CASCADE,
    wo_number TEXT UNIQUE NOT NULL,
    wo_type TEXT NOT NULL CHECK (wo_type IN ('NMR', 'Rate Work', 'Machinery')),
    valid_from DATE NOT NULL,
    valid_to DATE NOT NULL,
    status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Closed', 'Cancelled')),
    total_estimated_value NUMERIC(15, 2) DEFAULT 0,
    remarks TEXT
);

-- Create Work Order Lines Table
CREATE TABLE IF NOT EXISTS public.work_order_lines (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    wo_id UUID REFERENCES public.work_orders(id) ON DELETE CASCADE,
    work_type_id UUID, -- References designations, items, or machinery depending on wo_type
    work_type_name TEXT NOT NULL, -- For display or fallback
    rate NUMERIC(15, 2) NOT NULL DEFAULT 0,
    estimated_qty NUMERIC(15, 2) NOT NULL DEFAULT 0,
    estimated_value NUMERIC(15, 2) NOT NULL DEFAULT 0,
    used_qty NUMERIC(15, 2) NOT NULL DEFAULT 0,
    used_value NUMERIC(15, 2) NOT NULL DEFAULT 0,
    remaining_qty NUMERIC(15, 2) GENERATED ALWAYS AS (estimated_qty - used_qty) STORED,
    remaining_value NUMERIC(15, 2) GENERATED ALWAYS AS (estimated_value - used_value) STORED
);

-- Alter Daily Site Entry Tables to Link Work Orders
ALTER TABLE public.site_daily_nmr_reports
ADD COLUMN IF NOT EXISTS wo_id UUID REFERENCES public.work_orders(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS wo_line_id UUID REFERENCES public.work_order_lines(id) ON DELETE SET NULL;

ALTER TABLE public.site_daily_rate_reports
ADD COLUMN IF NOT EXISTS wo_id UUID REFERENCES public.work_orders(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS wo_line_id UUID REFERENCES public.work_order_lines(id) ON DELETE SET NULL;

ALTER TABLE public.site_daily_machinery_logs
ADD COLUMN IF NOT EXISTS wo_id UUID REFERENCES public.work_orders(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS wo_line_id UUID REFERENCES public.work_order_lines(id) ON DELETE SET NULL;

-- Create Policies for RLS
ALTER TABLE public.work_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.work_order_lines ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow all on work_orders"
ON public.work_orders
FOR ALL
TO authenticated
USING (true);

CREATE POLICY "Allow all on work_order_lines"
ON public.work_order_lines
FOR ALL
TO authenticated
USING (true);
