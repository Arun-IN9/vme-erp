# Agent Guidelines

## Git Commit Policy
- **DO NOT commit to git automatically.**
- Do not run `git commit` at regular intervals or after completing tasks/phases.
- The user will manage and make all git commits manually.
- Agents may run non-mutating git inspection commands (e.g. `git status`, `git diff`) or build/verify commands (e.g. `npx tsc --noEmit`), but must NEVER execute `git commit` or `git push`.

## Database load
- Never poll full tables (especially `project_elements`, which holds large JSON columns) on short intervals or from global components like the Topbar; use narrow column selects/counts and intervals of 60s or more. Why: a 3-second full-table poll exhausted the database's disk IO and took the backend down.
- Login must distinguish backend outages (5xx/timeouts) from wrong credentials. Why: otherwise outages show as "invalid username or password".

# AGENTS.md

## Project
Live ERP built with Lovable: React + TypeScript + Supabase (Lovable Cloud).
We are moving it to React + TypeScript, Node.js 24, Express.js and PostgreSQL 17.
Target server: Ubuntu.

## Architecture
React -> Express API -> PostgreSQL 17 (primary: all reads and writes)
                          -> sync_outbox -> worker -> Supabase (mirror: writes only)

- Replace direct Supabase calls in React with Express API calls.
- Do NOT delete Supabase code, `supabase/` folder or config. Supabase stays until the owner says to remove it.
- The UI reads only from PostgreSQL.

## Dual write
- Save the data and a `sync_outbox` row in the same PostgreSQL transaction.
- A worker sends outbox rows to Supabase, in order, with retries. Log failures.
- Use the same primary keys in both. Use upsert. Mirror deletes too.
- A Supabase failure must never fail the user's request.
- Lovable Cloud gives no service role key: write through a secured Supabase Edge Function.
- Check for Supabase triggers that would repeat work already done in Express.
- Provide a script that compares row counts and totals in both databases.

## Safety
- The live app must not be disturbed. Use test data and a test Supabase project during development.
- Ask before connecting to, deploying to, or changing anything in the live Supabase / Lovable project.
- Sync to Supabase is OFF by default (`SYNC_ENABLED=false`).
- Never commit `.env`, database exports or client data.

## Backend rules
- Code in `/server`, TypeScript, `pg` with parameterized queries.
- SQL migration files for every schema change.
- JWT auth with hashed passwords.
- Enforce every RLS rule as a permission check in Express.
- Recreate required views, functions and triggers in PostgreSQL.

## Workflow
- First analyse and write the plan to `MIGRATION.md`. Wait for approval.
- One module at a time. Keep UI and business logic the same.
- Test each module, then commit. Start with backend setup and auth.

## Communication rule (strict)
- React talks ONLY to the Express API, including login and file uploads.
- React never calls Supabase directly. Supabase keys and sync secrets stay on the server.
- Only the Express backend and its worker talk to PostgreSQL and Supabase.

## Same structure as Supabase (strict)
- PostgreSQL 17 keeps the same structure: table, column and view names, data types,
  defaults, primary/foreign keys, unique and check constraints, indexes, enums,
  sequences, functions and triggers.
- Do not rename, merge, drop or redesign anything in the existing structure.
- Supabase-only parts (`auth` schema, `auth.uid()`, RLS, storage): propose a PostgreSQL
  equivalent in MIGRATION.md and wait for approval.
- The only additions allowed are support tables such as `sync_outbox`.
- Verify the structure against the database export, not only `supabase/migrations`.