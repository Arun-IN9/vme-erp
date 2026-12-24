/**
 * Uploads and public file links, kept on this server's disk under the same bucket/path as in Supabase.
 * Only the buckets of moved modules are open.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import express, { Router, type Request } from "express";
import type { Pool } from "../config/db.js";
import type { Env } from "../config/env.js";
import { authOf, requireAuth } from "../middleware/auth.js";
import { RestError } from "../services/rest/errors.js";
import type { SessionService } from "../services/sessions.js";

const IMAGES = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };

/**
 * Same access rules as the buckets on Supabase. In a public bucket anyone with a file's link can open it; a
 * private one (ifc-models) needs a signed link that expires.
 * company-assets (logo, signature): Admin uploads. element-drawings: engineering roles. Others: any signed-in user.
 */
type Bucket = { private?: boolean; roles: string[] | null; maxBytes: number; types: Record<string, string>; otherTypes: boolean };
const ENGINEERING = ["Admin", "Design Team", "Planning Team", "Production Team", "QC Team", "Management"];
const DOCUMENTS = { ...IMAGES, gif: "image/gif", pdf: "application/pdf" };
const BUCKETS: Record<string, Bucket> = {
  "company-assets": { roles: ["Admin"], maxBytes: 2 * 1024 * 1024, types: { ...IMAGES, svg: "image/svg+xml" }, otherTypes: false },
  "hr-documents": { roles: null, maxBytes: 25 * 1024 * 1024, types: DOCUMENTS, otherTypes: true },
  "element-drawings": { roles: ENGINEERING, maxBytes: 50 * 1024 * 1024, types: DOCUMENTS, otherTypes: true },
  "ifc-models": { private: true, roles: null, maxBytes: 200 * 1024 * 1024, types: {}, otherTypes: true },
};

function locate(root: string, bucket: string, segments: string[]): { file: string; type: string; key: string } {
  const rules = BUCKETS[bucket];
  // No "..", no hidden files, no separators or drive letters inside a part.
  const safe = segments.length > 0 && segments.every((s) => !/^\.|[\\/:*?"<>|\0]/.test(s));
  const type = rules?.types[(segments.at(-1)?.split(".").pop() ?? "").toLowerCase()] ?? (rules?.otherTypes ? "application/octet-stream" : undefined);
  if (!rules || !safe || !type) throw new RestError(404, "404", "Object not found");
  return { file: path.join(root, bucket, ...segments), type, key: `${bucket}/${segments.join("/")}` };
}

const segmentsOf = (req: Request) => ([] as string[]).concat(req.params.path ?? []);

export function fileRoutes({ pool, env, sessions }: { pool: Pool; env: Env; sessions: SessionService }): Router {
  const router = Router();
  const root = path.resolve(env.STORAGE_ROOT);

  const exists = (file: string) => stat(file).then((s) => s.isFile(), () => false);
  const signature = (key: string, until: number) => createHmac("sha256", env.AUTH_JWT_SECRET!).update(`file:${key}:${until}`).digest("base64url");
  const signedBy = (token: unknown, key: string) => {
    const [until, mac] = String(token ?? "").split(".");
    const wanted = Buffer.from(signature(key, Number(until)));
    const given = Buffer.from(mac ?? "");
    return Number(until) > Date.now() / 1000 && given.length === wanted.length && timingSafeEqual(given, wanted);
  };

  async function send(res: express.Response, file: string, type: string) {
    if (!(await exists(file))) throw new RestError(404, "404", "Object not found");
    res.setHeader("Content-Type", type);
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin"); // the app runs on another port
    res.removeHeader("X-Frame-Options"); // the screens preview documents in a frame
    // An uploaded file must not run script here. (The browser's PDF viewer does not work in a sandbox.)
    if (type === "application/pdf") res.removeHeader("Content-Security-Policy");
    else res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    if (type === "application/octet-stream") res.setHeader("Content-Disposition", "attachment");
    createReadStream(file).pipe(res);
  }

  // Public links, as the public buckets on Supabase are. "legacy/<host>" = a link stored before the move.
  router.get(["/storage/v1/object/public/:bucket/*path", "/files/legacy/:host/:bucket/*path"], async (req, res) => {
    const { file, type } = locate(root, String(req.params.bucket), segmentsOf(req));
    if (BUCKETS[String(req.params.bucket)]!.private) throw new RestError(404, "404", "Object not found");
    await send(res, file, type);
  });

  // createSignedUrl(): a signed-in user gets a link that works without a login until it expires.
  router.post("/storage/v1/object/sign/:bucket/*path", requireAuth(pool, sessions), express.json(), async (req, res) => {
    const { file, key } = locate(root, String(req.params.bucket), segmentsOf(req));
    if (!(await exists(file))) throw new RestError(404, "404", "Object not found");
    const seconds = Math.min(Math.max(Number(req.body?.expiresIn) || 60, 1), 7 * 24 * 3600);
    const until = Math.floor(Date.now() / 1000) + seconds;
    res.json({ signedURL: `/object/sign/${key}?token=${until}.${signature(key, until)}` });
  });
  router.get("/storage/v1/object/sign/:bucket/*path", async (req, res) => {
    const { file, type, key } = locate(root, String(req.params.bucket), segmentsOf(req));
    if (!signedBy(req.query.token, key)) throw new RestError(400, "400", "The link is not valid or has expired");
    await send(res, file, type);
  });

  router.post(
    "/storage/v1/object/:bucket/*path",
    requireAuth(pool, sessions),
    (req, res, next) => express.raw({ type: () => true, limit: (BUCKETS[String(req.params.bucket)]?.maxBytes ?? 0) + 1024 * 1024 })(req, res, next),
    async (req, res) => {
      const bucket = String(req.params.bucket);
      const { file, key } = locate(root, bucket, segmentsOf(req));
      const rules = BUCKETS[bucket]!;
      const { role } = authOf(req).identity;
      if (rules.roles && (!role || !rules.roles.includes(role))) throw new RestError(403, "42501", "new row violates row-level security policy");

      // supabase-js sends a File as form data, and anything else as the bare bytes.
      let data: Buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const contentType = req.get("content-type") ?? "";
      if (contentType.startsWith("multipart/form-data")) {
        const form = await new Response(new Uint8Array(data), { headers: { "content-type": contentType } }).formData();
        const part = [...form.values()].find((v) => typeof v !== "string");
        data = part ? Buffer.from(await part.arrayBuffer()) : Buffer.alloc(0);
      }
      if (!data.length) throw new RestError(400, "400", "No file was sent");
      if (data.length > rules.maxBytes) throw new RestError(413, "413", "The object exceeded the maximum allowed size");

      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, data, { flag: req.get("x-upsert") === "true" ? "w" : "wx" }).catch((err) => {
        if (err.code === "EEXIST") throw new RestError(409, "23505", "The resource already exists");
        throw err;
      });
      res.json({ Key: key, Id: key });
    },
  );

  router.use((err: unknown, _req: Request, res: express.Response, next: express.NextFunction) => {
    if (!(err instanceof RestError)) return next(err);
    res.status(err.status).json({ statusCode: String(err.status), error: err.code, message: err.message });
  });
  return router;
}
