import { cn } from "@/lib/utils";
import logoAsset from "@/assets/wayvolve-lockup-v10.png.asset.json";

export function WayvolveMark({
  className,
  iconOnly = false,
}: {
  className?: string;
  iconOnly?: boolean;
}) {
  if (iconOnly) {
    return (
      <span
        className={cn(
          "inline-flex items-center justify-center overflow-hidden",
          "h-7 w-9 shrink-0",
          className,
        )}
        aria-label="Wayvolve"
      >
        <img
          src={logoAsset.url}
          alt="Wayvolve"
          className="h-7 w-auto max-w-none shrink-0 object-left"
          style={{ objectFit: "cover", width: "2.25rem", objectPosition: "left center" }}
          draggable={false}
        />
      </span>
    );
  }

  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 font-semibold tracking-tight text-foreground",
        className,
      )}
    >
      <img src={logoAsset.url} alt="Wayvolve" className="h-7 w-auto shrink-0" draggable={false} />
      <span className="eyebrow ml-1 mt-0.5 rounded-full border border-border px-2 py-0.5 text-[10px]">
        Admin
      </span>
    </span>
  );
}
