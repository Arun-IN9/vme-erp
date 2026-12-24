/** Read and write one table the way the Supabase data API does. Rows are turned into JSON by PostgreSQL, as there. */
import type { PoolClient } from "../../config/db.js";
import { embedColumn, innerConditions, parseEmbed, resolveEmbed, type Relation } from "./embed.js";
import { badRequest, RestError } from "./errors.js";
import { ident, orderBy, Params, selectList, splitList, wholeNumber, where } from "./parse.js";

export interface TableRequest {
  method: "GET" | "HEAD" | "POST" | "PATCH" | "DELETE";
  table: string;
  query: URLSearchParams;
  body: unknown;
  prefer: Set<string>;
  /** `.single()`: exactly one row, returned as an object. */
  single: boolean;
}

export interface Answer {
  status: number;
  /** JSON text, or null for no body. */
  body: string | null;
  contentRange?: string;
}

interface TableInfo {
  columns: Set<string>;
  primaryKey: string[];
}

async function tableInfo(db: PoolClient, table: string): Promise<TableInfo> {
  const { rows } = await db.query<{ name: string; pk: boolean }>(
    `SELECT a.attname AS name, coalesce(a.attnum = ANY(i.indkey), false) AS pk
       FROM pg_attribute a
       JOIN pg_class c ON c.oid = a.attrelid AND c.relnamespace = 'public'::regnamespace
       LEFT JOIN pg_index i ON i.indrelid = c.oid AND i.indisprimary
      WHERE c.relname = $1 AND a.attnum > 0 AND NOT a.attisdropped`,
    [table],
  );
  if (!rows.length) throw new RestError(404, "PGRST205", `Could not find the table 'public.${table}' in the schema cache`);
  return { columns: new Set(rows.map((r) => r.name)), primaryKey: rows.filter((r) => r.pk).map((r) => r.name) };
}

/** Runs a statement whose rows are wanted as one JSON array. */
async function jsonRows(db: PoolClient, sql: string, values: unknown[]): Promise<{ body: string; count: number }> {
  const { rows } = await db.query<{ body: string; count: number }>(
    `${sql.startsWith("WITH") ? `${sql}, _r AS (SELECT * FROM _out)` : `WITH _r AS (${sql})`}
     SELECT coalesce(json_agg(_r), '[]')::text AS body, count(*)::int AS count FROM _r`,
    values,
  );
  return rows[0]!;
}

/** `.single()` answers with the object itself; anything but one row is an error (and the change is undone). */
function shape(result: { body: string; count: number }, single: boolean): string {
  if (!single) return result.body;
  if (result.count !== 1) {
    throw new RestError(406, "PGRST116", "JSON object requested, multiple (or no) rows returned", `The result contains ${result.count} rows`);
  }
  return result.body.slice(1, -1);
}

/** The select of this request: the outer row is `outer_row`, related rows are subqueries. */
async function selection(db: PoolClient, req: TableRequest) {
  const { embeds } = selectList(req.query.get("select"), new Params());
  const relations: Relation[] = [];
  for (const item of embeds) relations.push(await resolveEmbed(db, req.table, parseEmbed(item) ?? fail(item)));
  return {
    relations,
    names: new Set(relations.map((r) => r.embed.name)),
    columns(p: Params): string {
      const own = selectList(req.query.get("select"), p, "outer_row").sql;
      return [own, ...relations.map((r) => embedColumn(r, req.query, p))].filter(Boolean).join(", ");
    },
  };
}
const fail = (item: string): never => {
  throw badRequest(`Unreadable column "${item}"`);
};

async function read(db: PoolClient, req: TableRequest, maxRows: number): Promise<Answer> {
  const sel = await selection(db, req);
  const filterSql = (p: Params) => where(req.query, p, "outer_row", sel.names, innerConditions(sel.relations, req.query, p));
  const p = new Params();
  const columns = sel.columns(p);
  const filter = filterSql(p);
  const order = orderBy(req.query.get("order"), p, "outer_row");
  const offset = wholeNumber(req.query.get("offset"), "offset") ?? 0;
  const limit = Math.min(wholeNumber(req.query.get("limit"), "limit") ?? maxRows, maxRows);
  const from = `FROM public.${ident(req.table)} outer_row`;

  let total: number | null = null;
  if (req.prefer.has("count=exact")) {
    const c = new Params();
    const countFilter = filterSql(c);
    total = (await db.query<{ n: number }>(`SELECT count(*)::int AS n ${from}${countFilter}`, c.values)).rows[0]!.n;
    if (offset > total) throw new RestError(416, "PGRST103", "Requested range not satisfiable", `An offset of ${offset} was requested, but there are only ${total} rows.`);
  }

  const result = await jsonRows(db, `SELECT ${columns} ${from}${filter}${order} LIMIT ${limit} OFFSET ${offset}`, p.values);
  const range = result.count ? `${offset}-${offset + result.count - 1}` : "*";
  return {
    status: total !== null && result.count < total ? 206 : 200,
    body: req.method === "HEAD" ? null : shape(result, req.single),
    contentRange: `${range}/${total ?? "*"}`,
  };
}

