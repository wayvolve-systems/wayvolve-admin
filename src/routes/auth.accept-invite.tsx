import { createFileRoute } from "@tanstack/react-router";

import { AuthField, AuthLayout, AuthPrimaryButton } from "@/components/auth/AuthLayout";

export const Route = createFileRoute("/auth/accept-invite")({
  head: () => ({
    meta: [
      { title: "Accept invitation · Wayvolve Admin" },
      { name: "description", content: "Accept your Wayvolve Admin invitation." },
      { property: "og:title", content: "Accept invitation · Wayvolve Admin" },
      { property: "og:description", content: "Set up your Wayvolve Admin account." },
    ],
  }),
  component: AcceptInvitePage,
});

function AcceptInvitePage() {
  return (
    <AuthLayout
      eyebrow="Invitation"
      title="Set up your account"
      description="You were invited to the Wayvolve Admin workspace. Choose a password to continue."
    >
      <form aria-label="Accept invitation form" onSubmit={(e) => e.preventDefault()}>
        <AuthField id="full_name" label="Full name" placeholder="Alex Doe" autoComplete="name" />
        <AuthField id="new_password" label="Create a password" type="password" autoComplete="new-password" hint="At least 12 characters." />
        <AuthField id="confirm_password" label="Confirm password" type="password" autoComplete="new-password" />
        <div className="mt-2">
          <AuthPrimaryButton>Create account</AuthPrimaryButton>
        </div>
      </form>
    </AuthLayout>
  );
}
