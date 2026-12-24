import { describe, expect, it } from "vitest";
import { emptyFindings, parseCsv, scanAuthUsersCsv, scanSql, scanToc, UNTRACKED_TABLES, verdict } from "../scripts/check-export.js";

const HASH = "$2a$10$" + "a".repeat(53);

const publicDdl =
  UNTRACKED_TABLES.map((t) => `CREATE TABLE public.${t} (\n    id uuid NOT NULL\n);`).join("\n") +
  "\nCREATE FUNCTION public.f() RETURNS int LANGUAGE sql AS 'select 1';\n";

const authDdl = `CREATE TABLE auth.users (
    instance_id uuid,
    id uuid NOT NULL,
    email character varying(255),
    encrypted_password character varying(255),
    raw_user_meta_data jsonb,
    created_at timestamp with time zone,
    CONSTRAINT users_pkey PRIMARY KEY (id)
);
`;
const authCopy = `COPY auth.users (instance_id, id, email, encrypted_password, raw_user_meta_data, created_at) FROM stdin;
\\N\t1\ta@x\t${HASH}\t{}\t2026-01-01
\\N\t2\tb@x\t\t{}\t2026-01-01
\\.
`;

describe("check-export", () => {
  it("accepts a dump with public schema + auth.users data and counts bcrypt hashes", () => {
    const f = emptyFindings();
    scanSql(publicDdl + authDdl + authCopy, f);
    const v = verdict(f);
    expect(v.ok).toBe(true);
    expect(f.authUsersRows).toBe(2);
    expect(f.authUsersBcryptRows).toBe(1);
    expect(v.lines.join("\n")).not.toContain("a@x"); // never prints data
  });

  it("fails when auth.users is missing", () => {
    const f = emptyFindings();
    scanSql(publicDdl, f);
    const v = verdict(f);
    expect(v.ok).toBe(false);
    expect(v.lines.join("\n")).toMatch(/FAIL auth\.users/);
  });

  it("fails when the untracked HR tables are missing (migrations-only schema)", () => {
    const f = emptyFindings();
    scanSql("CREATE TABLE public.projects (\n id uuid\n);\n" + authDdl + authCopy, f);
    const v = verdict(f);
    expect(v.ok).toBe(false);
    expect(v.lines.join("\n")).toMatch(/missing .*vme_staff/);
  });

  it("fails when auth.users has a definition but no rows", () => {
    const f = emptyFindings();
    scanSql(publicDdl + authDdl, f);
    expect(verdict(f).ok).toBe(false);
  });

  it("reads an auth.users CSV export", () => {
    const f = emptyFindings();
    scanSql(publicDdl, f);
    scanAuthUsersCsv(`id,email,encrypted_password,raw_user_meta_data,created_at\n1,a@x,${HASH},"{""k"":""v,w""}",2026\n`, f);
    expect(verdict(f).ok).toBe(true);
    expect(f.authUsersBcryptRows).toBe(1);
  });

  it("parses quoted CSV fields", () => {
    expect(parseCsv('a,"b,c","d""e"\r\n1,2,3\n')).toEqual([
      ["a", "b,c", 'd"e'],
      ["1", "2", "3"],
    ]);
  });

  it("reads a pg_restore --list table of contents", () => {
    const f = emptyFindings();
    const toc = [
      ...UNTRACKED_TABLES.map((t, i) => `${300 + i}; 1259 1${i} TABLE public ${t} postgres`),
      "500; 1255 99 FUNCTION public has_role(uuid, public.app_role) postgres",
      "600; 1259 77 TABLE auth users supabase_auth_admin",
      "700; 0 77 TABLE DATA auth users supabase_auth_admin",
    ].join("\n");
    scanToc(toc, f);
    expect(f.publicTables.size).toBe(UNTRACKED_TABLES.length);
    expect(f.publicFunctions).toBe(1);
    expect(f.authUsersDdl).toBe(true);
    expect(f.authUsersRows).toBe(1);
  });
});
