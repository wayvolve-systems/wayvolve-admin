import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";

import { AuthLayout } from "@/components/auth/AuthLayout";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/auth/unauthorized")({
  head: () => ({
    meta: [
      { title: "Access denied · Wayvolve Admin" },
      { name: "description", content: "You do not have access to this area." },
      { property: "og:title", content: "Access denied · Wayvolve Admin" },
      { property: "og:description", content: "Access denied." },
    ],
  }),
  component: UnauthorizedPage,
});

function UnauthorizedPage() {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const [switching, setSwitching] = useState(false);

  async function handleSwitchUser() {
    if (switching) return;
    setSwitching(true);
    try {
      // signOut() clears queries, calls supabase.auth.signOut(), and
      // replaces the history entry with /auth/login so the current
      // (unauthorized) route can't be restored via Back.
      await signOut("/auth/login");
    } catch {
      // Fall back to a hard navigate if signOut failed for any reason.
      navigate({ to: "/auth/login", replace: true });
    }
  }

  return (
    <AuthLayout
      eyebrow="403"
      title="You don't have access to that area"
      description="Your Wayvolve role doesn't include permission for this resource. Ask an owner if you believe this is a mistake."
    >
      <div className="flex flex-col gap-3">
        <Link
          to="/dashboard"
          className="inline-flex h-11 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Back to dashboard
        </Link>
        <button
          type="button"
          onClick={handleSwitchUser}
          disabled={switching}
          aria-busy={switching}
          className="inline-flex h-11 items-center justify-center rounded-full border border-border text-sm font-medium text-foreground hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-70"
        >
          {switching ? "Signing out…" : "Sign in as a different user"}
        </button>
      </div>
    </AuthLayout>
  );
}
