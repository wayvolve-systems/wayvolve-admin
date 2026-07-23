import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";

import { isRecognizedRole, useAuth } from "@/lib/auth";

export const Route = createFileRoute("/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "WAYVOLVE ADMIN — Internal console" },
      { name: "description", content: "Sign in to the WAYVOLVE administration console." },
      { property: "og:title", content: "WAYVOLVE ADMIN" },
      { property: "og:description", content: "Internal WAYVOLVE administration console." },
    ],
  }),
  component: IndexRedirect,
});

function IndexRedirect() {
  const { session, sessionLoading, me, meLoading, meError, signOut } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (sessionLoading) return;
    if (!session) {
      navigate({ to: "/auth/login", replace: true });
      return;
    }
    if (meLoading || meError || !me) return;
    if (!me.hasProfile || !me.role) {
      navigate({ to: "/auth/unauthorized", replace: true });
      return;
    }
    if (!me.isActive) {
      void signOut("/auth/inactive");
      return;
    }
    if (!isRecognizedRole(me.role)) {
      navigate({ to: "/auth/unauthorized", replace: true });
      return;
    }
    navigate({ to: "/dashboard", replace: true });
  }, [session, sessionLoading, me, meLoading, meError, navigate, signOut]);

  return (
    <div
      role="status"
      aria-live="polite"
      className="grid min-h-screen place-items-center bg-background text-sm text-muted-foreground"
    >
      Loading…
    </div>
  );
}
