import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { Session } from "@supabase/supabase-js";

import { getSupabaseBrowserClient, isSupabaseConfigured } from "../supabase/client";
import { normalizePhoneNumber } from "../payments/phone";
import { getMyRole } from "../data/my-role";
import { setSessionFlag, type SessionUser } from "./session";

type AuthResult = { error: string | null };

type AuthContextValue = {
  user: SessionUser | null;
  loading: boolean;
  supabaseEnabled: boolean;
  // Phone (OTP) — the default method.
  signInWithPhone: (phone: string) => Promise<AuthResult>;
  verifyPhoneOtp: (phone: string, token: string) => Promise<AuthResult>;
  // Email / password.
  signInWithEmail: (email: string, password: string) => Promise<AuthResult>;
  requestPasswordReset: (email: string) => Promise<AuthResult>;
  signUpWithEmail: (email: string, password: string, metadata?: Record<string, string>) => Promise<AuthResult>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function userFromSession(session: Session | null): SessionUser | null {
  const sessionUser = session?.user;
  if (!sessionUser) return null;

  return {
    id: sessionUser.id,
    label: sessionUser.phone || sessionUser.email || "Account",
    role: sessionUser.app_metadata?.role === "admin"
      ? "admin"
      : sessionUser.app_metadata?.role === "organizer"
        ? "organizer"
        : "buyer",
  };
}

/** Adds the trusted role (from user_roles) to the session user. */
async function resolveUser(session: Session | null): Promise<SessionUser | null> {
  const base = userFromSession(session);
  if (!base || !session?.access_token) return base;
  try {
    const { role } = await getMyRole({ data: { accessToken: session.access_token } });
    return { ...base, role };
  } catch {
    return base;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const supabaseEnabled = isSupabaseConfigured();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setSessionFlag(null);
      setUser(null);
      setLoading(false);
      return;
    }

    let active = true;
    const apply = (next: SessionUser | null) => {
      if (!active) return;
      setUser(next);
      setSessionFlag(next);
    };

    supabase.auth.getSession().then(async ({ data }) => {
      apply(await resolveUser(data.session));
      if (active) setLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (!session) { apply(null); return; }
      if (event === "TOKEN_REFRESHED") return; // role doesn't change on refresh
      // Run outside the auth callback (Supabase warns against awaiting in it).
      setTimeout(() => { void resolveUser(session).then(apply); }, 0);
    });
    return () => { active = false; sub.subscription.unsubscribe(); };
  }, []);


  const signInWithPhone = useCallback<AuthContextValue["signInWithPhone"]>(
    async (phone) => {
      const supabase = getSupabaseBrowserClient();
      if (!supabase) return { error: "Supabase is not configured. Add the launch environment variables first." };
      const cleanPhone = normalizePhoneNumber(phone);
      const { error } = await supabase.auth.signInWithOtp({ phone: cleanPhone });
      return { error: error?.message ?? null };
    },
    [],
  );

  const verifyPhoneOtp = useCallback<AuthContextValue["verifyPhoneOtp"]>(
    async (phone, token) => {
      const supabase = getSupabaseBrowserClient();
      if (!supabase) return { error: "Supabase is not configured. Add the launch environment variables first." };
      const cleanPhone = normalizePhoneNumber(phone);
      const { data, error } = await supabase.auth.verifyOtp({ phone: cleanPhone, token, type: "sms" });
      const next = await resolveUser(data.session);
      setUser(next);
      setSessionFlag(next);
      return { error: error?.message ?? null };
    },
    [],
  );

  const signInWithEmail = useCallback<AuthContextValue["signInWithEmail"]>(
    async (email, password) => {
      const supabase = getSupabaseBrowserClient();
      if (!supabase) return { error: "Supabase is not configured. Add the launch environment variables first." };
      const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      const next = await resolveUser(data.session);
      setUser(next);
      setSessionFlag(next);
      return { error: error?.message ?? null };
    },
    [],
  );

  const signUpWithEmail = useCallback<AuthContextValue["signUpWithEmail"]>(
    async (email, password, metadata) => {
      const supabase = getSupabaseBrowserClient();
      if (!supabase) return { error: "Supabase is not configured. Add the launch environment variables first." };
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: { data: metadata },
      });
      const next = await resolveUser(data.session);
      setUser(next);
      setSessionFlag(next);
      return { error: error?.message ?? null };
    },
    [],
  );

  const requestPasswordReset = useCallback<AuthContextValue["requestPasswordReset"]>(async (email) => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return { error: "Supabase is not configured." };
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      // Never reveal account existence or provider errors to the requester.
      if (error) console.warn("Password reset request could not be processed.");
    } catch {
      console.warn("Password reset request could not be processed.");
    }
    return { error: null };
  }, []);

  const signOut = useCallback(async () => {
    const supabase = getSupabaseBrowserClient();
    if (supabase) await supabase.auth.signOut();
    setUser(null);
    setSessionFlag(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      supabaseEnabled,
      signInWithPhone,
      verifyPhoneOtp,
      signInWithEmail,
      requestPasswordReset,
      signUpWithEmail,
      signOut,
    }),
    [user, loading, supabaseEnabled, signInWithPhone, verifyPhoneOtp, signInWithEmail, requestPasswordReset, signUpWithEmail, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}
