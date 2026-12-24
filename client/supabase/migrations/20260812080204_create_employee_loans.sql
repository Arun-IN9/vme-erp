-- Create employee_loans table
CREATE TABLE IF NOT EXISTS public.employee_loans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    emp_code TEXT REFERENCES public.employee_code(emp_code) ON DELETE CASCADE,
    date DATE NOT NULL DEFAULT CURRENT_DATE,
    loan_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
    deduction_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
    is_freeze BOOLEAN DEFAULT false,
    status TEXT DEFAULT 'active' CHECK (status IN ('active', 'completed')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

-- Enable RLS
ALTER TABLE public.employee_loans ENABLE ROW LEVEL SECURITY;

-- Create Policies
CREATE POLICY "Enable all access for all users" ON public.employee_loans FOR ALL USING (true);

-- Link history table (optional but good practice)
ALTER TABLE public.employee_loan_history 
ADD COLUMN IF NOT EXISTS loan_id UUID REFERENCES public.employee_loans(id) ON DELETE CASCADE;
