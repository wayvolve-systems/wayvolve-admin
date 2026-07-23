import { Link, createFileRoute } from "@tanstack/react-router";

import { AuthLayout } from "@/components/auth/AuthLayout";

export const Route = createFileRoute("/auth/session-expired")({
  head: () => ({
    meta: [
      { title: "Session expired · Wayvolve Admin" },
      { name: "description", content: "Your Wayvolve Admin session has expired." },
      { property: "og:title", content: "Session expired · Wayvolve Admin" },
      { property: "og:description", content: "Sign in again to continue." },
    ],
  }),
  component: SessionExpiredPage,
});

function SessionExpiredPage() {
  return (
    <AuthLayout
      eyebrow="Session"
      title="Your session has expired"
      description="For security, you've been signed out. Please sign in again to continue."
    >
      <Link
        to="/auth/login"
        className="inline-flex h-11 w-full items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Sign in again
      </Link>
    </AuthLayout>
  );
}
