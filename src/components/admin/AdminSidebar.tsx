import { Link, useRouterState } from "@tanstack/react-router";
import {
  CalendarDays,
  CopyCheck,
  LayoutDashboard,
  ListChecks,
  LogOut,
  MessageSquareQuote,
  PanelLeftClose,
  PanelLeftOpen,
  Trash2,
  UserRound,
  Users,
  Workflow,
} from "lucide-react";
import type { ComponentType, SVGProps } from "react";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth";
import { usePermissions } from "@/lib/permission-gate";
import type { Permission } from "@/lib/permissions";
import { WayvolveMark } from "./WayvolveMark";

function formatRoleLabel(role: string | null | undefined): string {
  switch (role) {
    case "owner":
      return "Owner";
    case "administrator":
      return "Administrator";
    case "sales":
      return "Sales";
    case "content_editor":
      return "Content Editor";
    case "viewer":
      return "Viewer";
    default:
      return role ? role.charAt(0).toUpperCase() + role.slice(1).replace(/_/g, " ") : "—";
  }
}

type NavItem = {
  label: string;
  href: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  permission: Permission;
};

type NavGroup = { label: string; items: NavItem[] };

export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Overview",
    items: [
      {
        label: "Dashboard",
        href: "/dashboard",
        icon: LayoutDashboard,
        permission: "dashboard.view",
      },
    ],
  },
  {
    label: "Operations",
    items: [
      {
        label: "Leads",
        href: "/admin/leads",
        icon: Users,
        permission: "leads.view",
      },
      {
        label: "Duplicate Review",
        href: "/admin/duplicate-leads",
        icon: CopyCheck,
        permission: "duplicates.review",
      },
      {
        label: "Meetings",
        href: "/admin/meetings",
        icon: CalendarDays,
        permission: "meetings.view",
      },
      {
        label: "Follow-up Tasks",
        href: "/admin/follow-up-tasks",
        icon: ListChecks,
        permission: "leads.view",
      },
    ],
  },
  {
    label: "Content",
    items: [
      {
        label: "Testimonials",
        href: "/admin/testimonials",
        icon: MessageSquareQuote,
        permission: "content.view",
      },
      {
        label: "Founder",
        href: "/admin/founder",
        icon: UserRound,
        permission: "content.view",
      },
    ],
  },
  {
    label: "Administration",
    items: [
      {
        label: "Automation",
        href: "/admin/automation",
        icon: Workflow,
        permission: "automation.view",
      },
    ],
  },
  {
    label: "Recycle Bin",
    items: [
      {
        label: "Deleted Leads",
        href: "/admin/recycle-bin/leads",
        icon: Trash2,
        permission: "leads.delete",
      },
    ],
  },
];

export function AdminSidebar({
  onNavigate,
  className,
  collapsed = false,
  onToggleCollapsed,
}: {
  onNavigate?: () => void;
  className?: string;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
}) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { can } = usePermissions();
  const { me, signOut } = useAuth();
  const visibleGroups = NAV_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter((i) => can(i.permission)),
  })).filter((g) => g.items.length > 0);

  return (
    <TooltipProvider delayDuration={100}>
      <nav
        aria-label="Primary"
        className={cn(
          "flex h-full w-full flex-col gap-6 bg-sidebar text-sidebar-foreground",
          className,
        )}
      >
        <div
          className={cn(
            "flex items-center gap-2 pt-6",
            collapsed ? "flex-col px-2" : "justify-between px-5",
          )}
        >
          <Link to="/dashboard" aria-label="Wayvolve Admin home" onClick={onNavigate}>
            <WayvolveMark iconOnly={collapsed} />
          </Link>
          {onToggleCollapsed ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="hidden shrink-0 rounded-full lg:inline-flex"
                  aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                  aria-expanded={!collapsed}
                  onClick={onToggleCollapsed}
                >
                  {collapsed ? (
                    <PanelLeftOpen className="h-4 w-4" aria-hidden />
                  ) : (
                    <PanelLeftClose className="h-4 w-4" aria-hidden />
                  )}
                </Button>
              </TooltipTrigger>
              <TooltipContent side="right">
                {collapsed ? "Expand sidebar" : "Collapse sidebar"}
              </TooltipContent>
            </Tooltip>
          ) : null}
        </div>

        <div className={cn("flex-1 overflow-y-auto pb-6", collapsed ? "px-2" : "px-3")}>
          {visibleGroups.map((group) => (
            <div key={group.label} className="mb-6">
              {collapsed ? null : <div className="eyebrow px-3 pb-2">{group.label}</div>}
              <ul className="flex flex-col gap-1">
                {group.items.map((item) => {
                  const active = pathname === item.href;
                  const Icon = item.icon;
                  const link = (
                    <Link
                      to={item.href}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      aria-label={collapsed ? item.label : undefined}
                      className={cn(
                        "group flex items-center gap-3 rounded-full py-2 text-sm font-medium transition-colors",
                        collapsed ? "justify-center px-2" : "px-3",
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
                      {collapsed ? null : <span className="truncate">{item.label}</span>}
                    </Link>
                  );
                  return (
                    <li key={`${group.label}-${item.label}`}>
                      {collapsed ? (
                        <Tooltip>
                          <TooltipTrigger asChild>{link}</TooltipTrigger>
                          <TooltipContent side="right">{item.label}</TooltipContent>
                        </Tooltip>
                      ) : (
                        link
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>

        <div className={cn("border-t border-sidebar-border py-4", collapsed ? "px-2" : "px-5")}>
          {me ? (
            collapsed ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <div
                    className="mx-auto grid h-9 w-9 shrink-0 place-items-center rounded-full bg-surface-2 text-xs font-semibold"
                    aria-label={me.fullName || me.email}
                  >
                    {(me.fullName || me.email).trim().charAt(0).toUpperCase()}
                  </div>
                </TooltipTrigger>
                <TooltipContent side="right">
                  {me.fullName || me.email} · {formatRoleLabel(me.role)}
                </TooltipContent>
              </Tooltip>
            ) : (
              <div className="flex items-center gap-3">
                <div
                  aria-hidden
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-surface-2 text-xs font-semibold"
                >
                  {(me.fullName || me.email).trim().charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">
                    {me.fullName || me.email}
                  </p>
                  <p className="truncate text-[11px] uppercase tracking-wide text-muted-foreground">
                    {formatRoleLabel(me.role)}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="shrink-0 rounded-full"
                  aria-label="Sign out"
                  onClick={() => void signOut("/auth/login")}
                >
                  <LogOut className="h-4 w-4" aria-hidden />
                </Button>
              </div>
            )
          ) : null}
        </div>
      </nav>
    </TooltipProvider>
  );
}
