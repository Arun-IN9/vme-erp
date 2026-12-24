# Supabase sync: plan (2026-12-24)

**Status: proposal. Nothing here is built, deployed or switched on.** It follows the design in `MIGRATION.md` §D6.

## What the sync does
One direction only: changes saved on the new server are copied to Supabase. A save succeeds when the local database
commits; if Supabase is down, the change waits in a queue. Nothing is copied from Supabase back to the new server.

## Where things stand
| Part | State |
|---|---|
| Queue table and capture function (`0002_sync_outbox.sql`) | In the database |
| Capture triggers on the tables | **Not attached to any table.** Nothing has been queued |
| Worker that sends the queue | Not written |
| Receiving function `erp-sync` | Not written |
| Compare script (local against Supabase) | Not written |
| Setting | `SYNC_ENABLED=false` |

## Read this before approving
1. **If people still work in the Lovable app, one-way sync can overwrite their work.** Sync to live only from the
   moment everyone saves through the new server.
2. **Local `vme_erp` is a snapshot of 2026-12-23.** It must never be synced to live. Cutover needs a fresh export,
   loaded into an empty database, with capture switched on only after the load.
3. Changes made locally before capture is on are not queued and will not be copied later.
4. The receiving function writes with full database rights. Its shared secret is as sensitive as an admin password.

## Steps (test Supabase project only; each ends with a report and your approval)
| Step | Work | Done when |
|---|---|---|
| 1 | You create an empty test project. Load the schema, the Section C SQL (`docs/sql/`) and **made-up data** | The schema comparison shows no differences |
| 2 | Trial: can the function switch off Supabase's own triggers (`session_replication_role = replica`) on Lovable Cloud? | Yes, or a written per-table fallback. Without this, journals, stock and audit rows would be created twice |
| 3 | Attach capture triggers (new add-only migration) | Every change, including rows made by database triggers, appears in the queue; a rolled-back save leaves nothing |
| 4 | Write `erp-sync`: signed requests, fixed table list, one transaction per save, insert-or-update and delete by key | Rejects a wrong or old signature; the same batch sent twice changes nothing |
| 5 | Write the worker: in order, grouped by save, retries, parked failures that can be replayed | Test project stopped and started again: nothing lost or duplicated |
| 6 | Logins: new users and password changes, with the same user id | A user created locally can sign in on the test project |
| 7 | Uploaded files (the four buckets) | A file added locally opens on the test project |
| 8 | Compare script: row counts, money and quantity totals, latest change per table | Every module's saves compare clean |

`project_elements_backup` has no primary key, so it cannot be copied by key. It stays out unless you need it.

## Cutover, later and separately
Needs all of: security fixes done (`docs/phase-3-security-plan.md`), a fresh export, a tested way back to the Lovable
app, and your explicit go-ahead. Not part of this approval.

## How to undo
Set `SYNC_ENABLED=false` and stop the worker: saves keep working and wait in the queue. Triggers can be detached with
`erp_support.sync_detach`. The test project can be deleted.

## Questions before step 1
1. Will you create a test project, and can functions and secrets be deployed to it?
2. Is made-up data in the test project acceptable? (Recommended: no real client data there.)
3. After cutover, will anything still write to Supabase directly: the Lovable app, the face kiosk, outside tools?
4. Do you want the sync at all if the Lovable app is to be retired at cutover? It is mainly useful as a fallback copy.
