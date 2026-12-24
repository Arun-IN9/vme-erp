# HR & Payroll Module — Phased Build Plan

This is a large module. I'll build it in 8 incremental phases and check in after each so you can validate before we move on. Below is the full scope and what lands in each phase.

## Architecture

- New left-sidebar group **"HR"** with sub-sections: Master Data, Self-Service, Approvals, Attendance, Payroll, Cost Sheets, Reports, Settings.
- Unified `employees` model with a `category` field: `staff`, `rathinam`, `sub_contractor`. Category drives payroll eligibility (only `staff` + `rathinam`).
- Sub-contractor workers are stored separately (`sub_contractor_workers`) but unified through a `people` view for attendance/cost reporting.
- New HR roles added to existing `app_role` enum: `HR Admin`, `Department Head`, `Employee`, `Subcontractor Supervisor`, `Finance`.
- All tables: RLS on, `auth.uid() IS NOT NULL` baseline, role-scoped policies via `has_role()`, explicit GRANTs.
- Mobile-first self-service routes use the same shell but a compact layout < 768px.

## Phase Breakdown

### Phase 1 — Auth, roles, schema (this turn after approval)
- Extend `app_role` enum with HR roles.
- Create tables: `departments`, `employees`, `sub_contractors`, `sub_contractor_workers`, `hr_documents`, `salary_structures`, `attendance_logs`, `leave_types`, `leave_balances`, `leave_requests`, `od_requests`, `permission_requests`, `payroll_runs`, `payslips`, `cost_entries`, `payroll_settings` (PF/ESI/PT/TDS rules), `attendance_settings` (late threshold).
- RLS + GRANTs + `updated_at` triggers + seed leave types + seed departments.
- Storage buckets: `hr-documents` (private), `payslips` (private), `employee-photos` (private).

### Phase 2 — Employee & Sub-Contractor Masters
- `/hr/employees` list + create/edit modal (full master data, photo upload, document attachments).
- `/hr/sub-contractors` and nested `/hr/sub-contractors/:id/workers` CRUD.
- `/hr/departments` simple master.

### Phase 3 — Attendance import + reports
- `/hr/attendance/import` — CSV upload, column mapping wizard (Matrix / ZKT presets), preview, commit to `attendance_logs` with auto hours + late flag.
- `/hr/attendance/daily` — daily report with category & department filters.
- `/hr/attendance/in-out` — exportable in/out report.
- `/hr/attendance/subcontractor` — grouped by contractor → department → worker.

### Phase 4 — Self-Service + Approvals
- `/me/leave`, `/me/od`, `/me/permission` — apply forms, history, status badges, leave balance widget.
- `/me/attendance`, `/me/payslips` (payslips hidden for sub_contractor category).
- `/hr/approvals` inbox for Department Heads/HR Admin with approve/reject + comment.
- In-app notification toasts on status change (Supabase realtime channel).

### Phase 5 — Payslip viewer (dummy data)
- Payslip PDF template + preview screen wired to mock data so the layout is locked before payroll wires real numbers.

### Phase 6 — Payroll processing (Staff + Rathinam only)
- `/hr/payroll/runs` list, `/hr/payroll/new` wizard: pick month/year/category → compute payable days from attendance & leave → apply salary structure + statutory deductions from `payroll_settings` → review screen → finalize.
- Generate per-employee payslip PDFs to `payslips` bucket.
- NEFT bank disbursement CSV export.
- Full & Final settlement flow for resigned/terminated employees.
- Sub Contractor category is hard-excluded from every payroll screen.

### Phase 7 — Cost Sheet
- `/hr/cost-sheet` with two views: Department-wise and Category-wise.
- Combines payslip net cost (staff + rathinam) with `hours × wage_rate` (sub-contractor).
- Monthly / quarterly / yearly trend charts (recharts).
- Excel + PDF export.

### Phase 8 — HR Dashboard + polish
- `/hr` landing: headcount by category, today's attendance %, pending approvals, running monthly cost, quick links.
- Mobile polish pass on all `/me/*` routes.
- Final RLS audit + linter pass.

## Technical Notes

- Stack: existing TanStack Start + Lovable Cloud + Supabase. New tables follow the project's GRANT + RLS pattern. PDF generation via existing `src/lib/pdfExport.ts` (extend as needed). CSV parse via `papaparse` (add in Phase 3).
- Role gating reuses `src/lib/roles.ts` `MODULE_ACCESS` map.
- No business logic changes to existing modules.

## Confirmation needed before I start

1. OK to proceed with Phase 1 (schema + roles) now?
2. Any specific statutory rule values for India payroll defaults (PF 12%, ESI 0.75% employee / 3.25% employer, PT slab Tamil Nadu, TDS off by default) — or use these as seed defaults you can edit later in Settings?
3. Currency symbol — assume ₹ (INR)?