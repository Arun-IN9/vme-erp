# Phase 2 plan: login and user administration on Express

**Status: approved 2026-12-24 and built (local only, sync off). Results: `phase-2-report.md`.** Background: `MIGRATION.md` D3, D7 and section 5.

## Result

People log in through our own server and PostgreSQL. The browser no longer checks passwords, creates accounts or holds built-in passwords.

**Live does not change in this phase.** The other screens still need a Supabase login until Phase 3, so the new login stays behind a
setting that is off by default. It is used only on development computers until the owner approves cutover.

## Steps (each ends with tests; the owner commits)

| Step | Work | Done when |
|---|---|---|
| 2.1 Login | `POST /api/auth/login` for all five kinds: labour billing (NMR), demo names, username, employee code, email. Same order as today. Attempts are limited. | Each kind works. Wrong password gives 401; database down gives 503 ("server busy"). |
| 2.2 Session | 15-minute access token, refresh token in a secure cookie, logout, `GET /api/auth/me` | A stolen or reused refresh token ends that session |
| 2.3 Employee link | The server finds the employee from the login and never trusts a code sent by the browser. Inactive employees are refused as today. | One employee cannot open another's data |
| 2.4 Passwords | Change own password. Plain-text employee passwords become bcrypt at the next login. | Old passwords still work; no plain text is written |
| 2.5 Administration | Users, roles and module permissions, for Admin only. Each change is logged. | A non-admin gets 403 on every one |
| 2.6 Screens | Login page, access check, top bar, My Settings and admin pages use the new API when the setting is on. Built-in passwords and the "copy SQL" script are removed from the browser code. | Each login kind clicked through on a development computer; nothing changes with the setting off |

New server parts: `routes/auth`, `routes/admin-users`, their services, login and role checks, `config/permissions.ts`.
The tables for refresh tokens and login attempts already exist (migration `0003`). No change to the business tables is planned.

## Not in this phase

Data screens (Phase 3), sync to Supabase (Phase 4), closing anonymous access on live, face-attendance kiosk login, and the held items in
`section-c-pending-amounts.md`.

## Risks

- **Demo and shared labour logins** use passwords that are visible in the browser code. They need new passwords before cutover.
- The security fix is still not on live. Phase 2 does not protect live until cutover, so apply it separately.
- If live passwords change during the work, take a new `auth.users` export before cutover.

## Needed from the owner

1. Approval to start Phase 2.
2. Permission for the automated tests to create and delete their own temporary databases on the local server (port 5433).
   They do not use `vme_erp` or `vme_erp_dev`.
3. Demo logins: remove them (recommended), or keep them for development only?
4. The list of labour billing (NMR) logins still in use.
5. `vme_erp_dev` is empty, so steps 2.1 to 2.6 are tested with made-up logins. To prove that **existing** passwords keep working, a copy of
   the live logins (`auth.users`, roles and the employee tables) must be loaded into a local database before cutover. May I use the 2026-12-23
   export for that, on this computer only?
