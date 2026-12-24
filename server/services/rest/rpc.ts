/** Calls one allow-listed SQL function with named arguments, like supabase.rpc(). */
import type { PoolClient } from "../../config/db.js";
import { badRequest, RestError } from "./errors.js";
import { ident, Params } from "./parse.js";
import type { Answer } from "./table.js";

export async function runRpc(db: PoolClient, name: string, args: unknown): Promise<Answer> {
  if (typeof args !== "object" || args === null || Array.isArray(args)) throw badRequest("The arguments must be an object", "PGRST102");
  const given = Object.entries(args);
  const { rows } = await db.query<{ names: string[] | null; types: string[]; defaults: number; set: boolean; returns: string; kind: string }>(
    `SELECT p.proargnames[1:p.pronargs] AS names,
            ARRAY(SELECT format_type(a, NULL) FROM unnest(p.proargtypes) a) AS types,
            p.pronargdefaults AS defaults, p.proretset AS set, format_type(p.prorettype, NULL) AS returns, t.typtype AS kind
       FROM pg_proc p JOIN pg_type t ON t.oid = p.prorettype
      WHERE p.pronamespace = 'public'::regnamespace AND p.proname = $1`,
    [name],
  );
  // Among overloads, the one whose parameters cover the given names and lack none without a default.
  const fn = rows.find((f) => {
    const names = f.names ?? [];
    return given.every(([k]) => names.includes(k)) && names.slice(0, f.types.length - f.defaults).every((n) => given.some(([k]) => k === n));
  });
  if (!fn) throw new RestError(404, "PGRST202", `Could not find the function public.${name} with these arguments in the schema cache`);

  const p = new Params();
  const list = given.map(([key, value]) => {
    const type = fn.types[fn.names!.indexOf(key)]!;
    const json = type === "json" || type === "jsonb";
    const array = type.endsWith("[]") && Array.isArray(value);
    const sent = value === null || array ? value : json || typeof value === "object" ? JSON.stringify(value) : String(value);
    return `${ident(key)} => ${p.add(sent)}::${type}`;
  });
  const call = `public.${ident(name)}(${list.join(", ")})`;

  if (fn.returns === "void") {
    await db.query(`SELECT ${call}`, p.values);
    return { status: 204, body: null };
  }
  const rowType = fn.kind === "c" || fn.returns === "record";
  const sql = fn.set
    ? `SELECT coalesce(json_agg(${rowType ? "_r" : "_r.v"}), '[]')::text AS body FROM ${call} AS _r${rowType ? "" : "(v)"}`
    : rowType
      ? `SELECT row_to_json(_r)::text AS body FROM ${call} AS _r`
      : `SELECT to_json(${call})::text AS body`;
  const result = await db.query<{ body: string | null }>(sql, p.values);
  return { status: 200, body: result.rows[0]?.body ?? "null" };
}
