/**
 * The part of the Supabase (PostgREST) URL language the app uses, turned into parameterized SQL.
 * Identifiers are always quoted and values are always $n parameters.
 * Anything not understood is an error, never ignored: a dropped filter would change the result.
 */
import { badRequest } from "./errors.js";

export const ident = (name: string): string => {
  if (!name || name.includes("\0")) throw badRequest("Empty or invalid name");
  return `"${name.replaceAll('"', '""')}"`;
};

/** Collects values and hands out their $n placeholders. */
export class Params {
  readonly values: unknown[] = [];
  add(v: unknown): string {
    this.values.push(v);
    return `$${this.values.length}`;
  }
}

/** Splits at top-level commas: not inside "quotes", (brackets) or {braces}. */
export function splitList(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quoted = false;
  let part = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === "\\" && i + 1 < text.length) {
        part += ch + text[++i];
        continue;
      }
      if (ch === '"') quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === "(" || ch === "{") depth++;
    else if (ch === ")" || ch === "}") depth--;
    else if (ch === "," && depth === 0) {
      out.push(part);
      part = "";
      continue;
    }
    part += ch;
  }
  out.push(part);
  return out;
}

const unquote = (v: string): string =>
  v.length >= 2 && v.startsWith('"') && v.endsWith('"') ? v.slice(1, -1).replace(/\\(.)/g, "$1") : v;

/** `col`, `col->key` or `col->>key`, against table alias t. */
function columnRef(text: string, p: Params, alias = "t"): string {
  const parts = text.split(/(->>|->)/);
  let sql = `${alias}.${ident(parts[0]!.trim())}`;
  for (let i = 1; i < parts.length; i += 2) {
    const key = parts[i + 1]!.trim();
    sql += `${parts[i]}${/^\d+$/.test(key) ? `${p.add(Number(key))}::int` : `${p.add(key)}::text`}`;
  }
  return sql;
}

const COMPARE: Record<string, string> = { eq: "=", neq: "<>", gt: ">", gte: ">=", lt: "<", lte: "<=", like: "LIKE", ilike: "ILIKE" };

/** One filter: `eq.5`, `not.in.(a,b)`, `is.null`. */
export function condition(column: string, expr: string, p: Params, inLogic = false, alias = "t"): string {
  let rest = expr;
  let negate = false;
  if (rest.startsWith("not.")) {
    negate = true;
    rest = rest.slice(4);
  }
  const dot = rest.indexOf(".");
  if (dot < 0) throw badRequest(`Unreadable filter on "${column}"`);
  const op = rest.slice(0, dot);
  const raw = rest.slice(dot + 1);
  const value = inLogic ? unquote(raw) : raw; // only and()/or() lists quote single values
  const col = columnRef(column, p, alias);
  let sql: string;

  if (op === "like" || op === "ilike") sql = `${col} ${COMPARE[op]} ${p.add(value.replaceAll("*", "%"))}`;
  else if (op in COMPARE) sql = `${col} ${COMPARE[op]} ${p.add(value)}`;
  else if (op === "is") {
    const word = value.toLowerCase();
    if (!["null", "true", "false", "unknown"].includes(word)) throw badRequest(`"is" accepts null, true, false or unknown`);
    sql = `${col} IS ${word.toUpperCase()}`;
  } else if (op === "in") {
    const m = /^\((.*)\)$/s.exec(raw);
    if (!m) throw badRequest(`"in" needs a list in brackets`);
    const items = m[1] === "" ? [] : splitList(m[1]!).map(unquote);
    sql = items.length ? `${col} IN (${items.map((v) => p.add(v)).join(", ")})` : "false";
  } else if (op === "cs" || op === "cd" || op === "ov") {
    sql = `${col} ${{ cs: "@>", cd: "<@", ov: "&&" }[op]} ${p.add(value)}`;
  } else throw badRequest(`Filter "${op}" is not supported`);

  return negate ? `NOT (${sql})` : sql;
}

