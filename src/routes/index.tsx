import { Link, createFileRoute } from "@tanstack/react-router";

import { WayvolveMark } from "@/components/admin/WayvolveMark";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Wayvolve Admin — Internal console" },
      {
        name: "description",
        content:
          "Sign in to the Wayvolve administration console to manage leads, content and internal operations.",
      },
      { property: "og:title", content: "Wayvolve Admin" },
      {
        property: "og:description",
        content: "Internal Wayvolve administration console.",
      },
    ],
  }),
  component: LandingPage,
});

function LandingPage() {
  return (
    <div className="relative flex min-h-screen flex-col bg-background text-foreground">
      <a
        href="#landing-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground"
      >
        Skip to content
      </a>

      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-6">
        <WayvolveMark />
        <Link
          to="/auth/login"
          className="rounded-full border border-border px-4 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          Sign in
        </Link>
      </header>

      <main
        id="landing-main"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center px-6 pb-16 text-center focus:outline-none"
      >
        <span className="eyebrow mb-5">Internal console</span>
        <h1 className="text-balance text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">
          Wayvolve Admin
        </h1>
        <p className="mt-4 max-w-xl text-pretty text-sm text-muted-foreground sm:text-base">
          A private workspace for the Wayvolve team to manage leads, testimonials,
          case studies, AI systems and site content. Access is restricted to invited
          team members.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link
            to="/auth/login"
            className="inline-flex h-11 items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Continue to sign in
          </Link>
          <Link
            to="/dashboard"
            className="inline-flex h-11 items-center justify-center rounded-full border border-border px-6 text-sm font-medium text-foreground hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Preview dashboard shell
          </Link>
        </div>
      </main>

      <footer className="mx-auto w-full max-w-6xl px-6 pb-8 text-center text-xs text-muted-foreground">
        Wayvolve Admin · Internal use only
      </footer>
    </div>
  );
}
