import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createPool, withTransaction, type Pool } from "../config/db.js";
import { runMigrations } from "../db/migrate.js";
import { createTestDatabase, type TestDatabase } from "./helpers/db.js";

const USER = { id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", email: "admin@precast.erp" };

describe("sync outbox capture (0002)", () => {
  let db: TestDatabase;
  let pool: Pool;

  beforeAll(async () => {
    db = await createTestDatabase("vme_outbox");
    await runMigrations({ connectionString: db.url });
    pool = createPool({ DATABASE_URL: db.url, DB_POOL_MAX: 2, DB_STATEMENT_TIMEOUT_MS: 5000 });
    await pool.query(`
      CREATE TABLE public.items (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text, qty numeric);
      CREATE TABLE public.balances (account_id int, period_id int, amount numeric, PRIMARY KEY (account_id, period_id));
      CREATE TABLE public.no_pk (n int);
      -- A business trigger that writes a derived row, like journal_lines -> ledger_balances.
      CREATE FUNCTION public.items_to_balance() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        INSERT INTO public.balances VALUES (1, 1, NEW.qty)
        ON CONFLICT (account_id, period_id) DO UPDATE SET amount = public.balances.amount + EXCLUDED.amount;
        RETURN NEW;
      END $$;
      CREATE TRIGGER items_balance AFTER INSERT ON public.items FOR EACH ROW EXECUTE FUNCTION public.items_to_balance();
      SELECT erp_support.sync_attach('public.items');
      SELECT erp_support.sync_attach('public.balances');
    `);
  });
  beforeEach(async () => {
    // Clear the tables first: those deletes are captured too, then emptied.
    await pool.query("DELETE FROM public.items; DELETE FROM public.balances; TRUNCATE erp_support.sync_outbox;");
  });
  afterAll(async () => {
    await pool.end();
    await db.drop();
  });

  const outbox = async () =>
    (await pool.query("SELECT table_name, op, pk, row_data, actor_id, txid::text FROM erp_support.sync_outbox ORDER BY id")).rows;

  it("captures insert, update and delete with key, row and actor", async () => {
    const id = await withTransaction(pool, USER, async (c) => {
      const { rows } = await c.query("INSERT INTO public.items (name, qty) VALUES ('cement', 5) RETURNING id");
      return rows[0].id as string;
    });
    await withTransaction(pool, USER, (c) => c.query("UPDATE public.items SET qty = 7 WHERE id = $1", [id]));
    await withTransaction(pool, USER, (c) => c.query("DELETE FROM public.items WHERE id = $1", [id]));

    const rows = (await outbox()).filter((r) => r.table_name === "items");
    expect(rows.map((r) => r.op)).toEqual(["INSERT", "UPDATE", "DELETE"]);
    expect(rows.every((r) => r.pk.id === id && r.actor_id === USER.id)).toBe(true);
    expect(rows[1]!.row_data).toMatchObject({ id, name: "cement", qty: 7 });
    expect(rows[2]!.row_data).toBeNull();
  });

  it("captures rows written by other triggers, in the same transaction", async () => {
    await withTransaction(pool, USER, (c) => c.query("INSERT INTO public.items (name, qty) VALUES ('steel', 3)"));
    const rows = await outbox();
    expect(rows.map((r) => `${r.table_name}:${r.op}`)).toEqual(["balances:INSERT", "items:INSERT"]);
    // composite primary key captured as both columns
    expect(rows[0]!.pk).toEqual({ account_id: 1, period_id: 1 });
    expect(new Set(rows.map((r) => r.txid)).size).toBe(1);
  });

  it("writes nothing when the transaction rolls back", async () => {
    await expect(
      withTransaction(pool, USER, async (c) => {
        await c.query("INSERT INTO public.items (name, qty) VALUES ('x', 1)");
        throw new Error("validation failed");
      }),
    ).rejects.toThrow();
    expect(await outbox()).toEqual([]);
  });

  it("is skipped when erp.sync_skip = on (one-time data load)", async () => {
    await withTransaction(pool, null, async (c) => {
      await c.query("SELECT set_config('erp.sync_skip', 'on', true)");
      await c.query("INSERT INTO public.items (name, qty) VALUES ('loaded', 1)");
    });
    expect(await outbox()).toEqual([]);
  });

  it("refuses tables without a primary key", async () => {
    await expect(pool.query("SELECT erp_support.sync_attach('public.no_pk')")).rejects.toThrow(/no primary key/);
  });

  it("detach stops capture", async () => {
    await pool.query("SELECT erp_support.sync_detach('public.balances')");
    await withTransaction(pool, USER, (c) => c.query("INSERT INTO public.items (name, qty) VALUES ('sand', 2)"));
    expect((await outbox()).map((r) => r.table_name)).toEqual(["items"]);
    await pool.query("SELECT erp_support.sync_attach('public.balances')");
  });
});
