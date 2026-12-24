-- Run this script in your Supabase SQL Editor

CREATE TABLE public.production_order_elements (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    production_order_id UUID REFERENCES public.production_orders(id) ON DELETE CASCADE,
    element_id UUID REFERENCES public.project_elements(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE public.production_order_elements ENABLE ROW LEVEL SECURITY;

-- Create policy to allow all operations (assuming you have similar policies on other tables)
CREATE POLICY "Allow all operations for authenticated users" 
ON public.production_order_elements 
FOR ALL 
TO authenticated, anon 
USING (true) 
WITH CHECK (true);
