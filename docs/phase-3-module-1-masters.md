# Phase 3, module 1: Masters (2026-12-24)

**Status: moved and tested locally. Sync is off. Nothing on live was touched. Not committed: you commit.**
Switched off by default; without `VITE_AUTH_MODE=express` the app works with Supabase as before.

## Moved

Departments, designations, areas, locations, items, rates, vendors, company settings with logo upload.

## Tests

| Test | Result |
|---|---|
| Server (types and all tests) | 119 of 119, 14 new for the data endpoint |
| API reads against the database, each of the 14 tables, on a copy of your data | all equal |
| Real browser: add, edit, delete for areas, designations, locations, departments, items | all pass |
| Real browser: rate add, revision with history, delete; vendor add, delete | all pass |
| Saving an existing vendor and the company settings without changes | no stored value changed |
| Logo upload and display | passes |

Not tested: Excel import and Excel/PDF export on these screens, editing under roles other than Admin in the
browser. On the server, one such rule is tested (company settings are Admin only).

## How it works (two changes to the plan)

1. **No screen code changed.** With the new server switched on, the build gives every screen
   `client/src/integrations/api/client.ts` instead of the Supabase client. supabase-js still builds each query and
   sends it to our server. The plan said to replace supabase-js and edit 177 imports; this is less risk.
2. **The database's access rules are used.** Requests run as the `authenticated` role, so each user can see and
   change what they can on live. The plan said to rewrite those rules in Express; they can be tightened later.

Also: the server answers in UTC like Supabase (the local database is set to India time).

## What you will notice

- **Notifications, project lists and staff data in the top bar and sidebar stay empty** until those modules move.
- **The old company logo does not show**: the export has no files. A newly uploaded logo works.
- **A newly uploaded file is saved with a link to this local server.** The final link form must be settled before cutover.
- **Changes by another user appear after a reload**; live updates are not built yet (Masters does not use them).

## Seen in the current app, not changed

- **Cost centres are saved only in the browser**, not in the database. This screen needs no move, and what one
  person enters there nobody else sees. The `cost_centre_master` table holds one row that the screen does not use.

## Next

Module 2 is HR core (employees, attendance, leave and approvals). It is waiting for your OK.
