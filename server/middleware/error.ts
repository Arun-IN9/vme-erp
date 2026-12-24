import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";
import { isDbUnavailableError } from "../config/db.js";

/**
 * One error shape for every API response:
 *   { "error": { "code": "...", "message": "...", "requestId": "...", "details"?: [...] } }
 */
export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
  }

  static badRequest(message: string, details?: unknown) {
    return new AppError(400, "BAD_REQUEST", message, details);
  }
  static unauthorized(message = "Authentication required") {
    return new AppError(401, "UNAUTHORIZED", message);
  }
  static forbidden(message = "You do not have permission to do this") {
    return new AppError(403, "FORBIDDEN", message);
  }
  static conflict(message: string) {
    return new AppError(409, "CONFLICT", message);
  }
  static notFound(message = "Not found") {
    return new AppError(404, "NOT_FOUND", message);
  }
}

export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(AppError.notFound(`No route for ${req.method} ${req.path}`));
};

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  const requestId = String(req.id ?? "");

  let status = 500;
  let code = "INTERNAL_ERROR";
  let message = "Something went wrong. Please try again.";
  let details: unknown;

  if (err instanceof AppError) {
    ({ status, code, message, details } = err);
  } else if (err instanceof ZodError) {
    status = 400;
    code = "VALIDATION_ERROR";
    message = "The request data is not valid.";
    details = err.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
  } else if (isDbUnavailableError(err)) {
    // Outage, not a user mistake: the UI shows "server busy, try again".
    status = 503;
    code = "SERVICE_UNAVAILABLE";
    message = "The server is busy right now. Please wait a minute and try again.";
  } else if (err?.code === "23505") {
    // unique_violation, for example two people saving the same new record at once
    status = 409;
    code = "CONFLICT";
    message = "This record already exists.";
  } else if (err?.type === "entity.too.large") {
    status = 413;
    code = "PAYLOAD_TOO_LARGE";
    message = "The request is too large.";
  } else if (err?.type === "entity.parse.failed") {
    status = 400;
    code = "INVALID_JSON";
    message = "The request body is not valid JSON.";
  }

  if (status >= 500) {
    req.log?.error({ err, requestId }, "request failed");
  } else {
    req.log?.warn({ code, status, requestId }, message);
  }

  if (status === 503) res.setHeader("Retry-After", "30");
  if (status === 429) res.setHeader("Retry-After", "900");
  res.status(status).json({ error: { code, message, requestId, ...(details ? { details } : {}) } });
};
