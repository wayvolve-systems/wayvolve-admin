import { cn } from "@/lib/utils";
import logoAsset from "@/assets/wayvolve-lockup-v5.png.asset.json";

export function WayvolveMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 font-semibold tracking-tight text-foreground",
        className,
      )}
    >
      <img
        src={logoAsset.url}
        alt="Wayvolve"
        className="h-7 w-auto shrink-0"
        draggable={false}
      />
      <span className="eyebrow ml-1 mt-0.5 rounded-full border border-border px-2 py-0.5 text-[10px]">
        Admin
      </span>
    </span>
  );
}
