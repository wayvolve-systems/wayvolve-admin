import { Link, createFileRoute } from "@tanstack/react-router";

import { AuthLayout } from "@/components/auth/AuthLayout";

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
        <Link
          to="/auth/login"
          className="inline-flex h-11 items-center justify-center rounded-full border border-border text-sm font-medium text-foreground hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Sign in as a different user
        </Link>
      </div>
    </AuthLayout>
  );
}
