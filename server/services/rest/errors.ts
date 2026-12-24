/** An error in the shape the Supabase data API uses, so screens that read `code` or `message` keep working. */
export class RestError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details: string | null = null,
    public readonly hint: string | null = null,
  ) {
    super(message);
    this.name = "RestError";
  }
  body() {
    return { code: this.code, message: this.message, details: this.details, hint: this.hint };
  }
}

export const badRequest = (message: string, code = "PGRST100") => new RestError(400, code, message);

/** PostgreSQL error → HTTP status, as the data API does it. Undefined = not a database answer. */
export function fromDbError(err: unknown): RestError | undefined {
  const e = err as { code?: unknown; message?: string; detail?: string; hint?: string };
  if (typeof e?.code !== "string" || !/^[0-9A-Z]{5}$/.test(e.code)) return undefined;
  const c = e.code;
  const status =
    c === "23503" || c === "23505" ? 409
    : c === "42501" ? 403
    : c === "42P01" || c === "42883" ? 404
    : c.startsWith("08") || c.startsWith("53") || c.startsWith("57") ? 503
    : c.startsWith("XX") || c.startsWith("58") || c.startsWith("F0") ? 500
    : 400;
  return new RestError(status, c, e.message ?? "Database error", e.detail ?? null, e.hint ?? null);
}
