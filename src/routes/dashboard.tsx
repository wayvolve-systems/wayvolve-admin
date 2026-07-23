import { createFileRoute } from "@tanstack/react-router";
import { Plus, Users } from "lucide-react";

import { AppShell } from "@/components/admin/AppShell";
import {
  Breadcrumbs,
  DataTableShell,
  EmptyState,
  FilterBar,
  PageHeader,
  SearchInput,
  SectionCard,
  SkeletonRows,
  StatusBadge,
} from "@/components/admin/primitives";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard · Wayvolve Admin" },
      {
        name: "description",
        content:
          "Visual preview of the Wayvolve admin dashboard shell. No live data is displayed.",
      },
      { property: "og:title", content: "Wayvolve Admin — Dashboard" },
      { property: "og:description", content: "Wayvolve internal dashboard shell." },
    ],
  }),
  component: DashboardPreview,
});

function DashboardPreview() {
  return (
    <AppShell>
      <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
        <PageHeader
          eyebrow="Overview"
          title="Dashboard"
          description="This is a static preview of the Wayvolve admin shell. Authentication, data and live modules are not wired in this stage."
          breadcrumbs={<Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Dashboard" }]} />}
          actions={
            <>
              <Button variant="outline" className="rounded-full" disabled>
                Export
              </Button>
              <Button className="rounded-full" disabled>
                <Plus className="h-4 w-4" aria-hidden />
                New lead
              </Button>
            </>
          }
        />

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          <SectionCard title="Pipeline status" description="No live data in this preview.">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-3xl font-semibold text-foreground">—</div>
                <p className="mt-1 text-xs text-muted-foreground">Open leads</p>
              </div>
              <StatusBadge tone="neutral">Preview</StatusBadge>
            </div>
          </SectionCard>

          <SectionCard title="Content workflow" description="No live data in this preview.">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-3xl font-semibold text-foreground">—</div>
                <p className="mt-1 text-xs text-muted-foreground">Items awaiting review</p>
              </div>
              <StatusBadge tone="warning">Placeholder</StatusBadge>
            </div>
          </SectionCard>

          <SectionCard title="System" description="No live data in this preview.">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-3xl font-semibold text-foreground">Static</div>
                <p className="mt-1 text-xs text-muted-foreground">Shell-only preview</p>
              </div>
              <StatusBadge tone="success">Healthy</StatusBadge>
            </div>
          </SectionCard>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 xl:grid-cols-3">
          <SectionCard
            className="xl:col-span-2"
            title="Recent activity"
            description="No records are loaded — this table is a visual shell."
            actions={
              <SearchInput className="w-56" placeholder="Filter…" />
            }
          >
            <FilterBar className="mb-4">
              <Button variant="ghost" size="sm" className="rounded-full">All</Button>
              <Button variant="ghost" size="sm" className="rounded-full">Leads</Button>
              <Button variant="ghost" size="sm" className="rounded-full">Content</Button>
              <Button variant="ghost" size="sm" className="rounded-full">Users</Button>
            </FilterBar>
            <DataTableShell
              caption="Recent admin activity (visual shell only)"
              columns={["When", "Actor", "Action", "Target", "Status"]}
            >
              <tr>
                <td colSpan={5} className="px-4 py-10">
                  <EmptyState
                    title="No activity to show"
                    description="Modules will populate this table in a later stage. Nothing is queried yet."
                  />
                </td>
              </tr>
            </DataTableShell>
          </SectionCard>

          <SectionCard title="Team" description="Placeholder — no users loaded.">
            <EmptyState
              icon={Users}
              title="No team preview"
              description="User management will land in a later stage."
            />
          </SectionCard>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
          <SectionCard title="Loading state" description="Skeleton primitives used across the app.">
            <SkeletonRows rows={4} />
          </SectionCard>
          <SectionCard title="Status legend" description="Badge tokens.">
            <div className="flex flex-wrap gap-2">
              <StatusBadge tone="success">Active</StatusBadge>
              <StatusBadge tone="warning">Pending</StatusBadge>
              <StatusBadge tone="destructive">Blocked</StatusBadge>
              <StatusBadge tone="neutral">Draft</StatusBadge>
              <StatusBadge tone="info">Info</StatusBadge>
            </div>
          </SectionCard>
        </div>
      </div>
    </AppShell>
  );
}
