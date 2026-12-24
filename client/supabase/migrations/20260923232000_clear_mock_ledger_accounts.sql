-- Migration: Remove all default mock seed accounts from ledger_accounts
DELETE FROM public.ledger_accounts 
WHERE account_code IN (
  'AST-001', 'AST-002', 'AST-003', 'AST-010', 'AST-011', 'AST-012', 
  'AST-020', 'AST-021', 'AST-022', 'AST-023', 'AST-030', 'AST-031', 
  'AST-040', 'AST-041', 'AST-042', 'AST-043', 'AST-049',
  'LIA-001', 'LIA-002', 'LIA-003', 'LIA-010', 'LIA-011', 'LIA-012', 'LIA-020',
  'EQT-001', 'EQT-002',
  'REV-001', 'REV-002', 'REV-003',
  'EXP-001', 'EXP-010', 'EXP-011', 'EXP-020', 'EXP-021', 'EXP-022', 
  'EXP-023', 'EXP-024', 'EXP-025', 'EXP-030', 'EXP-031', 'EXP-032', 
  'EXP-033', 'EXP-040', 'EXP-041', 'EXP-042', 'EXP-043', 'EXP-044'
);
