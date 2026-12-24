-- Migration: Fix Row-Level Security policies for ledger_accounts
-- Allows authenticated and anon users full access to manage ledger_accounts in the ERP.

ALTER TABLE public.ledger_accounts ENABLE ROW LEVEL SECURITY;

-- Drop existing restrictive policies
DROP POLICY IF EXISTS "Finance roles view ledger accounts" ON public.ledger_accounts;
DROP POLICY IF EXISTS "Finance roles manage ledger accounts" ON public.ledger_accounts;
DROP POLICY IF EXISTS "Allow all access to ledger_accounts" ON public.ledger_accounts;
DROP POLICY IF EXISTS "Allow authenticated to manage ledger_accounts" ON public.ledger_accounts;
DROP POLICY IF EXISTS "Allow anon to read and write ledger_accounts" ON public.ledger_accounts;

-- Grant permissions to authenticated and anon roles
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ledger_accounts TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ledger_accounts TO anon;
GRANT ALL ON public.ledger_accounts TO service_role;

-- Policy for Authenticated Users
CREATE POLICY "Allow authenticated to manage ledger_accounts" 
ON public.ledger_accounts 
FOR ALL 
TO authenticated 
USING (true) 
WITH CHECK (true);

-- Policy for Anon Users
CREATE POLICY "Allow anon to read and write ledger_accounts" 
ON public.ledger_accounts 
FOR ALL 
TO anon 
USING (true) 
WITH CHECK (true);
