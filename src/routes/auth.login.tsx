import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff, Loader2 } from "lucide-react";

import { AuthLayout } from "@/components/auth/AuthLayout";
import { supabase } from "@/integrations/supabase/client";
import { currentUserQueryKey, isRecognizedRole, useAuth } from "@/lib/auth";
import { getMe } from "@/lib/me.functions";
import { getOwnerMfaDestination } from "@/lib/mfa";

export const Route = createFileRoute("/auth/login")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Sign in · Wayvolve Admin" },
      { name: "description", content: "Sign in to the Wayvolve administration console." },
      { property: "og:title", content: "Sign in · Wayvolve Admin" },
      { property: "og:description", content: "Wayvolve Admin sign-in." },
    ],
  }),
  component: LoginPage,
});

function LoginPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { session, sessionLoading, me, meLoading, meError } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Only redirect an already-authenticated visitor once we've *confirmed*
  // their role. Never bounce to /auth/unauthorized from here based on a
  // still-loading or errored current-user query.
  useEffect(() => {
    if (submitting) return;
    if (sessionLoading || !session) return;
    if (meLoading || meError || !me) return;
    if (me.hasProfile && me.isActive && me.role && isRecognizedRole(me.role)) {
      navigate({ to: "/dashboard", replace: true });
    }
  }, [session, sessionLoading, me, meLoading, meError, navigate, submitting]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const normalizedEmail = email.trim().toLowerCase();

      // 1. Clear any previous-user cached authorization data BEFORE the
      //    new session lands, so no component can transiently read the
      //    previous user's role.
      await queryClient.cancelQueries();
      queryClient.removeQueries({ queryKey: ["current-user"] });

      // 2. Authenticate.
      const { data: signInData, error: authError } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });
      if (authError || !signInData.user) {
        setError("The email or password you entered is incorrect.");
        setSubmitting(false);
        return;
      }

      const newUserId = signInData.user.id;

      // 3. Fetch the profile+role for the newly-authenticated user with the
      //    fresh bearer token, and wait for the result before navigating.
      let meResult: Awaited<ReturnType<typeof getMe>>;
      try {
        meResult = await queryClient.fetchQuery({
          queryKey: currentUserQueryKey(newUserId),
          queryFn: () => getMe(),
          staleTime: 60_000,
          retry: 2,
        });
      } catch {
        setError("We signed you in, but couldn't load your account. Please try again.");
        setSubmitting(false);
        return;
      }

      // 4. Verify the account is usable, then navigate.
      if (!meResult.hasProfile || !meResult.role) {
        navigate({ to: "/auth/unauthorized", replace: true });
        return;
      }
      if (!meResult.isActive) {
        await supabase.auth.signOut();
        navigate({ to: "/auth/inactive", replace: true });
        return;
      }
      if (!isRecognizedRole(meResult.role)) {
        navigate({ to: "/auth/unauthorized", replace: true });
        return;
      }
      // Owners must satisfy MFA before reaching protected content.
      if (meResult.role === "owner") {
        try {
          const destination = await getOwnerMfaDestination();
          if (destination !== "allow") {
            navigate({ to: destination, replace: true });
            return;
          }
        } catch {
          setError("We couldn't verify your security settings. Please try again.");
          setSubmitting(false);
          return;
        }
      }
      navigate({ to: "/dashboard", replace: true });
    } catch {
      setError("We couldn't sign you in. Please try again.");
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout
      eyebrow="Wayvolve Admin"
      title="Sign in"
      description="Use your Wayvolve email address. Access is restricted to authorized team members."
      footer={
        <>
          Trouble signing in?{" "}
          <Link
            to="/auth/forgot-password"
            className="text-foreground underline-offset-4 hover:underline"
          >
            Recover access
          </Link>
        </>
      }
    >
      <form aria-label="Sign in form" onSubmit={handleSubmit} noValidate>
        <div className="mb-4">
          <label htmlFor="email" className="mb-1.5 block text-xs font-medium text-foreground">
            Work email
          </label>
          <input
            id="email"
            name="email"
            type="email"
            required
            autoComplete="email"
            placeholder="you@wayvolve.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={submitting}
            className="h-11 w-full rounded-full border border-border bg-background px-4 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-70"
          />
        </div>

        <div className="mb-4">
          <label htmlFor="password" className="mb-1.5 block text-xs font-medium text-foreground">
            Password
          </label>
          <div className="relative">
            <input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              required
              autoComplete="current-password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={submitting}
              className="h-11 w-full rounded-full border border-border bg-background pl-4 pr-12 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-70"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
              className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" aria-hidden />
              ) : (
                <Eye className="h-4 w-4" aria-hidden />
              )}
            </button>
          </div>
        </div>

        <div className="mb-6 flex items-center justify-end text-xs">
          <Link to="/auth/forgot-password" className="text-muted-foreground hover:text-foreground">
            Forgot password?
          </Link>
        </div>

        {error ? (
          <div
            role="alert"
            aria-live="polite"
            className="mb-4 rounded-2xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs text-destructive"
          >
            {error}
          </div>
        ) : null}

        <button
          type="submit"
          disabled={submitting || !email || !password}
          aria-busy={submitting}
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-primary text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-70"
        >
          {submitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
          {submitting ? "Signing in…" : "Continue"}
        </button>
        <p className="mt-4 text-center text-xs text-muted-foreground">
          Access is restricted to authorized Wayvolve team members.
        </p>
      </form>
    </AuthLayout>
  );
}
