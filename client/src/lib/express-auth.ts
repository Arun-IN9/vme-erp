import type { NmrUserSession } from "@/lib/nmr-auth";
import type { Role } from "@/lib/roles";

/** Login through our own server (VITE_AUTH_MODE=express). See docs/phase-2-plan.md. */

export const SERVER_URL = String(import.meta.env.VITE_ERP_API_URL || "http://localhost:4000").replace(/\/+$/, "");
export const SERVER_BUSY_MESSAGE = "The server is busy right now. Please wait a minute and try again.";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
  /** The server could not be reached or is overloaded: says nothing about the login itself. */
  get isOutage() {
    return this.status === 0 || this.status >= 500;
  }
}

export interface ServerUser {
  id: string;
  email: string;
  createdAt: string | null;
  metadata: Record<string, any>;
  role: Role | null;
  employeeCode: string | null;
  labour: { sNo: number; department: string } | null;
  modules: string[] | null;
}
interface SessionAnswer {
  accessToken: string;
  expiresIn: number;
  user: ServerUser;
}
export interface LoginAnswer extends SessionAnswer {
  kind: "labour" | "portal" | "employee" | "email";
  employeeKind: "staff" | "blue_collar" | "management" | "subcontractor" | null;
}

type AuthEvent = "SIGNED_IN" | "SIGNED_OUT" | "TOKEN_REFRESHED";
type Session = { access_token: string; user: ReturnType<typeof toAuthUser> };
type Listener = (event: AuthEvent, session: Session | null) => void;

// The access token lives in memory only. After a page reload the httpOnly cookie gives a new one.
let current: { token: string; expiresAt: number; user: ServerUser } | null | undefined; // undefined = not asked yet
let refreshing: Promise<void> | null = null;
const listeners = new Set<Listener>();

/** Same shape as a Supabase user, plus the facts the server decided. */
function toAuthUser(u: ServerUser) {
  return { id: u.id, email: u.email, created_at: u.createdAt ?? "", user_metadata: u.metadata, server: u };
}
const toSession = (): Session | null => (current ? { access_token: current.token, user: toAuthUser(current.user) } : null);
const emit = (event: AuthEvent) => listeners.forEach((l) => l(event, toSession()));

