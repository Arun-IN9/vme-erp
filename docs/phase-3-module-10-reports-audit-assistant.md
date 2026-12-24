# Phase 3, module 10: Reports, audit, assistant, IFC converter and 3D layouts (2026-12-24)

Number 8 in your list. No amount, screen or access-rule change.

## Moved to the new server
`audit_events`, `audit_event_users`, `audit_tables`, `project_3d_layouts`, `hr_approval_comments`, `user_module_permissions`, `user_roles`.
The audit count functions work. The assistant answers without a Gemini key from its built-in replies. IFC models are private files with expiring links, as on live.

## How it was tested
On a throwaway copy of local `vme_erp` (data of 2026-12-23), sync off, live never contacted.

- **Loads and money totals:** every row of every table through the new server equals what the database gives the same
  user, and every numeric column adds up the same. Checked as Admin and as one ordinary employee. File links are
  rewritten to the local server on the way out; turned back, they are identical.
- **Saves:** through the same server calls the screens make. One existing row of each writable table was updated and
  upserted; a copy of a row (or a made-up row for an empty table) was inserted, then deleted. Each call succeeded or was
  refused exactly as the same statement in plain SQL.
- **Screens:** every screen opened in a real browser as Admin, looking for refused requests, error messages and crashes.
  Save buttons were **not** clicked.

## Results
| Check | Result |
|---|---|
| Loads (Admin, employee) | 7 tables, 3,979 rows, 3 numeric totals: all equal |
| Saves | Audit records cannot be changed by a signed-in user: refused (403) on the new server as in plain SQL |
| Screens (Admin) | Audit screen asks for a column and tables that do not exist |

## Problems found (not caused by the move, not changed)
- Audit screen: `departments.name` and the tables `vendor_master`, `projects`, `configurations` do not exist.

## Not tested
- The IFC converter and 3D layouts through the local converter program (port 3001).
- The assistant with a Gemini key (no real data was sent to it).
- Uploading a model from the screen (the server upload and private link are tested).
