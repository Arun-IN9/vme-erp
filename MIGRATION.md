# MIGRATION.md: VME Precast ERP, from Lovable/Supabase to React + Express + PostgreSQL 17

**Status (2026-12-24): local only, sync off, live never changed. Phase 1 (backend) and Phase 2 (login, `docs/phase-2-report.md`) built. Phase 3 (data screens on the new server): all modules moved, one report each in `docs/phase-3-module-*.md`. Supabase sync is **not** built or started: plan in `docs/supabase-sync-plan.md`, waiting for approval. Security fixes are deferred and **mandatory before deployment or cutover** (`docs/phase-3-security-plan.md`).**
Date: 2026-12-22. Rules followed: `client/AGENTS.md`.

Written so far:
- this plan;
- `security-fix/` (a separate, unapplied SQL fix for live security holes; see §0 and `security-fix/README.md`);
- root `.gitignore` and additions to `client/.gitignore` (`.env`, database dumps, zip files);
- `server/` Phase 1 backend skeleton (see §5.1). No `client/` code has been changed.

---

## 0. Read first: live security problems (separate from the migration)

The analysis found holes that anyone on the internet can use **today** with the public anon key:
- **Password resets:** anyone can reset any user's password (admin included) with `admin_set_user_password`, or any employee's with `change_employee_password`.
- **User list:** anyone can list all logins.
- **Permissions:** any logged-in user can grant themselves admin through `user_module_permissions`, or through a forged `user_metadata.emp_code`.
- **Sign-up:** self sign-up as `hr-admin@vendorsphere.in` auto-grants HR Admin.
- **Leaked password:** the admin password is hard-coded in the browser bundle.

`security-fix/` contains:
- the fix, tested on a local PG17 copy (22 scenario tests);
- read-only verification SQL for live;
- a list of every screen affected and what breaks if the admin password changes.

**Recommendation:** review and apply it this week, whatever is decided about this plan. The migration itself will take weeks.

---

## 1. Goal and target architecture

```
Browser (React + TypeScript SPA)
   │  HTTPS, JSON, JWT (React talks ONLY to Express: login, data, files, realtime)
   ▼
Express 5 / Node 24 / TypeScript (/server)
   │  pg, parameterized SQL, one transaction per request
   ├──► PostgreSQL 17 (primary: ALL reads and writes; same schema as Supabase)
   │        └── sync_outbox (rows written in the SAME transaction as the data)
   └──► sync worker ──HTTPS+HMAC──► Supabase Edge Function `erp-sync` ──► Supabase (mirror, writes only)
```

**Non-negotiables (from AGENTS.md):**
- React never calls Supabase. Supabase keys and secrets live only on the server.
- PG17 keeps the identical structure. The only additions are support objects such as `sync_outbox`.
- Every create, update and delete reaches PG and, through the outbox, Supabase. Same primary keys, upsert, deletes mirrored.
- A Supabase failure never fails the user's request.
- `SYNC_ENABLED=false` by default. Development uses test data and a **test** Supabase project.
- Supabase code, the `supabase/` folder and config are **not deleted**.
- Nothing is connected to, deployed to or changed in live Supabase/Lovable without asking.

---

## 2. What exists today (analysis summary)

Three sub-agents analysed the database, the frontend data access and auth in parallel. Full reports (local scratchpad, not in the repo): `db-inventory.md`, `frontend-inventory.md`, `auth-inventory.md`.

### 2.1 Frontend (`client/`)
| Item | Finding |
|---|---|
| Stack | TanStack **Start** (SSR + server routes) + TanStack Router, React 19, React Query, Tailwind/shadcn, built through `@lovable.dev/vite-tanstack-config` |
| Supabase usage | **177 files**, about **1,420** `.from(table)` calls on about 168 tables and views (169 insert / 343 update / 78 upsert / 176 delete), **43 RPC calls (34 functions)**, 14 realtime channels, about 20 storage calls on 5 buckets, about 50 `auth.getUser()` calls |
| Query features in use | `.eq` 595, `.order` 365, `.in` 109, `.or()` strings 88, about 141 embedded selects (`select('*, work_order_lines(*)')`, `!inner`, FK hints), `.maybeSingle()` 128, `onConflict` 67, `count`/`head` |
| Data layer | **None shared.** Every file imports the singleton `integrations/supabase/client.ts`, which makes it the natural swap point. |
| Multi-step writes in the browser | About 15 non-atomic flows: sales/work order save, GRN posting + inventory layers, purchase invoice, inventory movements, production logging, project delete across about 15 tables, salary + loans, bank vouchers, DC save, employee import, … |
| Other backends | TanStack server routes (`api.product-*`, `api.*post-production-expenses*`, attendance proxy, Gemini chat); `createServerFn` admin functions; `client/server/server.ts` (attendance proxy, port 5000); `client/server/convert.ts` (IFC→XKT converter and 3D-layout JSON files, port 3001) |
| Local data stores | localStorage *data* fallbacks (inventory, reactivations, NMR session, dispatches), JSON files (`.data/`, `storage/project-3d-layouts`), XKT files in `public/storage` |
| Realtime and polling | 14 `postgres_changes` channels (employees, leave requests, labour bills, project_elements, revit batches …). Every handler only triggers a refetch. 5 s polling in 4 queries, 60 s in 1. |

