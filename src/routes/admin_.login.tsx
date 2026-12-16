import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { ShieldCheck, Loader2 } from "lucide-react";

import { Logo } from "@/components/logo";

import { useAuth } from "@/lib/auth/context";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { getMyRole } from "@/lib/data/my-role";

function safeRedirect(value: unknown): string {
  if (typeof value !== "string") return "/admin";
  if (!value.startsWith("/") || value.startsWith("//")) return "/admin";
  if (value.startsWith("/login") || value.startsWith("/admin/login") || value.length > 200) return "/admin";
  return value;
}

export const Route = createFileRoute("/admin_/login")({
  validateSearch: (search: Record<string, unknown>) => ({
    redirect: safeRedirect(search.redirect),
  }),
  head: () => ({ meta: [{ title: "Organiser sign in — Buzzket" }] }),
  component: AdminLogin,
});

function AdminLogin() {
  const { redirect } = Route.useSearch();
  const navigate = useNavigate();
  const auth = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const { error } = await auth.signInWithEmail(email, password);
      if (error) {
        setError(error);
        return;
      }
      const supabase = getSupabaseBrowserClient();
      const { data } = supabase ? await supabase.auth.getSession() : { data: { session: null } };
      if (!data.session?.access_token) {
        await auth.signOut();
        setError("Sign-in didn't complete. Try again.");
        return;
      }
      // Admins go to the console; organisers (approved or awaiting approval) to their dashboard.
      const { role } = await getMyRole({ data: { accessToken: data.session.access_token } });
      if (role === "admin") {
        navigate({ to: redirect === "/dashboard" ? "/dashboard" : redirect.startsWith("/admin") ? redirect : "/admin" });
      } else if (role === "organizer") {
        navigate({ to: redirect.startsWith("/admin") ? "/dashboard" : redirect });
      } else {
        await auth.signOut();
        setError("This email isn't linked to an organiser or admin account. Buyers don't need an account: just pick an event and pay.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Admin sign-in failed. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const onSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!busy && email && password) {
      void submit();
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-secondary/30 px-4">
      <Card className="w-full max-w-md p-7">
        <Link to="/" className="mb-6 flex items-center justify-center gap-2 font-bold text-lg">
          <Logo />
        </Link>
        <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-xl bg-primary/10">
          <ShieldCheck className="h-6 w-6 text-primary" />
        </div>
        <h1 className="text-center font-display text-2xl font-bold">Organiser & admin sign in</h1>
        <p className="mt-1 text-center text-sm text-muted-foreground">
          Use the email and password you registered with. Buying tickets doesn’t need an account.
        </p>

        {!auth.supabaseEnabled && (
          <Alert variant="destructive" className="mt-4">
            <AlertDescription className="text-xs">
              Sign-in is unavailable right now. Try again shortly.
            </AlertDescription>
          </Alert>
        )}

        {error && (
          <Alert variant="destructive" className="mt-4">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <form className="mt-6 space-y-4" onSubmit={onSubmit}>
          <div>
            <Label htmlFor="admin-email">Email</Label>
            <Input id="admin-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" disabled={busy} />
          </div>
          <div>
            <Label htmlFor="admin-password">Password</Label>
            <Input id="admin-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" disabled={busy} />
            <Link to="/admin/forgot-password" className="mt-2 inline-block text-sm text-primary underline">Forgot Password?</Link>
          </div>
          <Button
            type="submit"
            disabled={busy || !email || !password}
            className="w-full bg-cta text-cta-foreground hover:bg-cta/90 font-semibold"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Sign in"}
          </Button>
        </form>
        <Link to="/admin/security" className="mt-4 block text-center text-xs text-muted-foreground underline">Set up a recovery phone (signed-in staff)</Link>
      </Card>
    </div>
  );
}
