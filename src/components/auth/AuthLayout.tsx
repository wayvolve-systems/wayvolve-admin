import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";

import { WayvolveMark } from "@/components/admin/WayvolveMark";
import { cn } from "@/lib/utils";

export function AuthLayout({
  eyebrow,
  title,
  description,
  children,
  footer,
  className,
}: {
  eyebrow?: string;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}) {
  return (
    <div className="relative flex min-h-screen flex-col bg-background text-foreground">
      <a
        href="#auth-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground"
      >
        Skip to content
      </a>

      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-6">
        <Link to="/" aria-label="Wayvolve Admin home">
          <WayvolveMark />
        </Link>
        <Link
          to="/auth/login"
          className="rounded-full border border-border px-4 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          Sign in
        </Link>
      </header>

      <main
        id="auth-main"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-6 pb-16 focus:outline-none"
      >
        <div
          className={cn(
            "rounded-3xl border border-border bg-surface p-8 shadow-[0_1px_0_rgba(255,255,255,0.03)_inset]",
            className,
          )}
        >
          {eyebrow ? <div className="eyebrow mb-3">{eyebrow}</div> : null}
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">{title}</h1>
          {description ? (
            <p className="mt-2 text-sm text-muted-foreground">{description}</p>
          ) : null}
          <div className="mt-6">{children}</div>
        </div>
        {footer ? (
          <div className="mt-6 text-center text-xs text-muted-foreground">{footer}</div>
        ) : null}
      </main>

      <footer className="mx-auto w-full max-w-6xl px-6 pb-8 text-center text-xs text-muted-foreground">
        Wayvolve Admin · Internal use only
      </footer>
    </div>
  );
}

export function AuthField({
  id,
  label,
  type = "text",
  placeholder,
  autoComplete,
  hint,
}: {
  id: string;
  label: string;
  type?: string;
  placeholder?: string;
  autoComplete?: string;
  hint?: string;
}) {
  return (
    <div className="mb-4">
      <label htmlFor={id} className="mb-1.5 block text-xs font-medium text-foreground">
        {label}
      </label>
      <input
        id={id}
        name={id}
        type={type}
        placeholder={placeholder}
        autoComplete={autoComplete}
        disabled
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="h-11 w-full rounded-full border border-border bg-background px-4 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-70"
      />
      {hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function AuthPrimaryButton({ children }: { children: ReactNode }) {
  return (
    <button
      type="button"
      disabled
      aria-disabled
      className="h-11 w-full rounded-full bg-primary text-sm font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-90"
    >
      {children}
    </button>
  );
}
