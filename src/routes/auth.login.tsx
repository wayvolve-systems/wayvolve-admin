import { Link, createFileRoute } from "@tanstack/react-router";

import { AuthField, AuthLayout, AuthPrimaryButton } from "@/components/auth/AuthLayout";

export const Route = createFileRoute("/auth/login")({
  head: () => ({
    meta: [
      { title: "Sign in · Wayvolve Admin" },
      { name: "description", content: "Sign in to the Wayvolve administration console." },
      { property: "og:title", content: "Sign in · Wayvolve Admin" },
      { property: "og:description", content: "Wayvolve Admin sign-in." },
    ],
  }),
  component: LoginPage,
});

function LoginPage() {
  return (
    <AuthLayout
      eyebrow="Wayvolve Admin"
      title="Sign in"
      description="Use your Wayvolve email address. Authentication is not wired in this preview."
      footer={
        <>
          Trouble signing in?{" "}
          <Link to="/auth/forgot-password" className="text-foreground underline-offset-4 hover:underline">
            Recover access
          </Link>
        </>
      }
    >
      <form aria-label="Sign in form" onSubmit={(e) => e.preventDefault()}>
        <AuthField id="email" label="Work email" type="email" autoComplete="email" placeholder="you@wayvolve.com" />
        <AuthField id="password" label="Password" type="password" autoComplete="current-password" placeholder="••••••••" />
        <div className="mb-6 flex items-center justify-between text-xs">
          <label className="inline-flex items-center gap-2 text-muted-foreground">
            <input type="checkbox" disabled className="h-3.5 w-3.5 rounded border-border bg-background" />
            Remember this device
          </label>
          <Link to="/auth/forgot-password" className="text-muted-foreground hover:text-foreground">
            Forgot password?
          </Link>
        </div>
        <AuthPrimaryButton>Continue</AuthPrimaryButton>
        <p className="mt-4 text-center text-xs text-muted-foreground">
          Access is restricted to invited Wayvolve team members.
        </p>
      </form>
    </AuthLayout>
  );
}
