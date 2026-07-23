import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowRight, Users } from "lucide-react";

import { AppShell } from "@/components/admin/AppShell";
import {
  Breadcrumbs,
  EmptyState,
  PageHeader,
  SectionCard,
  StatusBadge,
} from "@/components/admin/primitives";
import { RequireAuth, useAuth } from "@/lib/auth";
import { usePermissions } from "@/lib/permission-gate";

export const Route = createFileRoute("/dashboard")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Dashboard · Wayvolve Admin" },
      {
        name: "description",
        content: "Wayvolve admin dashboard. Live modules land in later stages.",
      },
      { property: "og:title", content: "Wayvolve Admin — Dashboard" },
      { property: "og:description", content: "Wayvolve internal dashboard." },
    ],
  }),
  component: DashboardRoute,
});

function DashboardRoute() {
  return (
    <RequireAuth permission="dashboard.view">
      <DashboardContent />
    </RequireAuth>
  );
}

function DashboardContent() {
  const { me } = useAuth();
  const { can } = usePermissions();
  const canViewLeads = can("leads.view");
  return (
    <AppShell>
      <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
        <PageHeader
          eyebrow="Overview"
          title={me?.fullName ? `Welcome, ${me.fullName}` : "Dashboard"}
          description="You're signed in. Product modules land in later stages."
          breadcrumbs={
            <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Dashboard" }]} />
          }
        />

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          <SectionCard title="Session" description="You are signed in.">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm text-foreground">{me?.email}</div>
                <p className="mt-1 text-xs uppercase tracking-wide text-muted-foreground">
                  Role: {me?.role ?? "—"}
                </p>
              </div>
              <StatusBadge tone="success">Active</StatusBadge>
            </div>
          </SectionCard>

          <SectionCard title="Modules" description="Available to your role.">
            {canViewLeads ? (
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-foreground">Leads</div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Browse inbound leads visible to your role.
                  </p>
                </div>
                <Link
                  to="/admin/leads"
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface-2 px-3 text-xs font-medium text-foreground hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Open
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                </Link>
              </div>
            ) : (
              <EmptyState
                title="No modules for your role yet"
                description="Additional modules will appear here as they ship."
              />
            )}
          </SectionCard>

          <SectionCard title="Team" description="User management ships later.">
            <EmptyState
              icon={Users}
              title="No team preview"
              description="Owner-only user management lands in a later stage."
            />
          </SectionCard>
        </div>
      </div>
    </AppShell>
  );
}