### 2.2 Database (Supabase / Lovable Cloud)
| Item | Finding |
|---|---|
| Size (replayed from migrations) | **174 tables**, 6 views, 6 enums, 142 functions (57 SECURITY DEFINER), 141 triggers + 2 on `auth.users`, 272 RLS policies, about 360 indexes, 159 FKs |
| **Schema source problem** | **No database export exists in the repo.** 17 tables (including the core HR masters `vme_staff`, `vme_management`, `blue_collar_employees`, `subcontractor_labour`) are **not created by any migration**. 6 migrations fail on a fresh DB, one of them containing a pasted chat transcript. `types.ts` is stale (39 objects missing, 20 obsolete). **Neither the repo nor types.ts can produce an identical schema; a live `pg_dump --schema-only` is required.** |
| Supabase dependencies | `auth.uid()` 480×, `auth.jwt()` 12×, `auth.users` 66× (10 FKs), `extensions.crypt/gen_salt` (pgcrypto in schema `extensions`), 1 pg_cron job, `supabase_realtime` publication, 7 storage buckets with 19 policies |
| Triggers that would repeat work on the mirror | Bank/contra vouchers auto-post journals and create party ledgers; journal numbering; `journal_lines` → `ledger_balances`; 6 site-daily tables → `cost_ledger_entries` + work-order usage; project_elements ↔ tank_units sync + stage log; `stock_ledger` → item stock; rate revisions; **audit triggers on 45 tables** (identity PK); `auth.users` role auto-assign |
| ID generation that would diverge | Identity/serial (`audit_events`, `locations`, `labour_billing_login.s_no`), trigger numbers (`journal_entries.entry_no`), RPC serials (tank serials, ledger codes), client-generated text PKs |
| RLS reality | About 99 tables `USING (true)`, about 30 "is logged in", about 50 policies open to anon. **Real access control is in the React UI** (`roles.ts` `MODULE_ACCESS`, `RoleGuard`, sidebar, about 80 inline checks). |

### 2.3 Auth
- **One login box**, tried in this order: NMR department (browser-side PBKDF2) → demo prefix (`admin` → `admin@precast.erp`) → username (`<u>@portal.precast.erp`) → employee code (`verify_employee_code` against the 4 HR tables, then a Supabase session with a **predictable** password `<CODE>#SecureEmployee2026!`) → email.
- Supabase Auth is only a session holder for employees; the real employee credential is the HR table `password` column.
- Roles: `user_roles` (`app_role` enum, 16 values). Per-user overrides: `user_module_permissions`.
- There is no `profiles` table. Employees link to logins through the email `<CODE>@employee.precast.erp`.
- Login must keep telling "server busy" (5xx/timeout) apart from "wrong password".

---

## 3. Key design decisions (recommendations; each needs your OK, see §10)

### D1. Schema: copy from a live dump, not from migrations
`pg_dump --schema-only -n public` from live Supabase becomes `server/db/migrations/0001_public_schema.sql`, kept **verbatim** apart from filtering Supabase-only grants and owners. Cross-check against the replay. A script (`server/scripts/schema-diff.ts`) compares catalogs (tables, columns, types, defaults, constraints, indexes, enums, functions, triggers, views) between PG17 and Supabase and must report **zero differences** before any module work is signed off.

### D2. Supabase compatibility layer in PG17 (`0000_supabase_compat.sql`)
This keeps the existing functions, defaults, triggers and policies working **unchanged**:
- the roles `anon`, `authenticated`, `service_role` (NOLOGIN), so GRANT/POLICY DDL applies as is;
- `CREATE SCHEMA extensions; CREATE EXTENSION pgcrypto SCHEMA extensions;`;
- schema `auth` with:
  - `auth.users`: same column names as Supabase for the columns the SQL uses (`id`, `email`, `encrypted_password`, `raw_user_meta_data`, `raw_app_meta_data`, `email_confirmed_at`, `last_sign_in_at`, `created_at`, `updated_at`, …), with **the same uuids as Supabase**;
  - `auth.uid()`, `auth.jwt()`, `auth.role()`, reading `request.jwt.claim.sub` / `request.jwt.claims`.
- Express sets these per transaction with `set_config(..., true)`, so audit triggers, `DEFAULT auth.uid()` and RPCs record the real user.
- The 2 `auth.users` triggers are recreated on the local table. The role auto-assign trigger will be the fixed version from `security-fix/`.

