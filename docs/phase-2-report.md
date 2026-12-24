# Phase 2 report: login and user administration on our own server

**Status (2026-12-24): built and tested locally. Sync is off. Nothing on live was touched. Not committed: you commit.**
The new login is off by default (`VITE_AUTH_MODE`). Without that setting the app uses the old Supabase login.

## What works now

| Step | Result |
|---|---|
| 2.1 Login | One login box for labour billing, username, employee code and email. Wrong password = 401, database down = 503 "server busy". After 8 wrong attempts from one address the login waits 15 minutes. |
| 2.2 Session | 15-minute access token, kept in memory only. Refresh token in a protected cookie, 30 days. Reusing an old refresh token ends the session. Logout works at once. |
| 2.3 Employee link | The employee comes from the login on the server. Codes sent by the browser and roles written in user metadata are ignored. |
| 2.4 Passwords | Change own password. Old plain-text passwords become bcrypt at the next login. |
| 2.5 Administration | Users, roles, passwords, labour billing logins and module permissions. Admin only. Every change is logged in `erp_support.auth_events`, without passwords. |
| 2.6 Screens | Login, access check, top bar, sidebar, My Settings, User Management, Roles & Permissions, NMR page. |

New database file: `server/db/migrations/0005_auth_events.sql` (one support table, no business table changed).
`vme_erp` now has migrations 0000 to 0005 and no business data.

## Tests

- Server: 105 of 105 pass, 52 of them new for login and administration.
- Real browser, made-up logins: 33 of 33 checks pass (every login kind, refusals, admin pages, password change, server down).
- **Your real logins** (copy of the 2026-12-23 export in a separate local database, deleted afterwards, counts only):
  all 13 labour billing logins work; active employees still on their default password get in and inactive ones are refused;
  60 of 60 sampled Supabase password hashes can be read, so existing passwords keep working.
  I could not test passwords that people chose themselves, because nobody knows them.
- In the new mode the browser files contain none of the old built-in passwords.

## What changes for people (only when the new login is switched on)

1. **Demo logins stop working.** 4 of the 12 were used in the two weeks before the export. **QC Team has only a demo login**, so
   that team needs a personal login first. 4 Admins with their own login remain.
2. **Only Admin can manage users.** Today HR Admin, Management and people with the module permission can too.
3. An Admin can no longer change their own role.
4. Employees can no longer get in with the built-in Supabase password.
5. The second login card on the NMR page is replaced by a link to the login page.

## Problems found in the old system (still true on live)

1. **Employee logins can be guessed.** 1,276 of 1,278 employee accounts have a Supabase password built from the employee code by a
   pattern that is readable in the browser code. In a sample of 300 employees, 295 still use their employee code as their HR password.
2. **All 13 labour billing logins** still use the built-in password. In the code of the NMR page, that password lets a signed-in user open **any** department,
   even after the department's own password is changed.

The new login closes the pattern and the master password. It does **not** fix employees who still use their code as password:
please decide whether they must choose a new one at first login.

## Limits

- Data screens still use Supabase until Phase 3. With the new login on they stay empty, so it is for development only.
- To try it, follow "Try the new login in the browser" in `server/README.md`. Set all three lines: the third keeps the screens away from live.
- `/configurator` has its own sign-in form (`cloud-configs.tsx`); it moves with its module in Phase 13.
- The face-attendance kiosk is unchanged.
- At cutover, take a fresh export of the logins.

## Needed from you

1. P5: decisions in `p5-subcontractor-billing-change.md`.
2. Who gets a personal login instead of a demo login, first of all QC Team.
3. The labour billing (NMR) login list, with new passwords.
4. Must employees who still use their code as password choose a new one at first login? (recommended: yes)
5. Is "Admin only" right for user management, or should HR Admin reset employee passwords too?
6. Approval for Phase 3.
