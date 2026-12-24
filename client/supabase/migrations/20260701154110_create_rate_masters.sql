CREATE TABLE IF NOT EXISTS public.rate_masters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category TEXT NOT NULL,
  name TEXT NOT NULL,
  unit TEXT NOT NULL,
  rate NUMERIC NOT NULL DEFAULT 0,
  last_updated TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(category, name)
);

ALTER TABLE public.rate_masters ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated manage rate_masters" 
ON public.rate_masters 
FOR ALL 
TO authenticated 
USING (auth.uid() IS NOT NULL) 
WITH CHECK (auth.uid() IS NOT NULL);

CREATE TRIGGER update_rate_masters_updated_at 
BEFORE UPDATE ON public.rate_masters 
FOR EACH ROW 
EXECUTE FUNCTION public.update_updated_at_column();
