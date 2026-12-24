/**
 * The data client used when VITE_AUTH_MODE=express: vite.config.ts serves this file wherever the app
 * imports "@/integrations/supabase/client", so no screen changes and nothing reaches Supabase.
 * supabase-js still builds the queries; only their address is our own server (/api/db).
 */
import { createClient } from "@supabase/supabase-js";
import { channel, removeChannel } from "@/integrations/api/realtime";
import type { Database } from "@/integrations/supabase/types";
import { authorizedFetch, expressAuth, SERVER_URL } from "@/lib/express-auth";

const data = createClient<Database>(`${SERVER_URL}/api/db`, "express", {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: { fetch: authorizedFetch },
});

export const supabase = {
  from: data.from.bind(data),
  rpc: data.rpc.bind(data),
  storage: data.storage,
  auth: expressAuth,
  channel,
  removeChannel,
} as unknown as typeof data;

/** Server-side work with Supabase's admin key has no counterpart here. */
export const supabaseAdmin = new Proxy({} as typeof data, {
  get() {
    throw new Error("Not available on the new server.");
  },
});
