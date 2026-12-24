# VME ERP server (Express 5 + PostgreSQL 17)

Phases 1 and 2 of `../MIGRATION.md`: backend skeleton, login and user administration.
Business endpoints come in Phase 3 and later. Sync to Supabase is **off** (`SYNC_ENABLED=false`).

## Layout

| Path | What |
|---|---|
| `index.ts` | Start-up: loads `.env`, validates it, opens the pool, graceful shutdown |
| `app.ts` | Express app: request id + logging, helmet, CORS allow-list, JSON body, routes, errors |
| `config/env.ts` | All settings, validated with zod (fails fast, lists every problem) |
| `config/db.ts` | `pg` pool; `withTransaction(pool, user, fn)` sets the Supabase JWT claims so `auth.uid()`, RLS-style checks and `DEFAULT auth.uid()` work unchanged |
| `config/logger.ts` | pino; passwords, tokens and auth headers redacted |
| `middleware/error.ts` | `AppError`, 404, one JSON error shape; DB outage → 503 + `Retry-After` (never "wrong password") |
| `controllers/`, `routes/` | `/health`, `/api/auth/*` (login, refresh, logout, me, change password), `/api/admin/*` (Admin only) |
| `middleware/auth.ts` | `requireAuth`, `requireRole`; user and role are read from the database on every request |
| `services/` | login order and attempt limits, sessions, passwords, employees, log of login changes |
| `config/permissions.ts` | Roles, who may manage users, the refused demo logins |
| `models/` | (Phase 2+) |
| `db/migrations/` | `0000` Supabase compatibility (roles, `extensions`, `auth.users`, `auth.uid()`), `0001` public schema (from the live dump), `0002` sync outbox, `0003` auth support, `0004` section C columns and tables, `0005` log of login changes |
| `db/migrate.ts` | Migration runner: ordered, checksummed, one transaction per file, advisory lock |
| `scripts/check-export.ts` | Checks the Lovable/Supabase export has the public schema and `auth.users` (prints names and counts only) |
| `scripts/prepare-schema-dump.ts` | Turns `pg_dump --schema-only` output into `0001_public_schema.sql` without changing any DDL |
| `scripts/schema-diff.ts` | Compares two databases' structure; exit 0 = identical |
| `tests/` | vitest + supertest |

Support objects live in schema `erp_support`, so `public` stays identical to Supabase.

## Run locally

Use a **local** PostgreSQL 17 database, never the live one.

```bash
cp .env.example .env          # set DATABASE_URL to your local PG17 dev database
npm install
npm run migrate:status
npm run migrate               # applies what is pending
npm run dev                   # http://localhost:4000/health
```

Build and run: `npm run build && npm start`.

## Try the new server in the browser

In `client/.env.local` (never commit it) set these three lines and restart the client. Remove them to go back.

```bash
VITE_AUTH_MODE=express
VITE_ERP_API_URL=http://localhost:4000
VITE_SUPABASE_URL=http://127.0.0.1:9     # nothing may reach live Supabase
```

All screens use this server and `vme_erp`. Keep the third line: `client/.env` points to live.
Tables that do not exist in the database (the configurator's, among others) are refused (`PGRST205`), as on live.

For the app's own server routes (product enquiries), set the same long random value as `SERVICE_KEY` in
`server/.env` and `ERP_SERVICE_KEY` in `client/.env.local`. Never commit either.

`ATTENDANCE_BLOCK=on` in `client/.env.local` keeps plain `npm run dev` from reaching the attendance server.
In new-server mode it is blocked without that line. `ATTENDANCE_PROXY=on` turns forwarding back on.
Sign in with your own login and password. Demo logins are refused.

## Data screens (`/api/db`)

- `config/tables.ts` lists the tables, views and functions that are served. Login and role tables are read-only.
- File folders: `company-assets`, `hr-documents`, `element-drawings`, `ifc-models` (private, expiring links).
- Each request runs as the database role `authenticated` with the user's claims, in UTC, so RLS, defaults
  and triggers behave as on Supabase. The server's database user must be a member of that role.
- At most `DB_MAX_ROWS` (1000) rows come back per request, as on Supabase.
- Uploads are kept under `STORAGE_ROOT/<bucket>/<path>`. Stored Supabase file links are shown as links to this
  server; the database keeps the original value.
- Live updates: `GET /api/db/events` sends the names of changed tables (triggers from migrations 0006 to 0009); for
  labour bills also the change and row id, and the browser reads the row under the user's rules.
- Related rows can be nested (up to 5 levels), including `!inner` and column hints. Sync is not built yet
  (`docs/supabase-sync-plan.md`).
- `SERVICE_KEY` is accepted only from this computer and skips the access rules, like Supabase's service key.
- The server listens on this computer only (`HOST`). Keep it so until `docs/phase-3-security-plan.md` is done.

## When the live export arrives

```bash
npx tsx scripts/check-export.ts <export file or folder>       # must print RESULT: usable
npx tsx scripts/prepare-schema-dump.ts <schema.sql> db/migrations/0001_public_schema.sql
npm run migrate
npx tsx scripts/schema-diff.ts --a <local db url> --b <scratch db restored from the dump>
```

Keep the export outside git (`.gitignore` already covers dumps and zips).

## Tests

Tests create and drop their own databases. Point them at a **throwaway** PG17 server:

```bash
TEST_DATABASE_URL=postgres://postgres@localhost:55432/postgres npm test
```
