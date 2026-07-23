import { Link, createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Loader2 } from "lucide-react";

import { AuthLayout } from "@/components/auth/AuthLayout";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/auth/forgot-password")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Recover access · Wayvolve Admin" },
      { name: "description", content: "Request a password recovery email for Wayvolve Admin." },
      { property: "og:title", content: "Recover access · Wayvolve Admin" },
      { property: "og:description", content: "Password recovery for Wayvolve Admin." },
    ],
  }),
  component: ForgotPage,
});

function ForgotPage() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [lockUntil, setLockUntil] = useState(0);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    if (Date.now() < lockUntil) return;
    setSubmitting(true);
    try {
      const normalized = email.trim().toLowerCase();
      if (normalized) {
        const redirectTo = `${window.location.origin}/auth/callback?next=/auth/reset-password`;
        // Do not surface errors — always show generic success.
        await supabase.auth.resetPasswordForEmail(normalized, { redirectTo });
      }
    } catch {
      // swallow — always generic response
    } finally {
      setSubmitting(false);
      setSubmitted(true);
      setLockUntil(Date.now() + 30_000);
    }
  }

  return (
    <AuthLayout
      eyebrow="Recovery"
      title="Forgot your password?"
      description="Enter your Wayvolve email and we'll send a recovery link if the account exists."
      footer={
        <>
          Remembered it?{" "}
          <Link to="/auth/login" className="text-foreground underline-offset-4 hover:underline">
            Back to sign in
          </Link>
        </>
      }
    >
      {submitted ? (
        <div
          role="status"
          aria-live="polite"
          className="rounded-2xl border border-border bg-surface-2 p-4 text-sm text-foreground"
        >
          If an account exists for that email, we've sent a recovery link. Check your inbox and spam
          folder.
        </div>
      ) : (
        <form aria-label="Password recovery form" onSubmit={handleSubmit} noValidate>
          <div className="mb-4">
            <label
              htmlFor="recover_email"
              className="mb-1.5 block text-xs font-medium text-foreground"
            >
              Work email
            </label>
            <input
              id="recover_email"
              name="recover_email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={submitting}
              className="h-11 w-full rounded-full border border-border bg-background px-4 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-70"
            />
          </div>
          <button
            type="submit"
            disabled={submitting || !email}
            aria-busy={submitting}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-primary text-sm font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-70"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
            {submitting ? "Sending…" : "Send recovery link"}
          </button>
        </form>
      )}
    </AuthLayout>
  );
}
