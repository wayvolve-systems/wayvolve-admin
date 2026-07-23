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

          <SectionCard title="Modules" description="Nothing to show yet.">
            <EmptyState
              title="No modules loaded"
              description="Leads, content and administration screens ship in later stages."
            />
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