async function send(path: string, init: { method?: string; body?: unknown; token?: string } = {}): Promise<any> {
  let res: Response;
  try {
    res = await fetch(`${SERVER_URL}${path}`, {
      method: init.method ?? "GET",
      credentials: "include",
      headers: {
        ...(init.body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    throw new ApiError(0, "NETWORK", SERVER_BUSY_MESSAGE);
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const detail = data?.error?.code === "VALIDATION_ERROR" ? data.error.details?.[0]?.message : null;
    throw new ApiError(
      res.status,
      data?.error?.code ?? "UNKNOWN",
      detail ?? data?.error?.message ?? (res.status >= 500 ? SERVER_BUSY_MESSAGE : "The request failed."),
    );
  }
  return data;
}

function accept(answer: SessionAnswer) {
  current = { token: answer.accessToken, expiresAt: Date.now() + answer.expiresIn * 1000, user: answer.user };
}

function signedOut() {
  const was = current;
  current = null;
  if (was) emit("SIGNED_OUT");
}

/** One refresh at a time. "Not signed in" is a normal result; an outage is thrown. */
function refresh(): Promise<void> {
  refreshing ??= (async () => {
    const before = current;
    try {
      const answer = await send("/api/auth/refresh", { method: "POST" });
      if (current !== before) return; // signed in or out meanwhile
      accept(answer);
      emit(before ? "TOKEN_REFRESHED" : "SIGNED_IN"); // SIGNED_IN: a page that was just opened
    } catch (err) {
      if (!(err instanceof ApiError) || err.status !== 401) throw err;
      if (current === before) signedOut();
    }
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

async function validToken(): Promise<string | null> {
  if (current === undefined || (current && current.expiresAt - Date.now() < 30_000)) await refresh();
  return current?.token ?? null;
}

/** Calls the ERP server as the signed-in user. Throws ApiError. */
export async function apiFetch<T = unknown>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const token = await validToken();
  if (!token) throw new ApiError(401, "UNAUTHORIZED", "Please sign in again.");
  try {
    return await send(path, { ...init, token });
  } catch (err) {
    if (!(err instanceof ApiError) || err.status !== 401) throw err;
    if (current?.token === token) await refresh(); // the session may have ended early
    const next = current?.token;
    if (!next || next === token) throw err;
    return send(path, { ...init, token: next });
  }
}

/**
 * fetch() for data requests: adds the signed-in user's token, and gets a new one once if it was refused.
 * Server problems are answered in the shape supabase-js expects, so screens show their message.
 */
export async function authorizedFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const failed = (status: number, code: string, message: string) =>
    new Response(JSON.stringify({ code, message, details: null, hint: null }), { status, headers: { "Content-Type": "application/json" } });
  const call = (token: string) => {
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${token}`);
    return fetch(input, { ...init, headers });
  };
  try {
    const token = await validToken();
    if (!token) return failed(401, "PGRST301", "Please sign in again.");
    let res = await call(token);
    if (res.status === 401) {
      if (current?.token === token) await refresh();
      const next = current?.token;
      if (next && next !== token) res = await call(next);
    }
    if (res.ok) return res;
    const body = await res.clone().json().catch(() => null);
    return body?.error?.message ? failed(res.status, body.error.code, body.error.message) : res;
  } catch (err) {
    if ((err as Error)?.name === "AbortError") throw err;
    return failed(503, "SERVICE_UNAVAILABLE", SERVER_BUSY_MESSAGE);
  }
}

export async function serverLogin(login: string, password: string): Promise<LoginAnswer> {
  const answer: LoginAnswer = await send("/api/auth/login", { method: "POST", body: { login, password } });
  accept(answer);
  emit("SIGNED_IN");
  return answer;
}

export const changeOwnPassword = (currentPassword: string, newPassword: string) =>
  apiFetch("/api/auth/change-password", { method: "POST", body: { currentPassword, newPassword } });

export const labourSession = (u: ServerUser): NmrUserSession | null =>
  u.labour && { s_no: u.labour.sNo, department: u.labour.department, username: u.labour.department };

/** The parts of supabase.auth that the shared screens use. */
export const expressAuth = {
  /** During an outage this keeps trying, so a short outage does not look like being signed out. */
  async getSession(): Promise<{ data: { session: Session | null }; error: null }> {
    for (let wait = 1000; ; wait = Math.min(wait * 2, 15_000)) {
      try {
        await validToken();
        return { data: { session: toSession() }, error: null };
      } catch {
        await new Promise((r) => setTimeout(r, wait));
      }
    }
  },
  /** Reads the user again from the server, so role and module changes are seen. */
  async getUser(): Promise<{ data: { user: ReturnType<typeof toAuthUser> | null }; error: ApiError | null }> {
    try {
      if (!(await validToken())) return { data: { user: null }, error: null };
      const { user } = await apiFetch<{ user: ServerUser }>("/api/auth/me");
      if (current) current.user = user;
      return { data: { user: toAuthUser(user) }, error: null };
    } catch (err) {
      const error = err instanceof ApiError ? err : new ApiError(0, "UNKNOWN", String(err));
      return { data: { user: error.isOutage && current ? toAuthUser(current.user) : null }, error };
    }
  },
  onAuthStateChange(listener: Listener) {
    listeners.add(listener);
    return { data: { subscription: { unsubscribe: () => void listeners.delete(listener) } } };
  },
  async signOut(): Promise<{ error: ApiError | null }> {
    let error: ApiError | null = null;
    try {
      await send("/api/auth/logout", { method: "POST" });
    } catch (err) {
      error = err as ApiError; // the cookie could not be removed
    }
    signedOut();
    return { error };
  },
};
