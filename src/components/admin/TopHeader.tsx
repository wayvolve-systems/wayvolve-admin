import { Menu, Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function TopHeader({
  onOpenMobileNav,
  className,
}: {
  onOpenMobileNav?: () => void;
  className?: string;
}) {
  return (
    <header
      className={cn(
        "sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border bg-background/90 px-4 backdrop-blur sm:px-6",
        className,
      )}
    >
      <Button
        variant="ghost"
        size="icon"
        className="rounded-full lg:hidden"
        aria-label="Open navigation"
        onClick={onOpenMobileNav}
      >
        <Menu className="h-5 w-5" aria-hidden />
      </Button>

      <div className="relative hidden max-w-md flex-1 md:block">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <label htmlFor="global-search" className="sr-only">
          Search
        </label>
        <input
          id="global-search"
          type="search"
          placeholder="Search leads, content, users…"
          className="h-10 w-full rounded-full border border-border bg-surface pl-9 pr-4 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>

      <div className="ml-auto flex items-center gap-2">
        <span className="hidden rounded-full border border-border px-3 py-1 text-xs text-muted-foreground sm:inline-flex">
          Preview environment
        </span>
        <div
          aria-hidden
          className="grid h-9 w-9 place-items-center rounded-full border border-border bg-surface text-xs font-semibold text-foreground"
        >
          W
        </div>
      </div>
    </header>
  );
}
