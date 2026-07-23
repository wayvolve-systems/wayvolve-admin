import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

import { AuthLayout } from "@/components/auth/AuthLayout";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/auth/reset-password")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Reset password · Wayvolve Admin" },
      { name: "description", content: "Choose a new Wayvolve Admin password." },
      { property: "og:title", content: "Reset password · Wayvolve Admin" },
      { property: "og:description", content: "Set a new password for Wayvolve Admin." },
    ],
  }),
  component: ResetPage,
});

function ResetPage() {
  const navigate = useNavigate();
  const { session, sessionLoading } = useAuth();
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
    if (password.length < 12) {
      setError("Password must be at least 12 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setSubmitting(true);
    try {
      const { error: upErr } = await supabase.auth.updateUser({ password });
      if (upErr) {
        setError("We couldn't update your password. Your link may have expired.");
        setSubmitting(false);
        return;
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
      eyebrow="Recovery"
      title="Choose a new password"
      description="Your recovery link has been verified. Set a new password to continue."
    >
      <form aria-label="Reset password form" onSubmit={handleSubmit} noValidate>
        <PasswordField
          id="new_password"
          label="New password"
          value={password}
          onChange={setPassword}
          disabled={submitting}
          hint="At least 12 characters."
          autoComplete="new-password"
        />
        <PasswordField
          id="confirm_password"
          label="Confirm new password"
          value={confirm}
          onChange={setConfirm}
          disabled={submitting}
          autoComplete="new-password"
        />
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
          disabled={submitting || !password || !confirm}
          aria-busy={submitting}
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-primary text-sm font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-70"
        >
          {submitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
          {submitting ? "Updating…" : "Update password"}
        </button>
      </form>
    </AuthLayout>
  );
}

function PasswordField({
  id,
  label,
  value,
  onChange,
  disabled,
  hint,
  autoComplete,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  hint?: string;
  autoComplete?: string;
}) {
  return (
    <div className="mb-4">
      <label htmlFor={id} className="mb-1.5 block text-xs font-medium text-foreground">
        {label}
      </label>
      <input
        id={id}
        name={id}
        type="password"
        required
        minLength={12}
        autoComplete={autoComplete}
        aria-describedby={hint ? `${id}-hint` : undefined}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        className="h-11 w-full rounded-full border border-border bg-background px-4 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-70"
      />
      {hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
