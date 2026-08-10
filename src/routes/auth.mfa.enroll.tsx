import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";

import { AuthLayout } from "@/components/auth/AuthLayout";
import { useAuth } from "@/lib/auth";
import {
  MFA_FRIENDLY_NAME,
  challengeAndVerify,
  clearTotpEnrollment,
  ensureTotpEnrollment,
  getAal,
  getVerifiedTotpFactor,
  type TotpEnrollment,
} from "@/lib/mfa";


export const Route = createFileRoute("/auth/mfa/enroll")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Enable MFA · Wayvolve Admin" },
      { name: "description", content: "Enroll multi-factor authentication for Wayvolve Admin." },
      { property: "og:title", content: "Enable MFA · Wayvolve Admin" },
      { property: "og:description", content: "MFA enrollment for Wayvolve Admin." },
    ],
  }),
  component: EnrollPage,
});

function EnrollPage() {
  const navigate = useNavigate();
  const { session, sessionLoading, me, meLoading, meError, signOut } = useAuth();
  // Enrollment material lives ONLY in component state — never persisted.
  const [enrollment, setEnrollment] = useState<TotpEnrollment | null>(null);
  const [preparing, setPreparing] = useState(true);
  const [code, setCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showSecret, setShowSecret] = useState(false);
  // Monotonic run token: only the LATEST run may write state; stale runs are
  // ignored but can never block a later run from reaching an outcome.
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

    (async () => {
      try {
        const aal = await getAal();
        if (!isCurrent()) return;
        if (aal.currentLevel === "aal2") {
          navigate({ to: "/dashboard", replace: true });
          return;
        }
        const verified = await getVerifiedTotpFactor();
        if (!isCurrent()) return;
        if (verified) {
          navigate({ to: "/auth/mfa/challenge", replace: true });
          return;
        }
        // Single-flight, keyed by user: duplicate effect runs (StrictMode /
        // HMR / dependency churn) await the SAME enrollment promise, so at
        // most one factor is ever created.
        const created = await ensureTotpEnrollment(userId, MFA_FRIENDLY_NAME);
        if (!isCurrent()) return;
        setEnrollment(created);
      } catch {
        if (isCurrent()) setError("We couldn't start authenticator setup. Please try again.");
      } finally {
        if (isCurrent()) setPreparing(false);
      }
    })();
  }, [userId, sessionLoading, meResolved, meLoading, meError, isActiveOwner, navigate]);

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    if (submitting || !enrollment) return;
    setError(null);
    setSubmitting(true);
    try {
      const ok = await challengeAndVerify(enrollment.factorId, code.replace(/\s/g, ""));
      if (!ok) {
        setError("That code isn't valid. Please try again with the current code.");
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
      if (userId) clearTotpEnrollment(userId);
      setEnrollment(null);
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
        title="Authenticator app setup"
        description="Preparing your two-factor setup."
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
      title="Authenticator app setup"
      description="Scan the QR code with your authenticator app, then enter the 6-digit code to confirm."
      footer={
        <button
          type="button"
          onClick={() => void signOut("/auth/login")}
          className="text-foreground underline-offset-4 hover:underline"
        >
          Sign out
        </button>
      }
    >
      {enrollment ? (
        <div className="mb-6 grid gap-6 sm:grid-cols-[auto_1fr] sm:items-center">
          <img
            src={enrollment.qrCode}
            alt="Authenticator setup QR code"
            className="mx-auto h-40 w-40 rounded-2xl border border-border bg-white p-2"
          />
          <div className="text-xs text-muted-foreground">
            <ol className="list-inside list-decimal space-y-2">
              <li>Install an authenticator app (1Password, Authy, Google Authenticator).</li>
              <li>Scan the QR code.</li>
              <li>Enter the 6-digit code below to confirm.</li>
            </ol>
            <button
              type="button"
              onClick={() => setShowSecret((v) => !v)}
              className="mt-3 text-foreground underline-offset-4 hover:underline"
            >
              {showSecret ? "Hide manual setup key" : "Can't scan? Show setup key"}
            </button>
            {showSecret ? (
              <p className="mt-2 break-all rounded-xl border border-border bg-surface-2 px-3 py-2 font-mono text-[11px] text-foreground">
                {enrollment.secret}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}

      <form aria-label="MFA enrollment form" onSubmit={handleVerify} noValidate>
        <label htmlFor="mfa_code" className="mb-1.5 block text-xs font-medium text-foreground">
          Authenticator code
        </label>
        <input
          id="mfa_code"
          name="mfa_code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          disabled={submitting || !enrollment}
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
          disabled={submitting || !enrollment || code.trim().length === 0}
          aria-busy={submitting}
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-primary text-sm font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-70"
        >
          {submitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
          {submitting ? "Verifying…" : "Confirm and enable"}
        </button>
      </form>
    </AuthLayout>
  );
}
