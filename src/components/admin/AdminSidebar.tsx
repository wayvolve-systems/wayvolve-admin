import { Link, useRouterState } from "@tanstack/react-router";
import {
  LayoutDashboard,
  Users,
  MessageSquareQuote,
  BookMarked,
  HelpCircle,
  Bot,
  Tags,
  Mic,
  Settings,
  ShieldCheck,
  ScrollText,
  Workflow,
} from "lucide-react";
import type { ComponentType, SVGProps } from "react";

import { cn } from "@/lib/utils";
import { WayvolveMark } from "./WayvolveMark";

type NavItem = {
  label: string;
  href: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
};

type NavGroup = { label: string; items: NavItem[] };

export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Overview",
    items: [{ label: "Dashboard", href: "/dashboard", icon: LayoutDashboard }],
  },
  {
    label: "Pipeline",
    items: [
      { label: "Leads", href: "/dashboard", icon: Users },
      { label: "Content workflow", href: "/dashboard", icon: Workflow },
    ],
  },
  {
    label: "Content",
    items: [
      { label: "Testimonials", href: "/dashboard", icon: MessageSquareQuote },
      { label: "Case studies", href: "/dashboard", icon: BookMarked },
      { label: "FAQs", href: "/dashboard", icon: HelpCircle },
      { label: "AI systems", href: "/dashboard", icon: Bot },
      { label: "Industry tags", href: "/dashboard", icon: Tags },
      { label: "Voice samples", href: "/dashboard", icon: Mic },
    ],
  },
  {
    label: "Administration",
    items: [
      { label: "Users & roles", href: "/dashboard", icon: ShieldCheck },
      { label: "Audit log", href: "/dashboard", icon: ScrollText },
      { label: "Automation", href: "/admin/automation", icon: Workflow },
      { label: "Site settings", href: "/dashboard", icon: Settings },
    ],
  },

];

export function AdminSidebar({
  onNavigate,
  className,
}: {
  onNavigate?: () => void;
  className?: string;
}) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  return (
    <nav
      aria-label="Primary"
      className={cn(
        "flex h-full w-full flex-col gap-6 bg-sidebar text-sidebar-foreground",
        className,
      )}
    >
      <div className="px-5 pt-6">
        <Link to="/dashboard" aria-label="Wayvolve Admin home" onClick={onNavigate}>
          <WayvolveMark />
        </Link>
      </div>

      <div className="flex-1 overflow-y-auto px-3 pb-6">
        {NAV_GROUPS.map((group) => (
          <div key={group.label} className="mb-6">
            <div className="eyebrow px-3 pb-2">{group.label}</div>
            <ul className="flex flex-col gap-1">
              {group.items.map((item) => {
                const active = pathname === item.href;
                const Icon = item.icon;
                return (
                  <li key={`${group.label}-${item.label}`}>
                    <Link
                      to={item.href}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "group flex items-center gap-3 rounded-full px-3 py-2 text-sm font-medium transition-colors",
                        "text-muted-foreground hover:bg-sidebar-accent hover:text-foreground",
                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        active && "bg-sidebar-accent text-foreground",
                      )}
                    >
                      <Icon
                        className={cn(
                          "h-4 w-4 shrink-0",
                          active ? "text-foreground" : "text-muted-foreground",
                        )}
                        aria-hidden
                      />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>

      <div className="border-t border-sidebar-border px-5 py-4">
        <div className="flex items-center gap-3">
          <div
            aria-hidden
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-surface-2 text-xs font-semibold"
          >
            —
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-foreground">Signed-out preview</p>
            <p className="truncate text-xs text-muted-foreground">Authentication not wired</p>
          </div>
        </div>
      </div>
    </nav>
  );
}
