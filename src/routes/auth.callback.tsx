import { createFileRoute } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";

import { AuthLayout } from "@/components/auth/AuthLayout";

export const Route = createFileRoute("/auth/callback")({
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
  return (
    <AuthLayout eyebrow="Session" title="Signing you in" description="Verifying your credentials.">
      <div className="flex flex-col items-center gap-4 py-6" role="status" aria-live="polite">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-hidden />
        <p className="text-sm text-muted-foreground">This preview shows the loading state only.</p>
      </div>
    </AuthLayout>
  );
}
