import { Link, createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "WAYVOLVE ADMIN — Internal console" },
      {
        name: "description",
        content:
          "Sign in to the WAYVOLVE administration console.",
      },
      { property: "og:title", content: "WAYVOLVE ADMIN" },
      {
        property: "og:description",
        content: "Internal WAYVOLVE administration console.",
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

      <main
        id="landing-main"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center px-6 pb-16 text-center focus:outline-none"
      >
        <span className="eyebrow mb-5">INTERNAL CONSOLE</span>
        <h1 className="text-balance text-4xl font-semibold uppercase tracking-tight text-foreground sm:text-5xl">
          WAYVOLVE ADMIN
        </h1>
        <div className="mt-10">
          <Link
            to="/auth/login"
            className="inline-flex h-11 items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Sign in
          </Link>
        </div>
      </main>

      <footer className="mx-auto w-full max-w-6xl px-6 pb-8 text-center text-xs uppercase tracking-wide text-muted-foreground">
        WAYVOLVE ADMIN · INTERNAL USE ONLY
      </footer>
    </div>
  );
}
