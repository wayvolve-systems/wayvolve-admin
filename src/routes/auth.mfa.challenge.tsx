import { createFileRoute } from "@tanstack/react-router";

import { AuthLayout, AuthPrimaryButton } from "@/components/auth/AuthLayout";

export const Route = createFileRoute("/auth/mfa/challenge")({
  head: () => ({
    meta: [
      { title: "Verify code · Wayvolve Admin" },
      { name: "description", content: "Enter your two-factor authentication code." },
      { property: "og:title", content: "Verify code · Wayvolve Admin" },
      { property: "og:description", content: "MFA verification for Wayvolve Admin." },
    ],
  }),
  component: ChallengePage,
});

function ChallengePage() {
  return (
    <AuthLayout
      eyebrow="Security"
      title="Enter your verification code"
      description="Open your authenticator app and enter the current 6-digit code."
    >
      <form aria-label="MFA verification form" onSubmit={(e) => e.preventDefault()}>
        <label htmlFor="mfa_challenge" className="mb-1.5 block text-xs font-medium text-foreground">
          6-digit code
        </label>
        <input
          id="mfa_challenge"
          name="mfa_challenge"
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={6}
          disabled
          className="mb-6 h-11 w-full rounded-full border border-border bg-background px-4 text-center text-lg tracking-[0.4em] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-70"
          placeholder="••••••"
        />
        <AuthPrimaryButton>Verify</AuthPrimaryButton>
        <p className="mt-4 text-center text-xs text-muted-foreground">
          Lost your device? Contact a Wayvolve owner.
        </p>
      </form>
    </AuthLayout>
  );
}
