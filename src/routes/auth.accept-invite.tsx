import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

import { AuthLayout } from "@/components/auth/AuthLayout";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/auth/accept-invite")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Accept invitation · Wayvolve Admin" },
      { name: "description", content: "Accept your Wayvolve Admin invitation." },
      { property: "og:title", content: "Accept invitation · Wayvolve Admin" },
      { property: "og:description", content: "Set up your Wayvolve Admin account." },
    ],
  }),
  component: AcceptInvitePage,
});

function AcceptInvitePage() {
  const navigate = useNavigate();
  const { session, sessionLoading } = useAuth();
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!sessionLoading && !session) {
      navigate({ to: "/auth/session-expired", replace: true });
    }
  }, [session, sessionLoading, navigate]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    if (!fullName.trim()) {
      setError("Please enter your full name.");
      return;
    }
    if (password.length < 12) {
      setError("Password must be at least 12 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    if (!session?.user?.id) {
      setError("Your invitation session has expired.");
      return;
    }
    setSubmitting(true);
    try {
      const { error: pwErr } = await supabase.auth.updateUser({ password });
      if (pwErr) {
        setError("We couldn't set your password. Your invitation may have expired.");
        setSubmitting(false);
        return;
      }
      const { error: profileErr } = await supabase
        .from("profiles")
        .update({ full_name: fullName.trim() })
        .eq("id", session.user.id);
      if (profileErr) {
        // Password succeeded; the profile update can be retried later.
        // Do not block the user.
      }
      setPassword("");
      setConfirm("");
      navigate({ to: "/dashboard", replace: true });
    } catch {
      setError("Something went wrong. Please try again.");
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout
      eyebrow="Invitation"
      title="Set up your account"
      description="You were invited to the Wayvolve Admin workspace. Choose a password to continue."
    >
      <form aria-label="Accept invitation form" onSubmit={handleSubmit} noValidate>
        <div className="mb-4">
          <label htmlFor="full_name" className="mb-1.5 block text-xs font-medium text-foreground">
            Full name
          </label>
          <input
            id="full_name"
            name="full_name"
            type="text"
            required
            autoComplete="name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            disabled={submitting}
            className="h-11 w-full rounded-full border border-border bg-background px-4 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-70"
          />
        </div>

        <div className="mb-4">
          <label htmlFor="new_password" className="mb-1.5 block text-xs font-medium text-foreground">
            Create a password
          </label>
          <input
            id="new_password"
            name="new_password"
            type="password"
            required
            minLength={12}
            autoComplete="new-password"
            aria-describedby="new_password-hint"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={submitting}
            className="h-11 w-full rounded-full border border-border bg-background px-4 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-70"
          />
          <p id="new_password-hint" className="mt-1.5 text-xs text-muted-foreground">
            At least 12 characters.
          </p>
        </div>

        <div className="mb-4">
          <label htmlFor="confirm_password" className="mb-1.5 block text-xs font-medium text-foreground">
            Confirm password
          </label>
          <input
            id="confirm_password"
            name="confirm_password"
            type="password"
            required
            minLength={12}
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            disabled={submitting}
            className="h-11 w-full rounded-full border border-border bg-background px-4 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-70"
          />
        </div>

        {error ? (
          <div role="alert" aria-live="polite" className="mb-4 rounded-2xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs text-destructive">
            {error}
          </div>
        ) : null}

        <button
          type="submit"
          disabled={submitting || !fullName || !password || !confirm}
          aria-busy={submitting}
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-primary text-sm font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-70"
        >
          {submitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
          {submitting ? "Creating account…" : "Create account"}
        </button>
      </form>
    </AuthLayout>
  );
}
