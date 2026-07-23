import { createFileRoute } from "@tanstack/react-router";
import { Workflow } from "lucide-react";

import { AppShell } from "@/components/admin/AppShell";
import { Breadcrumbs, EmptyState, PageHeader, SectionCard } from "@/components/admin/primitives";
import { RequireAuth } from "@/lib/auth";

export const Route = createFileRoute("/admin/automation")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Automation · Wayvolve Admin" },
      { name: "description", content: "Automation events for Wayvolve Admin." },
      { property: "og:title", content: "Automation · Wayvolve Admin" },
      { property: "og:description", content: "Automation events queue." },
    ],
  }),
  component: () => (
    <RequireAuth permission="automation.view">
      <AutomationPage />
    </RequireAuth>
  ),
});

function AutomationPage() {
  return (
    <AppShell>
      <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
        <PageHeader
          eyebrow="Administration"
          title="Automation"
          description="Automation events are not queried yet."
          breadcrumbs={
            <Breadcrumbs
              items={[
                { label: "Home", href: "/" },
                { label: "Administration" },
                { label: "Automation" },
              ]}
            />
          }
        />
        <SectionCard title="Automation queue" description="Placeholder — no queries in this stage.">
          <EmptyState
            icon={Workflow}
            title="Nothing to show yet"
            description="This screen will show the automation_events queue in a later stage."
          />
        </SectionCard>
      </div>
    </AppShell>
  );
}
