/**
 * In new-server mode vite.config.ts serves this wherever the app's server routes import
 * "@/integrations/supabase/client.server", so they use our database and never Supabase.
 * The key is read by the dev server only (ERP_SERVICE_KEY in .env.local, SERVICE_KEY in server/.env).
 */
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

export const supabaseAdmin = createClient<Database>(
  `${import.meta.env.VITE_ERP_API_URL || "http://localhost:4000"}/api/db`,
  process.env.ERP_SERVICE_KEY || "not-configured",
  { auth: { persistSession: false, autoRefreshToken: false } },
);
