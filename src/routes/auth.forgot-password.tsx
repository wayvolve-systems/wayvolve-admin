import { Link, createFileRoute } from "@tanstack/react-router";

import { AuthField, AuthLayout, AuthPrimaryButton } from "@/components/auth/AuthLayout";

export const Route = createFileRoute("/auth/forgot-password")({
  head: () => ({
    meta: [
      { title: "Recover access · Wayvolve Admin" },
      { name: "description", content: "Request a password recovery email for Wayvolve Admin." },
      { property: "og:title", content: "Recover access · Wayvolve Admin" },
      { property: "og:description", content: "Password recovery for Wayvolve Admin." },
    ],
  }),
  component: ForgotPage,
});

function ForgotPage() {
  return (
    <AuthLayout
      eyebrow="Recovery"
      title="Forgot your password?"
      description="Enter your Wayvolve email and we'll send a recovery link."
      footer={
        <>
          Remembered it?{" "}
          <Link to="/auth/login" className="text-foreground underline-offset-4 hover:underline">
            Back to sign in
          </Link>
        </>
      }
    >
      <form aria-label="Password recovery form" onSubmit={(e) => e.preventDefault()}>
        <AuthField id="recover_email" label="Work email" type="email" autoComplete="email" />
        <AuthPrimaryButton>Send recovery link</AuthPrimaryButton>
      </form>
    </AuthLayout>
  );
}
