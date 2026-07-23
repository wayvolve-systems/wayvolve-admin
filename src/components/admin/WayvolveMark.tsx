import { cn } from "@/lib/utils";

export function WayvolveMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 font-semibold tracking-tight text-foreground",
        className,
      )}
    >
      <span
        aria-hidden
        className="grid h-7 w-7 place-items-center rounded-full bg-primary text-primary-foreground text-[13px] font-bold"
      >
        W
      </span>
      <span className="text-base uppercase tracking-wide">WAYVOLVE</span>
      <span className="eyebrow ml-1 mt-0.5 rounded-full border border-border px-2 py-0.5 text-[10px]">
        Admin
      </span>
    </span>
  );
}