/** The columns an insert or update writes: the `columns` parameter, or every key present in the body. */
function writtenColumns(req: TableRequest, rows: Record<string, unknown>[], info: TableInfo): string[] {
  const listed = req.query.get("columns");
  const names = listed
    ? splitList(listed).map((c) => c.trim().replace(/^"(.*)"$/s, "$1"))
    : [...new Set(rows.flatMap((r) => Object.keys(r)))];
  for (const name of names) {
    if (!info.columns.has(name)) throw new RestError(400, "PGRST204", `Could not find the '${name}' column of '${req.table}' in the schema cache`);
  }
  return names;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

async function write(db: PoolClient, req: TableRequest): Promise<Answer> {
  const info = await tableInfo(db, req.table);
  const table = `public.${ident(req.table)}`;
  const wantRows = req.prefer.has("return=representation");
  const count = req.prefer.has("count=exact");
  const p = new Params();
  let statement: string;

  if (req.method === "POST") {
    const rows = Array.isArray(req.body) ? req.body : [req.body];
    if (!rows.every(isObject)) throw badRequest("The body must be an object or a list of objects", "PGRST102");
    const names = writtenColumns(req, rows, info);
    const cols = names.map(ident).join(", ");
    statement = names.length
      ? `INSERT INTO ${table} AS t (${cols}) SELECT ${cols} FROM json_populate_recordset(NULL::${table}, ${p.add(JSON.stringify(rows))}::json)`
      : rows.length === 1
        ? `INSERT INTO ${table} AS t DEFAULT VALUES`
        : `INSERT INTO ${table} AS t SELECT * FROM ${table} WHERE false`;

    const merge = req.prefer.has("resolution=merge-duplicates");
    if (merge || req.prefer.has("resolution=ignore-duplicates")) {
      const target = req.query.get("on_conflict")?.split(",").map((c) => c.trim()) ?? info.primaryKey;
      const on = target.length ? ` (${target.map(ident).join(", ")})` : "";
      statement +=
        merge && on && names.length
          ? ` ON CONFLICT${on} DO UPDATE SET ${names.map((n) => `${ident(n)} = EXCLUDED.${ident(n)}`).join(", ")}`
          : ` ON CONFLICT${on} DO NOTHING`;
    }
  } else {
    let set = "";
    if (req.method === "PATCH") {
      if (!isObject(req.body)) throw badRequest("The body must be an object", "PGRST102");
      const names = writtenColumns(req, [req.body], info);
      if (!names.length) return { status: wantRows ? 200 : 204, body: wantRows ? shape({ body: "[]", count: 0 }, req.single) : null };
      set = `SET ${names.map((n) => `${ident(n)} = _b.${ident(n)}`).join(", ")}
             FROM (SELECT * FROM json_populate_record(NULL::${table}, ${p.add(JSON.stringify(req.body))}::json)) _b`;
    }
    const filter = where(req.query, p);
    // As on Supabase: never change or delete a whole table by accident.
    if (!filter) throw new RestError(400, "21000", `${req.method === "PATCH" ? "UPDATE" : "DELETE"} requires a WHERE clause`);
    statement = req.method === "PATCH" ? `UPDATE ${table} AS t ${set}${filter}` : `DELETE FROM ${table} AS t${filter}`;
  }

  const created = req.method === "POST" ? 201 : 200;
  if (!wantRows) {
    const done = await db.query(statement, p.values);
    return { status: req.method === "POST" ? 201 : 204, body: null, contentRange: count ? `*/${done.rowCount ?? 0}` : undefined };
  }

  const sel = await selection(db, req);
  const columns = sel.columns(p);
  const order = orderBy(req.query.get("order"), p, "outer_row");
  const result = await jsonRows(db, `WITH _w AS (${statement} RETURNING t.*), _out AS (SELECT ${columns} FROM _w outer_row${order})`, p.values);
  return { status: created, body: shape(result, req.single), contentRange: count ? `*/${result.count}` : undefined };
}

export const runTableRequest = (db: PoolClient, req: TableRequest, maxRows: number): Promise<Answer> =>
  req.method === "GET" || req.method === "HEAD" ? read(db, req, maxRows) : write(db, req);
