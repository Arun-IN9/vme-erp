CREATE TABLE IF NOT EXISTS public.production_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    po_no TEXT NOT NULL UNIQUE,
    bay TEXT,
    po_date DATE NOT NULL,
    status TEXT NOT NULL DEFAULT 'Planned',
    project TEXT,
    elements NUMERIC DEFAULT 0,
    concrete NUMERIC DEFAULT 0,
    steel NUMERIC DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);
