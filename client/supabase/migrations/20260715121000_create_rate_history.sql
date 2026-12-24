-- Create historical rates archive table
CREATE TABLE IF NOT EXISTS public.rate_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category TEXT NOT NULL,
    name TEXT NOT NULL,
    rate NUMERIC NOT NULL,
    effective_date DATE NOT NULL DEFAULT CURRENT_DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enable RLS and grants
ALTER TABLE public.rate_history ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rate_history TO authenticated;
GRANT ALL ON public.rate_history TO service_role;

CREATE POLICY "Authenticated read rate_history" ON public.rate_history
    FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL);

CREATE POLICY "Authenticated manage rate_history" ON public.rate_history
    FOR ALL TO authenticated WITH CHECK (auth.uid() IS NOT NULL);

-- Create trigger function to sync rate updates to history table
CREATE OR REPLACE FUNCTION public.sync_rate_to_history_fn()
RETURNS TRIGGER AS $$
BEGIN
    -- Check if record for same name, category, and effective_date already exists
    -- If so, update it to prevent duplicates on the same day
    IF EXISTS (
        SELECT 1 FROM public.rate_history 
        WHERE category = NEW.category 
          AND name = NEW.name 
          AND effective_date = CURRENT_DATE
    ) THEN
        UPDATE public.rate_history 
        SET rate = NEW.rate, created_at = now()
        WHERE category = NEW.category 
          AND name = NEW.name 
          AND effective_date = CURRENT_DATE;
    ELSE
        INSERT INTO public.rate_history (category, name, rate, effective_date)
        VALUES (NEW.category, NEW.name, NEW.rate, CURRENT_DATE);
    END IF;
    
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Attach trigger
DROP TRIGGER IF EXISTS sync_rate_to_history_tr ON public.rate_masters;
CREATE TRIGGER sync_rate_to_history_tr
AFTER INSERT OR UPDATE ON public.rate_masters
FOR EACH ROW EXECUTE FUNCTION public.sync_rate_to_history_fn();

-- Backfill current rate master records as effective historically
INSERT INTO public.rate_history (category, name, rate, effective_date)
SELECT category, name, rate, '2000-01-01'::DATE
FROM public.rate_masters
ON CONFLICT DO NOTHING;
