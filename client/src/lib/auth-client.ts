import type { AuthChangeEvent, Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { EXPRESS_AUTH } from "@/lib/auth-mode";
import { expressAuth, type ServerUser } from "@/lib/express-auth";

/** The signed-in user. `server` is set only when the login runs on our own server. */
export type AuthUser = Pick<User, "id" | "created_at"> & {
  email?: string;
  user_metadata: Record<string, any>;
  server?: ServerUser;
};
type AuthSession = { access_token: string; user: AuthUser };

interface AuthClient {
  getSession(): Promise<{ data: { session: AuthSession | null } }>;
  getUser(): Promise<{ data: { user: AuthUser | null } }>;
  signOut(): Promise<{ error: { message: string } | null }>;
  onAuthStateChange(cb: (event: AuthChangeEvent, session: AuthSession | Session | null) => void): {
    data: { subscription: { unsubscribe: () => void } };
  };
}

/** Session access for the login screens: Supabase as before, or our own server (see auth-mode.ts). */
export const authClient: AuthClient = EXPRESS_AUTH
  ? expressAuth
  : {
      getSession: () => supabase.auth.getSession(),
      getUser: () => supabase.auth.getUser(),
      signOut: () => supabase.auth.signOut(),
      onAuthStateChange: (cb) => supabase.auth.onAuthStateChange(cb),
    };
