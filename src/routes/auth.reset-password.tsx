import { createFileRoute } from "@tanstack/react-router";

import { AuthField, AuthLayout, AuthPrimaryButton } from "@/components/auth/AuthLayout";

export const Route = createFileRoute("/auth/reset-password")({
  head: () => ({
    meta: [
      { title: "Reset password · Wayvolve Admin" },
      { name: "description", content: "Choose a new Wayvolve Admin password." },
      { property: "og:title", content: "Reset password · Wayvolve Admin" },
      { property: "og:description", content: "Set a new password for Wayvolve Admin." },
    ],
  }),
  component: ResetPage,
});

function ResetPage() {
  return (
    <AuthLayout
      eyebrow="Recovery"
      title="Choose a new password"
      description="Your recovery link has been verified. Set a new password to continue."
    >
      <form aria-label="Reset password form" onSubmit={(e) => e.preventDefault()}>
        <AuthField id="new_password" label="New password" type="password" autoComplete="new-password" hint="At least 12 characters." />
        <AuthField id="confirm_password" label="Confirm new password" type="password" autoComplete="new-password" />
        <AuthPrimaryButton>Update password</AuthPrimaryButton>
      </form>
    </AuthLayout>
  );
}
