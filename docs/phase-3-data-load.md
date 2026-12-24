# Phase 3: data load into local `vme_erp` (2026-12-24)

Source: the 2026-12-23 export. Target: local `vme_erp`, port 5433. Live was not contacted.

## Result: everything matches

| Check | Result |
|---|---|
| Tables compared (`public`, plus logins in `auth`) | 158, none differs |
| Rows | 17,787, every row identical to the export |
| Numeric columns (money, quantities, other numbers) | 404 column totals, all equal |
| Number sequences | 7, all equal |
| Rows queued for sync | 0 |

Six tables that our migrations create are not in the export and are empty: `ra_bills`, `bank_guarantees`,
`fixed_assets`, `enquiry_topography_surveys`, `project_3d_layouts`, `post_production_expenses`.

**Table by table, with the totals:** `docs/local/phase3-data-compare.md`. It holds real figures, so git ignores it.

## Good to know

- The export holds the database only. **Uploaded files are not in it** (company assets, HR documents, drawings,
  IFC models), so those files cannot be opened locally until you provide a copy of the storage buckets.
- Loaded logins include real password hashes. Keep this computer and its backups private.
- This is a snapshot of 2026-12-23. Cutover needs a fresh export.
- `.gitignore` now excludes `server/db/migrations/0001_public_schema.sql` and `docs/local/`. A fresh checkout
  needs your own copy of `0001` before migrations can run.
