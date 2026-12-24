/**
 * Compare the database structure of two PostgreSQL databases.
 *
 *   npx tsx scripts/schema-diff.ts --a <url> --b <url> [--schemas public] [--json]
 *
 * Typical use: --a = the PG17 database built by our migrations,
 *              --b = a scratch database where the live Supabase dump was restored.
 * Exit code 0 = identical, 1 = differences (printed), 2 = error.
 *
 * Compared per schema: tables (columns in order, types, NOT NULL, defaults,
 * identity, generated), constraints, indexes, views (definition + options),
 * sequences, enums and other types, functions (full definition), triggers,
 * RLS flags and policies. Support objects of this backend (the zz_sync_capture
 * trigger) are ignored. Data and grants are not compared.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

export type Snapshot = Record<string, Map<string, string>>;

const IGNORED_TRIGGERS = new Set(["zz_sync_capture"]);

const QUERIES: Record<string, string> = {
  tables: `
    SELECT n.nspname || '.' || c.relname AS key,
           c.relkind::text
             || ' rls=' || c.relrowsecurity || ' force_rls=' || c.relforcerowsecurity
             || ' cols=[' || coalesce((
                  SELECT string_agg(
                           a.attname || ' ' || format_type(a.atttypid, a.atttypmod)
                           || CASE WHEN a.attnotnull THEN ' not null' ELSE '' END
                           || CASE WHEN a.attidentity <> '' THEN ' identity(' || a.attidentity::text || ')' ELSE '' END
                           || CASE WHEN a.attgenerated <> '' THEN ' generated(' || pg_get_expr(d.adbin, d.adrelid) || ')'
                                   WHEN d.adbin IS NOT NULL THEN ' default ' || pg_get_expr(d.adbin, d.adrelid) ELSE '' END
                           || CASE WHEN a.attcollation <> 0 AND a.attcollation <> t.typcollation
                                   THEN ' collate ' || (SELECT collname FROM pg_collation WHERE oid = a.attcollation) ELSE '' END,
                           ', ' ORDER BY a.attnum)
                  FROM pg_attribute a
                  JOIN pg_type t ON t.oid = a.atttypid
                  LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
                  WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped), '') || ']'
             AS def
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind IN ('r', 'p', 'f') AND n.nspname = ANY($1)`,
  constraints: `
    SELECT n.nspname || '.' || cl.relname || '.' || co.conname AS key,
           pg_get_constraintdef(co.oid, true)
             || CASE WHEN co.condeferrable THEN ' deferrable' ELSE '' END
             || CASE WHEN co.condeferred THEN ' initially deferred' ELSE '' END AS def
    FROM pg_constraint co
    JOIN pg_class cl ON cl.oid = co.conrelid
    JOIN pg_namespace n ON n.oid = cl.relnamespace
    WHERE n.nspname = ANY($1)`,
  indexes: `
    SELECT n.nspname || '.' || ic.relname AS key, pg_get_indexdef(ic.oid) AS def
    FROM pg_index i
    JOIN pg_class ic ON ic.oid = i.indexrelid
    JOIN pg_namespace n ON n.oid = ic.relnamespace
    WHERE n.nspname = ANY($1)`,
  views: `
    SELECT n.nspname || '.' || c.relname AS key,
           c.relkind::text || ' options=' || coalesce(array_to_string(c.reloptions, ','), '')
             || E'\\n' || pg_get_viewdef(c.oid, true) AS def
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind IN ('v', 'm') AND n.nspname = ANY($1)`,
  sequences: `
    SELECT n.nspname || '.' || c.relname AS key,
           format_type(s.seqtypid, NULL) || ' start=' || s.seqstart || ' inc=' || s.seqincrement
             || ' min=' || s.seqmin || ' max=' || s.seqmax || ' cache=' || s.seqcache || ' cycle=' || s.seqcycle
             || ' owned_by=' || coalesce((
                  SELECT dc.relname || '.' || da.attname
                  FROM pg_depend dp
                  JOIN pg_class dc ON dc.oid = dp.refobjid
                  JOIN pg_attribute da ON da.attrelid = dp.refobjid AND da.attnum = dp.refobjsubid
                  WHERE dp.objid = c.oid AND dp.deptype IN ('a', 'i') LIMIT 1), '-') AS def
    FROM pg_sequence s
    JOIN pg_class c ON c.oid = s.seqrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = ANY($1)`,
  types: `
    SELECT n.nspname || '.' || t.typname AS key,
           CASE t.typtype
             WHEN 'e' THEN 'enum(' || (SELECT string_agg(quote_literal(e.enumlabel), ',' ORDER BY e.enumsortorder)
                                        FROM pg_enum e WHERE e.enumtypid = t.oid) || ')'
             WHEN 'd' THEN 'domain ' || format_type(t.typbasetype, t.typtypmod)
                           || coalesce(' ' || (SELECT string_agg(pg_get_constraintdef(c.oid), ' ' ORDER BY c.conname)
                                               FROM pg_constraint c WHERE c.contypid = t.oid), '')
             WHEN 'c' THEN 'composite(' || (SELECT string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod), ', ' ORDER BY a.attnum)
                                             FROM pg_attribute a WHERE a.attrelid = t.typrelid AND a.attnum > 0 AND NOT a.attisdropped) || ')'
             ELSE t.typtype::text
           END AS def
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = ANY($1)
      AND t.typtype IN ('e', 'd', 'c')
      AND (t.typrelid = 0 OR (SELECT relkind FROM pg_class WHERE oid = t.typrelid) = 'c')`,
  functions: `
    SELECT n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' AS key,
           pg_get_functiondef(p.oid) AS def
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = ANY($1) AND p.prokind IN ('f', 'p', 'w')
      AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')`,
  triggers: `
    SELECT n.nspname || '.' || c.relname || '.' || tg.tgname AS key,
           pg_get_triggerdef(tg.oid, true) || ' enabled=' || tg.tgenabled::text AS def
    FROM pg_trigger tg
    JOIN pg_class c ON c.oid = tg.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = ANY($1) AND NOT tg.tgisinternal`,
  policies: `
    SELECT schemaname || '.' || tablename || '.' || policyname AS key,
           permissive || ' ' || cmd || ' to ' || array_to_string(roles, ',')
             || ' using(' || coalesce(qual, '') || ') check(' || coalesce(with_check, '') || ')' AS def
    FROM pg_policies
    WHERE schemaname = ANY($1)`,
};

export async function snapshot(connectionString: string, schemas: string[]): Promise<Snapshot> {
  const client = new pg.Client({ connectionString, application_name: "vme-erp-schema-diff" });
  await client.connect();
  try {
    const snap: Snapshot = {};
    for (const [kind, sql] of Object.entries(QUERIES)) {
      const { rows } = await client.query<{ key: string; def: string }>(sql, [schemas]);
      const map = new Map<string, string>();
      for (const r of rows) {
        if (kind === "triggers" && IGNORED_TRIGGERS.has(r.key.split(".").pop()!)) continue;
        map.set(r.key, r.def);
      }
      snap[kind] = map;
    }
    return snap;
  } finally {
    await client.end();
  }
}

export interface Difference {
  kind: string;
  key: string;
  change: "only-in-a" | "only-in-b" | "differs";
  a?: string;
  b?: string;
}

export function diffSnapshots(a: Snapshot, b: Snapshot): Difference[] {
  const out: Difference[] = [];
  for (const kind of Object.keys(QUERIES)) {
    const ma = a[kind] ?? new Map();
    const mb = b[kind] ?? new Map();
    for (const [key, def] of ma) {
      if (!mb.has(key)) out.push({ kind, key, change: "only-in-a", a: def });
      else if (mb.get(key) !== def) out.push({ kind, key, change: "differs", a: def, b: mb.get(key) });
    }
    for (const [key, def] of mb) {
      if (!ma.has(key)) out.push({ kind, key, change: "only-in-b", b: def });
    }
  }
  return out.sort((x, y) => (x.kind + x.key).localeCompare(y.kind + y.key));
}

// --- CLI ---------------------------------------------------------------------
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  await import("dotenv/config");
  const argv = process.argv.slice(2);
  const arg = (name: string) => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const a = arg("--a") ?? process.env.DATABASE_URL;
  const b = arg("--b") ?? process.env.SCHEMA_REFERENCE_URL;
  const schemas = (arg("--schemas") ?? "public").split(",").map((s) => s.trim());
  if (!a || !b) {
    console.error("usage: tsx scripts/schema-diff.ts --a <url> --b <url> [--schemas public,auth] [--json]");
    process.exit(2);
  }
  try {
    const [sa, sb] = await Promise.all([snapshot(a, schemas), snapshot(b, schemas)]);
    const diffs = diffSnapshots(sa, sb);
    if (argv.includes("--json")) {
      console.log(JSON.stringify(diffs, null, 2));
    } else {
      const counts = Object.fromEntries(Object.entries(sa).map(([k, m]) => [k, m.size]));
      console.log(`schemas: ${schemas.join(", ")}`);
      console.log(`A objects: ${JSON.stringify(counts)}`);
      for (const d of diffs) {
        console.log(`\n[${d.kind}] ${d.key}: ${d.change}`);
        if (d.a) console.log(`  A: ${d.a.replace(/\s+/g, " ").slice(0, 400)}`);
        if (d.b) console.log(`  B: ${d.b.replace(/\s+/g, " ").slice(0, 400)}`);
      }
      console.log(diffs.length === 0 ? "\nNo differences." : `\n${diffs.length} difference(s).`);
    }
    process.exit(diffs.length === 0 ? 0 : 1);
  } catch (err) {
    console.error((err as Error).message);
    process.exit(2);
  }
}
