/**
 * Related rows in a select: one parent row (`type:hr_leave_types(name)`, a foreign key from the table being
 * read) or the list of child rows (`lines:work_order_lines(*)`, a foreign key pointing at it), nested to any
 * depth. `!inner` also drops rows without a match; `!column` or `!constraint` picks one of several keys.
 */
import type { PoolClient } from "../../config/db.js";
import { TABLES } from "../../config/tables.js";
import { badRequest, RestError } from "./errors.js";
import { condition, ident, Params, selectList } from "./parse.js";

export interface Embed {
  /** The key in the answer, and the name filters use. */
  name: string;
  /** A table name, or the foreign key column. */
  target: string;
  inner: boolean;
  hint: string | null;
  columns: string;
}
export interface Relation {
  embed: Embed;
  table: string;
  column: string;
  refColumn: string;
  /** Child rows: answered as a list, `[]` when there are none. */
  many: boolean;
  nested: Relation[];
}

const MAX_DEPTH = 5;

/** `alias:target!inner(cols)`, or null when the item is an ordinary column. */
export function parseEmbed(item: string): Embed | null {
  const m = /^(?:(\w+):)?(\w+)((?:!\w+)*)\((.*)\)$/s.exec(item);
  if (!m) return null;
  const [, alias, target, hints, columns] = m;
  const words = hints!.split("!").filter(Boolean);
  const named = words.filter((w) => w !== "inner" && w !== "left");
  if (named.length > 1) throw badRequest(`"${hints}" is not supported`);
  return { name: alias ?? target!, target: target!, inner: words.includes("inner"), hint: named[0] ?? null, columns: columns! };
}

interface Key {
  table: string;
  column: string;
  ref: string;
  many: boolean;
  constraint: string;
}

/**
 * Foreign keys that connect `table` with `target`. A view has no keys of its own: as Supabase does, a column it
 * takes over from a table under the same name keeps that table's key.
 */
const KEYS = `
  WITH fk AS (
    SELECT p.relname AS child, a.attname AS child_column, r.relname AS parent, ra.attname AS parent_column, c.conname
      FROM pg_constraint c
      JOIN pg_class p ON p.oid = c.conrelid AND p.relnamespace = 'public'::regnamespace
      JOIN pg_class r ON r.oid = c.confrelid AND r.relnamespace = 'public'::regnamespace
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
      JOIN pg_attribute ra ON ra.attrelid = c.confrelid AND ra.attnum = c.confkey[1]
     WHERE c.contype = 'f' AND cardinality(c.conkey) = 1),
  -- The tables a view reads, from the catalog (information_schema shows them to their owner only).
  view_fk AS (
    SELECT DISTINCT v.relname AS child, fk.child_column, fk.parent, fk.parent_column, fk.conname
      FROM pg_class v
      JOIN pg_rewrite w ON w.ev_class = v.oid
      JOIN pg_depend d ON d.classid = 'pg_rewrite'::regclass AND d.objid = w.oid AND d.refclassid = 'pg_class'::regclass
      JOIN pg_class base ON base.oid = d.refobjid AND base.oid <> v.oid
      JOIN fk ON fk.child = base.relname
      JOIN pg_attribute k ON k.attrelid = v.oid AND k.attname = fk.child_column AND NOT k.attisdropped
     WHERE v.relnamespace = 'public'::regnamespace AND v.relkind IN ('v', 'm') AND v.relname = $1)
  SELECT parent AS table, child_column AS column, parent_column AS ref, false AS many, conname AS constraint
    FROM (SELECT * FROM fk WHERE child = $1 UNION SELECT * FROM view_fk) one WHERE parent = $2 OR child_column = $2
  UNION ALL
  SELECT child, child_column, parent_column, true, conname FROM fk WHERE parent = $1 AND child = $2 AND child <> parent`;

export async function resolveEmbed(db: PoolClient, table: string, embed: Embed, depth = 1): Promise<Relation> {
  const { rows } = await db.query<Key>(KEYS, [table, embed.target]);
  const matching = embed.hint ? rows.filter((r) => r.column === embed.hint || r.constraint === embed.hint) : rows;
  // Several tables under one view can offer the very same key; that is one relationship.
  const distinct = new Map(matching.map((r) => [`${r.table}.${r.column}.${r.ref}.${r.many}`, r]));
  if (distinct.size !== 1) {
    throw new RestError(400, "PGRST200", `Could not find a single relationship between '${table}' and '${embed.target}' in the schema cache`);
  }
  const found = [...distinct.values()][0]!;
  if (!TABLES.has(found.table)) throw new RestError(404, "PGRST205", `The table "${found.table}" is not on the new server yet`);
  const nested: Relation[] = [];
  for (const item of selectList(embed.columns, new Params()).embeds) {
    const child = parseEmbed(item);
    if (!child) throw badRequest(`Unreadable column "${item}"`);
    if (depth >= MAX_DEPTH) throw badRequest("Related tables are nested too deeply");
    nested.push(await resolveEmbed(db, found.table, child, depth + 1));
  }
  return { embed, table: found.table, column: found.column, refColumn: found.ref, many: found.many, nested };
}

/** The FROM … WHERE part that finds the related rows of `parent`, with that relation's own filters. */
function lookup(rel: Relation, parent: string, depth: number, query: URLSearchParams, p: Params): string {
  const t = `_r${depth}`;
  const parts = [
    rel.many ? `${t}.${ident(rel.column)} = ${parent}.${ident(rel.refColumn)}` : `${t}.${ident(rel.refColumn)} = ${parent}.${ident(rel.column)}`,
  ];
  // Filters such as `type.code=eq.X` name a relation of the outer row only.
  if (depth === 1) {
    for (const [key, value] of query) {
      const [name, column, ...more] = key.split(".");
      if (name === rel.embed.name && column && !more.length) parts.push(condition(column, value, p, false, t));
    }
  }
  for (const child of rel.nested) if (child.embed.inner) parts.push(`EXISTS (SELECT 1 ${lookup(child, t, depth + 1, query, p)})`);
  return `FROM public.${ident(rel.table)} ${t} WHERE ${parts.join(" AND ")}`;
}

function column(rel: Relation, parent: string, depth: number, query: URLSearchParams, p: Params): string {
  const t = `_r${depth}`;
  const own = selectList(rel.embed.columns, p, t).sql;
  const list = [own, ...rel.nested.map((child) => column(child, t, depth + 1, query, p))].filter(Boolean).join(", ");
  const rows = `SELECT ${list} ${lookup(rel, parent, depth, query, p)}`;
  const value = rel.many ? `coalesce((SELECT json_agg(_e) FROM (${rows}) _e), '[]')` : `(SELECT row_to_json(_e) FROM (${rows}) _e)`;
  return `${value} AS ${ident(rel.embed.name)}`;
}

export const embedColumn = (rel: Relation, query: URLSearchParams, p: Params): string => column(rel, "outer_row", 1, query, p);

/** Conditions `!inner` adds to the outer query. */
export const innerConditions = (relations: Relation[], query: URLSearchParams, p: Params): string[] =>
  relations.filter((r) => r.embed.inner).map((r) => `EXISTS (SELECT 1 ${lookup(r, "outer_row", 1, query, p)})`);