/** The body of or=(…) / and=(…), which may nest. */
export function logic(joiner: "or" | "and", text: string, negate: boolean, p: Params, alias = "t"): string {
  const m = /^\((.*)\)$/s.exec(text);
  if (!m) throw badRequest(`"${joiner}" needs conditions in brackets`);
  const parts = splitList(m[1]!).map((raw) => {
    const item = raw.trim();
    const nested = /^(not\.)?(and|or)(\(.*\))$/s.exec(item);
    if (nested) return logic(nested[2] as "or" | "and", nested[3]!, Boolean(nested[1]), p, alias);
    const dot = item.indexOf(".");
    if (dot < 1) throw badRequest(`Unreadable condition "${item}"`);
    return condition(item.slice(0, dot), item.slice(dot + 1), p, true, alias);
  });
  const sql = `(${parts.join(joiner === "or" ? " OR " : " AND ")})`;
  return negate ? `NOT ${sql}` : sql;
}

const RESERVED = new Set(["select", "order", "limit", "offset", "on_conflict", "columns"]);

/** WHERE clause from every query parameter that is a filter. Empty string = no filter. */
export function where(query: URLSearchParams, p: Params, alias = "t", embedded: ReadonlySet<string> = new Set(), extra: string[] = []): string {
  const parts: string[] = [...extra];
  for (const [key, value] of query) {
    if (RESERVED.has(key)) continue;
    const group = /^(not\.)?(and|or)$/.exec(key);
    if (group) parts.push(logic(group[2] as "or" | "and", value, Boolean(group[1]), p, alias));
    else if (key.includes(".") && !key.includes("->")) {
      if (!embedded.has(key.split(".")[0]!)) throw badRequest(`"${key}" filters a related table that is not selected`);
    } else parts.push(condition(key, value, p, false, alias));
  }
  return parts.length ? ` WHERE ${parts.join(" AND ")}` : "";
}

const CASTS = new Set(["text", "int", "integer", "bigint", "numeric", "float8", "date", "timestamp", "timestamptz", "boolean", "uuid", "json", "jsonb"]);

/** The columns of a select. Related tables are returned separately, for the caller to resolve. */
export function selectList(text: string | null, p: Params, alias = "t"): { sql: string; embeds: string[] } {
  const items = splitList((text ?? "*").replace(/\s+(?=(?:[^"]*"[^"]*")*[^"]*$)/g, ""));
  const embeds: string[] = [];
  const columns = items.flatMap((item) => {
    if (item === "*") return [`${alias}.*`];
    if (item.includes("(")) {
      embeds.push(item);
      return [];
    }
    const m = /^(?:([^:]+):(?!:))?(.+?)(?:::(\w+))?$/.exec(item);
    if (!m) throw badRequest(`Unreadable column "${item}"`);
    const [, as, column, cast] = m;
    if (cast && !CASTS.has(cast)) throw badRequest(`Unsupported type "${cast}"`);
    const sql = `${columnRef(unquote(column!), p, alias)}${cast ? `::${cast}` : ""}`;
    const name = as ?? (column!.includes("->") ? column!.split(/->>?/).pop()! : unquote(column!));
    return [`${sql} AS ${ident(unquote(name))}`];
  });
  return { sql: columns.join(", "), embeds };
}

export function orderBy(text: string | null, p: Params, alias = "t"): string {
  if (!text) return "";
  const terms = splitList(text).map((term) => {
    const [column, ...mods] = term.trim().split(".");
    if (column!.includes("(")) throw badRequest("Ordering by related tables is not supported yet");
    let sql = columnRef(column!, p, alias);
    for (const mod of mods) {
      if (mod === "asc") sql += " ASC";
      else if (mod === "desc") sql += " DESC";
      else if (mod === "nullsfirst") sql += " NULLS FIRST";
      else if (mod === "nullslast") sql += " NULLS LAST";
      else throw badRequest(`Unsupported order "${mod}"`);
    }
    return sql;
  });
  return ` ORDER BY ${terms.join(", ")}`;
}

export function wholeNumber(text: string | null, name: string): number | null {
  if (text === null) return null;
  if (!/^\d{1,9}$/.test(text)) throw badRequest(`"${name}" must be a whole number`);
  return Number(text);
}
