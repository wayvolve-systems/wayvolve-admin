import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

import { AuthLayout } from "@/components/auth/AuthLayout";
import { supabase } from "@/integrations/supabase/client";
import { sanitizeNext } from "@/lib/auth";

export const Route = createFileRoute("/auth/callback")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Signing in… · Wayvolve Admin" },
      { name: "description", content: "Completing sign-in for Wayvolve Admin." },
      { property: "og:title", content: "Signing in · Wayvolve Admin" },
      { property: "og:description", content: "Completing sign-in." },
    ],
  }),
  component: CallbackPage,
});

function CallbackPage() {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const url = new URL(window.location.href);
        const params = url.searchParams;
        const code = params.get("code");
        const errParam = params.get("error_description") || params.get("error");
        const next = sanitizeNext(params.get("next"));

        if (errParam) {
          if (!cancelled) setError("This link is no longer valid. Please request a new one.");
          return;
        }

        if (code) {
          const { error: exErr } = await supabase.auth.exchangeCodeForSession(code);
          if (exErr) {
            if (!cancelled) setError("This link is no longer valid. Please request a new one.");
            return;
          }
        } else {
          // No code, no error: fall through and let session check handle it.
        }

        const { data } = await supabase.auth.getSession();
        if (cancelled) return;
        if (!data.session) {
          setError("Your sign-in session could not be established.");
          return;
        }
        navigate({ to: next, replace: true });
      } catch {
        if (!cancelled) setError("Something went wrong completing sign-in.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  if (error) {
    return (
      <AuthLayout eyebrow="Session" title="Sign-in link invalid" description={error}>
        <div className="flex flex-col gap-3">
          <a
            href="/auth/login"
            className="inline-flex h-11 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Back to sign in
          </a>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout eyebrow="Session" title="Signing you in" description="Verifying your credentials.">
      <div className="flex flex-col items-center gap-4 py-6" role="status" aria-live="polite">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-hidden />
        <p className="text-sm text-muted-foreground">One moment…</p>
      </div>
    </AuthLayout>
  );
}
