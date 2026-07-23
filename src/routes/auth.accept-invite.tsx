import { createFileRoute, redirect } from "@tanstack/react-router";

// Invitation flow is retired. Any direct hit on this URL is silently
// redirected to the sign-in page. The file is intentionally kept so the
// route remains resolvable and future flows can reuse the slot.
export const Route = createFileRoute("/auth/accept-invite")({
  ssr: false,
  beforeLoad: () => {
    throw redirect({ to: "/auth/login", replace: true });
  },
  component: () => null,
});