### D3. Express is the enforcement point
- Express connects as the schema owner. RLS stays in the DDL for parity but is not the gate.
- Every RLS rule becomes an Express permission rule in `server/config/permissions.ts` (table → read/write rule):
  - `authenticated`;
  - `roles(...)`;
  - `self` (employee's own rows, resolved on the server, **never from a client-sent emp_code**);
  - `owner`;
  - `siteAccess`;
  - `orgRole`.
- Rules derived from the 272 policies are reviewed table by table.
- **Proposed tightening:** tables open to anon become "logged in". Stricter module-level checks that mirror `MODULE_ACCESS` come later, per module, with your approval.

### D4. Frontend swap: compatibility shim first, then real endpoints
- **Phase A:** add `client/src/integrations/api/client.ts`, an object with the same shape as `supabase` that sends `from().select().eq()…`, `rpc()`, `storage`, `auth`, `channel()` to Express. A codemod changes the 177 imports from `@/integrations/supabase/client` to `@/integrations/api/client`. The Supabase files stay in place, unused, so `@supabase/supabase-js` leaves the browser bundle.
- **Phase B:** each module's multi-step flows move to dedicated transactional endpoints (for example `POST /api/sales/orders`), and the module's tables are narrowed in the generic endpoint's allow-list.

Rewriting about 1,420 call sites by hand, in files of up to 6,400 lines, is the riskier path. The shim gives an "everything still works" milestone and then hardens module by module.

### D5. Generic data endpoint (server side of the shim)
- `POST /api/db/query`: table and operation must be on the allow-list (`server/config/tables.ts`, generated from the schema).
- It parses the PostgREST subset the app uses: filters, `.or()` grammar, order, range/limit, `count`/`head`, `single`/`maybeSingle`, embedded selects through FK metadata (`json_agg` subqueries, `!inner`, FK hints), `upsert onConflict`, `returning`.
- It emits **parameterized** SQL only: identifiers are checked against the catalog, values are always `$n`.
- It returns `{ data, error, count }` in supabase-js shape so the calling code doesn't change.
- `POST /api/rpc/:fn`: allow-listed SQL functions, run in PG inside the user's claims transaction.

### D6. Dual write: transactional outbox
1. **Capture.** A generic PG trigger `sync_capture()` is attached to every mirrored table (AFTER INSERT/UPDATE/DELETE, FOR EACH ROW). It writes `sync_outbox(id bigserial, txid, table_name, op, pk jsonb, row_data jsonb, created_at, status, attempts, last_error, next_attempt_at)` **in the same transaction**. Rows created by triggers and RPCs (journal lines, ledger balances, audit events, tank serials) are captured automatically, with PG-generated ids and numbers. *These triggers exist only in PG; they are support objects and need your approval.*
2. **Worker** (`server/sync/worker.ts`, its own process). It does nothing unless `SYNC_ENABLED=true`.
   - It reads pending rows in `id` order (`FOR UPDATE SKIP LOCKED`), grouped by `txid`.
   - It sends each batch to the Edge Function with an HMAC signature.
   - It retries with exponential backoff and logs every failure.
   - After N attempts a row is marked `dead`. Dead rows are visible in an admin endpoint and can be replayed.
3. **Edge Function `erp-sync`.** Lovable Cloud has no service-role key for us, so the mirror goes through this function, in `client/supabase/functions/erp-sync/`, deployed **only to the test project** until you approve otherwise.
   - It checks the HMAC and the table allow-list.
   - It applies each batch in **one transaction** over the function's direct DB connection.
   - Writes are upserts by PK and deletes by PK.
   - It sets `session_replication_role = replica` so Supabase's own business triggers do **not** fire again. The derived rows arrive from PG with identical values. **Spike needed:** confirm Lovable Cloud allows this setting. Fallback per table: mirror source rows only, send explicit numbers, and accept trigger-derived rows on Supabase.
   - It creates or updates Supabase `auth.users` through the admin API **with the same id** when local users change.
4. **Request path:** the user's request succeeds once PG commits. The mirror is asynchronous, so Supabase can never fail the request.
5. **Compare script** (`server/scripts/compare-dbs.ts`): per table it compares row counts, sums of money and quantity columns, and `max(updated_at)` between PG and Supabase, reading Supabase through an `erp-sync` `stats` action. Output is a table report; mismatches give a non-zero exit code.

### D7. Auth on Express
- `POST /api/auth/login` keeps **the same one-box resolution order** server-side: NMR → demo prefix → username → emp code → email.
  - Employee codes are verified against the HR `password` column (bcrypt; plaintext rows are upgraded to bcrypt on the next successful login).
  - NMR PBKDF2 moves to the server.
  - Portal users are checked against `auth.users.encrypted_password`. Supabase uses bcrypt, so **existing passwords keep working** if `auth.users` can be exported.
- Tokens:
  - Access token: JWT of about 15 minutes, with `sub`, `email`, `roles`, `emp_code` and `nmr_dept`.
  - Refresh token: rotating, in an httpOnly cookie, hash stored in a new support table `auth_refresh_tokens`.
- Other endpoints: `/api/auth/refresh`, `/logout`, `/me` (user, roles, effective module keys), `/change-password`, admin `/api/admin/users`.
- Login returns **401 for bad credentials and 503 for a backend outage**, so the "server busy" message stays.
- There is no public sign-up. The first verified employee login creates the user server-side, which is what happens today but without exposing sign-up.
- The predictable `#SecureEmployee` / `#LabourBilling` / demo passwords are no longer needed.
- Login is rate-limited.

### D8. Files (storage)
- `POST/GET /api/storage/:bucket/*path` (multer). Files go to disk on the Ubuntu server (`STORAGE_ROOT`) with the **same bucket/path keys**. Bucket policies become route guards.
- New uploads are mirrored to Supabase Storage through `erp-sync`.
- Existing rows that store Supabase public URLs: the frontend helper rewrites them to `/api/storage/...` for display, and Express serves the local copy after a one-time file copy. No data rewrite in the DB.
- The IFC converter and 3D layouts are merged into Express. 3D layouts use the `project_3d_layouts` table only; the JSON-file copy is dropped.

### D9. Realtime
- `GET /api/events` (Server-Sent Events). After commit, Express publishes `{table, op}` events.
- The shim's `channel().on('postgres_changes')` becomes an SSE subscription, so handlers stay as they are (they only refetch).
- The 5 s polls become event-driven. `project_elements` is never polled (AGENTS.md).

### D10. Frontend build
- Keep TanStack Router and the UI exactly as they are, but build TanStack Start in **SPA mode**, served by nginx (or Express static).
- TanStack server routes and `createServerFn` code move to Express.
- `VITE_*` secrets are removed: the browser gets only `VITE_API_BASE_URL`. The Gemini key and the attendance token move to the server, and the browser Gemini fallback is removed.

### D11. Scheduled jobs
`mark_inactive_by_punch_date` runs from `node-cron` in Express against PG, and its writes are mirrored. **The pg_cron job on Supabase must be disabled at cutover**, otherwise it writes to Supabase only and the two drift apart.

---

## 4. `/server` layout (uses the folders you created; TypeScript, Node 24, Express 5)

```
server/
├── package.json            # "type": "module"; scripts: dev (tsx watch), build (tsc), start, migrate, sync:worker, compare, schema:diff, test
├── tsconfig.json
├── .env.example            # every variable documented; real .env never committed
├── index.ts                # HTTP server bootstrap + graceful shutdown
├── app.ts                  # express app: helmet, cors (allow-list), json limits, routes, error handler
├── config/
│   ├── env.ts              # zod-validated env (DATABASE_URL, JWT_*, SYNC_ENABLED=false, SUPABASE_SYNC_URL, SYNC_HMAC_SECRET, STORAGE_ROOT, ATTENDANCE_API_*, GEMINI_API_KEY, CORS_ORIGINS…)
│   ├── db.ts               # pg Pool + withTransaction(user, fn): BEGIN, set_config claims, COMMIT/ROLLBACK
│   ├── logger.ts           # pino
│   ├── tables.ts           # allow-list + PK/FK metadata (generated)
│   └── permissions.ts      # table → read/write rule (from RLS), module keys
├── middleware/
│   ├── auth.ts             # JWT verify → req.user
│   ├── require.ts          # requireRole / requireModule / requireSelf / requireSiteAccess
│   ├── validate.ts         # zod request validation
│   ├── rateLimit.ts
│   └── error.ts            # one error shape; 401 vs 503 for login
├── models/                 # data access: SQL only, parameterized
│   ├── query-engine/       # PostgREST-subset parser → SQL builder (D5)
│   └── <module>.model.ts   # transactional queries per module (Phase B)
├── controllers/            # thin HTTP handlers per module
├── routes/                 # auth, admin, db, rpc, storage, events, attendance, assistant, convert, + per module
├── services/               # auth (hashing, tokens), storage, realtime hub, attendance proxy, gemini, ifc converter
├── sync/
│   ├── worker.ts           # outbox → erp-sync, ordered, retries, dead-letter
│   └── edgeClient.ts       # HMAC-signed calls
├── db/
│   ├── migrate.ts          # runs migrations/*.sql in order, records them in schema_migrations
│   └── migrations/
│       ├── 0000_supabase_compat.sql
│       ├── 0001_public_schema.sql      # from live pg_dump (D1)
│       ├── 0002_sync_outbox.sql        # table + sync_capture() + attach to mirrored tables
│       └── 0003_auth_support.sql       # auth_refresh_tokens, login_attempts
├── scripts/
│   ├── compare-dbs.ts      # counts + totals, PG vs Supabase
│   ├── schema-diff.ts      # catalog diff, PG vs dump
│   ├── load-data.ts        # one-time / rehearsal data load Supabase → PG, then setval() sequences
│   └── codemod-imports.ts  # frontend import swap (D4)
└── tests/                  # vitest + supertest against a disposable PG17 database
```

Packages to add: `pg`, `jsonwebtoken`, `bcryptjs`, `zod`, `multer`, `helmet`, `cors`, `cookie-parser`, `express-rate-limit`, `pino`, `node-cron`, `axios`, `dotenv`; dev: `typescript`, `tsx`, `@types/*`, `vitest`, `supertest`.
The existing `server/package.json` (CommonJS, express only) is converted. No other files are in `server/` yet.

---

## 5. Phases (one module at a time; each phase ends with tests, compare and your commit)

| # | Phase | Contents | Done when |
|---|---|---|---|
| 0 | **Prerequisites** | Apply `security-fix/` (your call). Get the live schema dump plus an `auth.users` export (§10 Q1). Create the **test** Supabase project. Root `.gitignore` (`.env`, dumps, `storage/`, `vme-code.zip`), `git init`. Rotate the leaked secrets. | Dump in hand; test project ready |
| 1 | **Backend setup** | TS toolchain, config/env, pg pool, migration runner, `0000`–`0003`, local PG17 built from the dump, `/health`, logging, error handling. `schema-diff` reports 0 differences. | Server boots; schema identical |
| 2 | **Auth + admin users** | D7 login (all 5 variants), refresh, me, change password, admin users/roles/permissions endpoints. Frontend: `auth.tsx`, `AuthGate`, `roles.ts`, Topbar, `me.settings`, admin pages → Express. Hard-coded logins removed. | Every login type works against PG; 401/503 distinction tested |
| 3 | **Data platform** | Query engine + `/api/db`, `/api/rpc`, permission map, SSE, storage, the shim, codemod. **Dev only**: shim routes only allow-listed (migrated) tables. | Shim passes a feature test suite of the real query shapes used |
| 4 | **Sync** | `sync_outbox` + capture triggers, worker, `erp-sync` on the **test** project, replica-mode spike, compare script | Writes appear in the test Supabase with identical PKs; a killed Supabase doesn't break requests; compare is clean |
| 5 | Masters | departments, designations, locations, areas, cost centres, items, vendors, rates, company settings (+logo) | module tests + compare clean |
| 6 | HR core | employees (4 tables), attendance + biometric proxy, leave/OD/permission approvals, face attendance, reactivations | ″ |
| 7 | Payroll, NMR, labour billing | salary records + loans (transactional), payslips, NMR bills, subcontractor payments (+receipts) | ″ |
| 8 | Sales | enquiries, quotes, orders/work orders (transactional save), invoices, DC | ″ |
| 9 | Projects / production | project master/elements (SSE, no polling), production orders + logging, drawings, QC/yard/dispatch/erection, project delete (one transaction) | ″ |
| 10 | Purchases + inventory | GRN posting, purchase invoices, FIFO layers, issues/transfers/adjustments/returns (transactional); remove localStorage fallback | ″ |
| 11 | Accounts | vouchers (GL triggers), journals and fiscal RPCs, banking, reports | ″ + ledger totals match |
| 12 | Site / factory daily | dynamic-table screens through the allow-list, cost-ledger triggers | ″ |
| 13 | Tanks / configurator / products | tank RPCs, configurator org rules, product library/enquiries | ″ |
| 14 | Reports, audit, assistant, IFC converter, 3D layouts | read-only aggregations, Gemini on the server, converter in Express | ″ |
| 15 | **Cutover** | Rehearsal on a copy; Ubuntu deployment (systemd, nginx, PG17 tuning, backups); runbook below | Signed-off rehearsal |

### 5.1 Phase 1 status (2026-12-22)

Built in `server/` (details in `server/README.md`): TypeScript toolchain, validated config, pg pool with
Supabase-claims transactions, logging, error handling (DB outage = 503, never "wrong password"), `/health`,
migration runner, migrations `0000`, `0002`, `0003`, and the scripts `check-export`, `prepare-schema-dump`, `schema-diff`.

Evidence, all on a throwaway local PG17 (17.12) cluster, nothing live touched:
- `tsc --noEmit` clean; `npm run build` OK.
- 53/53 tests pass (env validation, migration runner incl. rollback/checksum/no settings leak, `auth.uid()` claims
  and no leak between pooled transactions, outbox capture incl. trigger-written rows and rollback, HTTP app/CORS/errors,
  schema-diff, dump preparation, export checker).
- **Rehearsal:** the public schema replayed from `client/supabase/migrations` was run through `prepare-schema-dump`
  and applied as a stand-in `0001` with `0000`/`0002`/`0003`; `schema-diff` against the source database:
  **No differences** (174 tables, 473 constraints, 360 indexes, 6 views, 7 sequences, 6 types, 142 functions,
  141 triggers, 253 policies). Second migration run: "database is up to date".
- Built server started against that database: `/health` 200; database stopped → 503 `degraded`; restarted → 200 again.
- Found and fixed: two column defaults use `extensions.uuid_generate_v4()`, so `0000` now also installs `uuid-ossp`.

**Phase 1 is not finished until the real export is in:** `0001_public_schema.sql` must come from the live dump (D1),
because 17 live tables are created by no migration. Open steps: check the export (`check-export` must print
"usable"; it needs the public schema **and** `auth.users` rows), generate `0001`, add the `auth.users` triggers
from the dump, `schema-diff` = 0 against a scratch restore of the dump.

**Testing per module:**
- API tests with supertest on a disposable PG17 database;
- the module's screens clicked through against the local stack;
- compare script against the test Supabase project.

You commit after each module (agents never commit; AGENTS.md).

---

## 6. Cutover runbook (outline, to be rehearsed)
1. Announce a maintenance window. Put the Lovable app in read-only mode or take it down so **nobody writes to Supabase directly**.
2. Disable the Supabase pg_cron job (D11).
3. Final data load Supabase → PG (`load-data.ts`), `setval()` every sequence, copy storage files, then schema-diff + compare (both must be clean).
4. Start Express + the worker with `SYNC_ENABLED=true` against **live** Supabase (only with your explicit go-ahead), then switch DNS/nginx to the new frontend.
5. Smoke-test every login type and one write per module. Check the outbox drains and the compare is clean.
6. Rollback: Supabase stays complete (it is mirrored), so the Lovable app can be brought back.

**Important consequence:** after cutover the app runs on your server. **Lovable can no longer run or edit this app**, because the frontend needs Express. Supabase/Lovable Cloud remains only as the mirror.

---

## 7. What stays the same
- All screens, workflows, business rules and validations (UI code changes only where it touched Supabase).
- Table, column, view, function and trigger names, types and constraints (D1/D2).
- Login experience (one box, same inputs, same "server busy" vs "wrong password" messages).
- Role and module permissions as the UI shows them today.

## 8. Known behaviour changes (all intentional, all security)
- No public sign-up. Hard-coded and predictable passwords stop working. Silent "auto-login as admin" (contra/purchase pages) is removed.
- Anonymous access to data tables ends (§D3).
- Gemini and the attendance API are called only from the server. Secrets are rotated.
- Employee passwords are stored only as bcrypt.

## 9. Risks
| Risk | Mitigation |
|---|---|
| No live schema dump available from Lovable Cloud | Q1. Fallback is the replay plus catalog introspection through `erp-sync`; weaker, and "identical" can't be guaranteed for the 17 untracked tables. |
| `session_replication_role` not allowed on Lovable Cloud | Spike in Phase 4; per-table fallback (source-only mirroring + explicit numbers) |
| PostgREST-subset parser gaps (141 embedded selects, 88 `.or()` strings) | Test suite built from the real query shapes extracted from the code; unknown shapes fail loudly in dev |
| The live app keeps changing in Lovable during the migration | Agree a feature freeze, or re-run the schema diff and data load before cutover |
| Large route files (up to 6.4k lines) | Shim first (D4); Phase B refactors touch service files, not whole routes |
| Outbox grows while `SYNC_ENABLED=false` | It is retained by design (it can be replayed later) and pruned after a successful sync. Size is monitored. |
| Data drift between PG and Supabase | Outbox ordering + compare script + dead-letter dashboard |

---

## 10. Owner decisions (2026-12-22)

| Q | Decision |
|---|---|
| Approval | Phase 1 (2026-12-22). Phase 2 (2026-12-24): local only, sync off, never live. Phase 3 (2026-12-24): local only, sync off, one module at a time, wait after each. |
| Demo logins | Removed in the new login only (2026-12-24). The old Supabase login is unchanged. |
| Local databases | `vme_erp` is the main local database. Tests may create and delete their own temporary databases on port 5433. |
| Q1 export | Requested from Lovable Cloud. Wait for it; check it has the `public` schema **and** `auth.users` (`server/scripts/check-export.ts`). |
| Q2 test Supabase | Yes; owner creates the test project. |
| Q3 compat layer | Yes. |
| Q4 outbox triggers (PG only) | Yes. |
| Q5 `erp-sync` | **Test project only. Never deploy to live without asking.** |
| Q6 close anonymous access | Yes, but first list the screens used without login (§10.1). Waiting for owner sign-off on that list. |
| Q7 shim + SPA | Yes. |
| Q8 files on server disk, mirrored | Yes. |
| Q9 retire Lovable hosting | Agreed in principle. **Ask again before cutover.** |
| Q10 security fix | Owner reviews and applies it after the read-only checks. Not applied by agents. |

### 10.1 Screens and endpoints used without login (Q6)

| Where | What it touches anonymously | If anonymous access is closed |
|---|---|---|
| `/` landing, `/showcase-3d` | nothing (no data calls) | unchanged |
| `/auth` login page | RPCs `nmr_login_lookup`, `nmr_verify_hash`, `ensure_labour_billing_auth_user`, `verify_employee_code`; anonymous `signUp` | replaced by public Express login endpoints (Phase 2), rate-limited; distinguishes outage from wrong password |
| `/face-attendance` kiosk (`FaceKioskTab`) | reads `face_registration`, the 4 employee tables, `face_attendance`, `hr_reactivation_requests`; inserts `face_attendance`. Works only with a saved login session; the one truly anonymous read is `locations` | needs a kiosk device token and server-side matching (recommended); else breaks on `locations` |
| `/api/product-library` (client server route) | `standard_product_library` with the anon key | must become a logged-in or deliberately public Express endpoint |
| `/api/public/attendance/*` | open proxy to the biometric service | put behind login or a device token |
| `/api/product-enquiries`, post-production-expenses, `/api/assistant/chat` (uses service role) | no login check | require login |
| Contra / purchase screens | auto-login with a hard-coded account if the session is lost | removed in Phase 2 (see `security-fix/README.md`) |
| NMR screens | behind `AuthGate` | unchanged |

No external writer (e.g. a Revit plugin) was found in the code.

**Questions still open for the owner:**
1. Sign off closing anonymous access with the changes in the table above.
2. Is the face-attendance kiosk deployed? On which devices?
3. Does any outside tool (Revit plugin, scripts) write to Supabase directly?
4. Rotate the vendor token hard-coded in `client/vite.config.ts`, and remove the preseeded NMR default passwords in `client/src/lib/nmr-auth.ts`?
5. A local PG17 dev database URL for `server/.env` (the PostgreSQL 18 service on port 5432 was not touched).

---

## 11. Columns the app uses but live does not have (2026-12-23)

**Update 2026-12-24:** the owner decided to fix this now ("section C"). Code and add-only SQL (`server/db/migrations/0004_section_c.sql`,
31 columns, 6 tables, 3 functions) are ready, not released. After release live must get the same SQL, or `schema-diff` will list it.
Fixes that change amounts wait for the owner: `docs/section-c-pending-amounts.md`. The tables below show the state before this work.

Compared: latest Lovable code (`dc9acde`) with the 2026-12-23 live export. **Rule: the local database keeps matching live.** Do not add these
columns now. Fix each one in its module's phase (§5): use the right live column, or get the owner's OK for a new column.
Rate Analysis and Delivery Challan are handled separately in `docs/live-bugs.md`. The 27 missing tables stay out (owner decision).
Found by a script plus a manual check; some queries are built at run time, so check each module again when its phase starts.

### 11.1 Saves that fail

| Phase | File (`client/src/`) | Table | Missing columns |
|---|---|---|---|
| 5 | `routes/masters.rates.tsx:260,309,383` | `rate_history` | `old_rate`, `reason` |
| 6 | `components/hr/EmployeeFinancialsModal.tsx:249` | `vme_management` | `bank_name`, `account_number`, `branch`, `ifsc_code`, `pan_number` |
| 7 | `routes/hr.salary-master.tsx:508` | `blue_collar_employees` | `salary`, `travel_allowance`, `epf_deduction`, `esi_deduction`, `final_salary`, `effective_from` |
| 7 | `routes/hr.salary-master.tsx:526` | `vme_management` | `fixed_salary`, `basic_salary`, `hra`, `medical_allowance`, `travel_allowance`, `special_allowance`, `epf_deduction`, `esi_deduction`, `professional_tax`, `final_salary`, `effective_from` |
| 8 | `routes/sales.orders.tsx:1317` | `sales_enquiries` | `address_line1`, `address_line2`, `city`, `state`, `gst_no` |
| 10 | `lib/purchase-module-types.ts:1522` | `purchase_order_lines` | `received_quantity` |
| 10 | `lib/purchase-module-types.ts:1532` | `purchase_orders` | `total_amount` |
| 11 | `routes/accounts.billing.tsx:174` | `sales_invoices` | `date`, `customer_id`, `cost_centre_id`, `project_id`, `place_of_supply`, `total_taxable_value`, `cgst_rate`, `cgst_amount`, `sgst_rate`, `sgst_amount`, `igst_rate`, `igst_amount`, `freight_charges`, `freight_gst_rate`, `freight_gst_amount`, `grand_total`, `eway_bill_no`, `irn_no`, `reverse_charge`, `remarks` |
| 11 | `routes/accounts.billing.tsx:245` | `delivery_challans` | `challan_no`, `date`, `cost_centre_id`, `recipient_name`, `recipient_address`, `vehicle_no`, `items_json` |

### 11.2 Reads and filters that fail (empty lists or missing values)

| Phase | File (`client/src/`) | Table | Missing columns |
|---|---|---|---|
| 2 | `routes/auth.tsx:344,349,354` | `vme_staff`, `blue_collar_employees`, `vme_management` | `user_id` |
| 6 | `routes/me.tsx:34,42,50,58`, `routes/me.attendance.tsx:246`, `routes/me.leave.tsx:68`, `routes/me.profile.tsx:32,36,40`, `routes/me.settings.tsx:66` | employee tables, `subcontractor_labour` | `user_id` |
| 6 | `routes/hr.approvals.tsx:373` | `departments` | `name` |
| 7 | `routes/me.payroll.tsx:41` | employee tables | `user_id` |
| 7 | `routes/hr.cost-sheet.tsx:94` | `vme_staff` | `salary` |
| 7 | `routes/subcontractor-billing.tsx:717,722` | `project_elements` | `volume`, `length`, `width`, `height`, `steel_weight`, `steel` |
| 8 | `routes/sales.orders.tsx:699` | `sales_enquiries` | `mobile`, `address_line1`, `address_line2`, `city`, `state`, `gst_no`, `project_name` |
| 9 | `routes/project-master.tsx:291` | `project_elements` | `project_name` |
| 9 | `routes/project-tracker.tsx:1555` | `production_orders` | `project_id` |
| 9 | `routes/production-report.tsx:313` | `daily_progress_reports` | `date` |
| 11 | `components/accounts-reports/useAccountsReportData.ts:51` | `sales_invoices` | `date` (also joins `customer_master`) |
| 11 | `components/accounts-reports/useAccountsReportData.ts:102` | `project_master` | `budget_material`, `budget_labor`, `budget_subcontract`, `budget_overhead` |
| 11 | `routes/accounts.billing.tsx:54,72` | `sales_invoices`, `delivery_challans` | `date` |
| 11 | `routes/accounts.inventory.tsx:20` | `item_master` | `item_code` |
| 11 | `routes/accounts.bank-reconciliation.tsx:300` | `project_master` | `client_name` |
| 12 | `routes/site-daily.masters.tsx:131` | employee tables | `user_id` |
| 12 | `routes/site-daily.reports.tsx:99` | `work_orders` | `project_code`, `project_name` |
| 12 | `routes/site-daily.reports.tsx:168` | `site_daily_store_issues` | `cost_centre_id` |
| 13 | `lib/tanks-management.ts:349` | `work_orders` | `valid_until` |
| 13 | `routes/standard-products.tsx:183` | `project_master` | `name`, `client` |
| 13 | `components/configurator/elements-schedule.tsx:3254` | `project_elements` | `quotation_no` |

### 11.3 Columns in repo migrations that live never received

Information only: the migration files are not proof of what live has.

| Phase | Table | Columns |
|---|---|---|
| 5 | `cost_centre_master` | `budget_limit` |
| 6 | `hr_attendance_overrides` | `original_attendance_ref` |
| 6 | `hr_reactivation_requests` | `snapshot_url`, `punch_source` |
| 7 | `subcontractor_master` | `mould_rate_per_sqm`, `resource_type`, `pan_no`, `tds_section`, `msme_status` |
| 8 | `work_orders` | `voucher_no` |
| 8 | `work_order_lines` | `stage`, `resource_category` |
| 9 | `daily_progress_reports` | `logged_by`, `notes`, `stage` |
| 9 | `project_master` | `client_id`, `site_state_code`, `contract_type`, `start_date`, `expected_end_date`, `project_manager`, `site_id`, `budget_material`, `budget_labor`, `budget_subcontract`, `budget_overhead` |
| 10 | `purchase_invoices` | `attachments` (the app retries without it) |
| 10 | `purchase_orders` | `voucher_no` |
| 11 | `accounts_imprest` | `expense_bills`, `project_id`, `project_code`, `project_name` |
| 12 | `site_daily_store_issues` | `cost_centre_id` |
| 13 | `product_enquiries` | `quotation_type`, `grand_total` |

## Appendix: housekeeping noticed
- `CLAUDE.md` in the project root says `@AGENTS.md`, but AGENTS.md is in `client/`. Copy or move it to the root so agents load it.
- ~~`client/.gitignore` does not ignore `.env`~~ fixed 2026-12-22 (also dumps, zips). There is still no git repository. Note: `*.zip` also ignores `client/public/drawings/pt-tank/25kl-soil/NEW Dowel Bar method/2024-03-07-25K TANK WALL (1).zip`; add a `!` exception if that drawing must be committed.
- `vme-code.zip` (project root of `client/`) may contain source or secrets; check before sharing.
- `client/supabase/migrations/20261118000000_create_inventory_management.sql` contains a pasted chat transcript and breaks a fresh `supabase db reset`. `production_order_elements.sql` and `fix_00049_account.sql` have no timestamp. `drizzle/migrations/0000_*.sql` is not in `supabase/migrations`. Leave them as they are (do not change the Supabase folder); noted for the schema diff.
- `admin.users.tsx` offers a "copy SQL" script (`ADMIN_SET_PASSWORD_SQL`) that re-opens the password hole. **Never run it.** It is removed in Phase 2.
