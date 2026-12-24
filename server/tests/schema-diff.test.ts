import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { diffSnapshots, snapshot } from "../scripts/schema-diff.js";
import { createTestDatabase, type TestDatabase } from "./helpers/db.js";

const DDL = `
  CREATE TYPE public.status AS ENUM ('a', 'b');
  CREATE TABLE public.parent (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), code text UNIQUE, s public.status DEFAULT 'a');
  CREATE TABLE public.child (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                             parent_id uuid REFERENCES public.parent(id) ON DELETE CASCADE,
                             qty numeric(12,3) NOT NULL DEFAULT 0 CHECK (qty >= 0));
  CREATE INDEX child_parent_idx ON public.child (parent_id);
  CREATE VIEW public.v WITH (security_invoker = true) AS SELECT id, code FROM public.parent;
  CREATE FUNCTION public.f(x int) RETURNS int LANGUAGE sql AS 'SELECT x + 1';
  CREATE FUNCTION public.tg() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END $$;
  CREATE TRIGGER child_tg BEFORE INSERT ON public.child FOR EACH ROW EXECUTE FUNCTION public.tg();
  ALTER TABLE public.child ENABLE ROW LEVEL SECURITY;
  CREATE POLICY p ON public.child FOR SELECT USING (true);
`;

async function exec(url: string, sql: string) {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    await c.query(sql);
  } finally {
    await c.end();
  }
}

describe("schema-diff", () => {
  let a: TestDatabase;
  let b: TestDatabase;

  beforeAll(async () => {
    [a, b] = await Promise.all([createTestDatabase("vme_diff_a"), createTestDatabase("vme_diff_b")]);
    await Promise.all([exec(a.url, DDL), exec(b.url, DDL)]);
  });
  afterAll(async () => {
    await Promise.all([a.drop(), b.drop()]);
  });

  it("finds no differences between identical schemas", async () => {
    const [sa, sb] = await Promise.all([snapshot(a.url, ["public"]), snapshot(b.url, ["public"])]);
    expect(diffSnapshots(sa, sb)).toEqual([]);
  });

  it("ignores the outbox capture trigger (a PG-only support object)", async () => {
    await exec(a.url, "CREATE TRIGGER zz_sync_capture AFTER INSERT ON public.parent FOR EACH ROW EXECUTE FUNCTION public.tg()");
    const [sa, sb] = await Promise.all([snapshot(a.url, ["public"]), snapshot(b.url, ["public"])]);
    expect(diffSnapshots(sa, sb)).toEqual([]);
  });

  it("detects each kind of structural change", async () => {
    await exec(
      b.url,
      `ALTER TABLE public.child ALTER COLUMN qty SET DEFAULT 1;
       DROP INDEX public.child_parent_idx;
       ALTER TYPE public.status ADD VALUE 'c';
       CREATE OR REPLACE FUNCTION public.f(x int) RETURNS int LANGUAGE sql AS 'SELECT x + 2';
       DROP POLICY p ON public.child;
       ALTER TABLE public.child DISABLE ROW LEVEL SECURITY;
       CREATE OR REPLACE VIEW public.v WITH (security_invoker = false) AS SELECT id, code FROM public.parent;
       ALTER TABLE public.parent ADD COLUMN extra text;`,
    );
    const [sa, sb] = await Promise.all([snapshot(a.url, ["public"]), snapshot(b.url, ["public"])]);
    const found = diffSnapshots(sa, sb).map((d) => `${d.kind}:${d.key}:${d.change}`);
    expect(found).toEqual(
      expect.arrayContaining([
        "tables:public.child:differs", // default + RLS flag
        "tables:public.parent:differs", // new column
        "indexes:public.child_parent_idx:only-in-a",
        "types:public.status:differs",
        "functions:public.f(x integer):differs",
        "policies:public.child.p:only-in-a",
        "views:public.v:differs",
      ]),
    );
  });
});
