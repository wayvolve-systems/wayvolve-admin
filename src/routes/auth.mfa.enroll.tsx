import { createFileRoute } from "@tanstack/react-router";

import { AuthLayout, AuthPrimaryButton } from "@/components/auth/AuthLayout";

export const Route = createFileRoute("/auth/mfa/enroll")({
  head: () => ({
    meta: [
      { title: "Enable MFA · Wayvolve Admin" },
      { name: "description", content: "Enroll multi-factor authentication for Wayvolve Admin." },
      { property: "og:title", content: "Enable MFA · Wayvolve Admin" },
      { property: "og:description", content: "MFA enrollment for Wayvolve Admin." },
    ],
  }),
  component: EnrollPage,
});

function EnrollPage() {
  return (
    <AuthLayout
      eyebrow="Security"
      title="Enable two-factor authentication"
      description="Scan the QR code with your authenticator app, then enter the 6-digit code to confirm."
    >
      <div className="mb-6 grid gap-6 sm:grid-cols-[auto_1fr] sm:items-center">
        <div
          aria-hidden
          className="mx-auto grid h-40 w-40 place-items-center rounded-2xl border border-dashed border-border bg-surface-2 text-xs text-muted-foreground"
        >
          QR preview
        </div>
        <ol className="list-inside list-decimal space-y-2 text-xs text-muted-foreground">
          <li>Install an authenticator app (1Password, Authy, Google Authenticator).</li>
          <li>Scan the QR code.</li>
          <li>Enter the 6-digit code below to confirm.</li>
        </ol>
      </div>
      <form aria-label="MFA enrollment form" onSubmit={(e) => e.preventDefault()}>
        <label htmlFor="mfa_code" className="mb-1.5 block text-xs font-medium text-foreground">
          6-digit code
        </label>
        <input
          id="mfa_code"
          name="mfa_code"
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={6}
          disabled
          className="mb-6 h-11 w-full rounded-full border border-border bg-background px-4 text-center text-lg tracking-[0.4em] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-70"
          placeholder="••••••"
        />
        <AuthPrimaryButton>Confirm and enable</AuthPrimaryButton>
      </form>
    </AuthLayout>
  );
}
