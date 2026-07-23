import { createFileRoute } from "@tanstack/react-router";

import { AuthLayout } from "@/components/auth/AuthLayout";

export const Route = createFileRoute("/auth/inactive")({
  head: () => ({
    meta: [
      { title: "Account inactive · Wayvolve Admin" },
      { name: "description", content: "Your Wayvolve Admin account is currently inactive." },
      { property: "og:title", content: "Account inactive · Wayvolve Admin" },
      { property: "og:description", content: "Account inactive." },
    ],
  }),
  component: InactivePage,
});

function InactivePage() {
  return (
    <AuthLayout
      eyebrow="Account"
      title="Your account is inactive"
      description="A Wayvolve owner has deactivated this account. Reach out to your team owner to restore access."
    >
      <div className="rounded-2xl border border-border bg-surface-2 p-4 text-xs text-muted-foreground">
        If you believe this is a mistake, contact a Wayvolve owner. Sessions and access have been
        revoked until the account is reactivated.
      </div>
    </AuthLayout>
  );
}
