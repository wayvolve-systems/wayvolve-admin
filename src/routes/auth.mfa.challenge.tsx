import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";

import { AuthLayout } from "@/components/auth/AuthLayout";
import { useAuth } from "@/lib/auth";
import { challengeAndVerify, getAal, getVerifiedTotpFactor } from "@/lib/mfa";

export const Route = createFileRoute("/auth/mfa/challenge")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Verify code · Wayvolve Admin" },
      { name: "description", content: "Enter your two-factor authentication code." },
      { property: "og:title", content: "Verify code · Wayvolve Admin" },
      { property: "og:description", content: "MFA verification for Wayvolve Admin." },
    ],
  }),
  component: ChallengePage,
});

function ChallengePage() {
  const navigate = useNavigate();
  const { session, sessionLoading, me, meLoading, meError, signOut } = useAuth();
  const [factorId, setFactorId] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(true);
  const [code, setCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Monotonic run token: only the LATEST initialization run may write state.
  // Stale runs are ignored, but they can never block a later run.
  const runIdRef = useRef(0);

  const userId = session?.user?.id ?? null;
  const meResolved = !!me;
  const isActiveOwner = !!me && me.hasProfile && me.isActive && me.role === "owner";

  useEffect(() => {
    if (sessionLoading) return;
    if (!userId) {
      navigate({ to: "/auth/login", replace: true });
      return;
    }
    if (meLoading || meError || !meResolved) return;
    if (!isActiveOwner) {
      navigate({ to: "/auth/unauthorized", replace: true });
      return;
    }


    const runId = ++runIdRef.current;
    const isCurrent = () => runIdRef.current === runId;

    // Challenge initialization is READ-ONLY (AAL + factor lookup), so it is
    // always safe to re-run.
    (async () => {
      try {
        const aal = await getAal();
        if (!isCurrent()) return;
        if (aal.currentLevel === "aal2") {
          navigate({ to: "/dashboard", replace: true });
          return;
        }
        if (aal.nextLevel !== "aal2") {
          navigate({ to: "/auth/mfa/enroll", replace: true });
          return;
        }
        const verified = await getVerifiedTotpFactor();
        if (!isCurrent()) return;
        if (!verified) {
          navigate({ to: "/auth/mfa/enroll", replace: true });
          return;
        }
        setFactorId(verified.id);
      } catch {
        if (isCurrent()) {
          setError("We couldn't load your verification options. Please try again.");
        }
      } finally {
        // Always clear the loading state for the latest run — a cancelled or
        // superseded run must never leave the page spinning forever.
        if (isCurrent()) setPreparing(false);
      }
    })();
  }, [userId, sessionLoading, meResolved, meLoading, meError, isActiveOwner, navigate]);


  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    if (submitting || !factorId) return;
    setError(null);
    setSubmitting(true);
    try {
      const ok = await challengeAndVerify(factorId, code.replace(/\s/g, ""));
      if (!ok) {
        setError("That code isn't valid or has expired. Please try again.");
        setCode("");
        setSubmitting(false);
        return;
      }
      const aal = await getAal();
      if (aal.currentLevel !== "aal2") {
        setError("We couldn't complete verification. Please try again.");
        setSubmitting(false);
        return;
      }
      setCode("");
      navigate({ to: "/dashboard", replace: true });
    } catch {
      setError("We couldn't verify that code. Please try again.");
      setSubmitting(false);
    }
  }

  if (sessionLoading || meLoading || preparing) {
    return (
      <AuthLayout
        eyebrow="Security"
        title="Enter your verification code"
        description="Checking your security settings."
      >
        <div className="flex flex-col items-center gap-4 py-6" role="status" aria-live="polite">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-hidden />
          <p className="text-sm text-muted-foreground">One moment…</p>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      eyebrow="Security"
      title="Enter your verification code"
      description="Open your authenticator app and enter the current 6-digit code."
      footer={
        <button
          type="button"
          onClick={() => void signOut("/auth/login")}
          className="text-foreground underline-offset-4 hover:underline"
        >
          Back to sign in
        </button>
      }
    >
      <form aria-label="MFA verification form" onSubmit={handleVerify} noValidate>
        <label htmlFor="mfa_challenge" className="mb-1.5 block text-xs font-medium text-foreground">
          Authenticator code
        </label>
        <input
          id="mfa_challenge"
          name="mfa_challenge"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          disabled={submitting || !factorId}
          className="mb-4 h-11 w-full rounded-full border border-border bg-background px-4 text-center text-lg tracking-[0.4em] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-70"
          placeholder="••••••"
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
          disabled={submitting || !factorId || code.trim().length === 0}
          aria-busy={submitting}
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-primary text-sm font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-70"
        >
          {submitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
          {submitting ? "Verifying…" : "Verify"}
        </button>
        <p className="mt-4 text-center text-xs text-muted-foreground">
          Lost your device? Contact a Wayvolve owner.
        </p>
      </form>
    </AuthLayout>
  );
}
