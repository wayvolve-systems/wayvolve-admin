import { createFileRoute } from "@tanstack/react-router";
import { Workflow } from "lucide-react";

import { AppShell } from "@/components/admin/AppShell";
import {
  Breadcrumbs,
  EmptyState,
  PageHeader,
  SectionCard,
} from "@/components/admin/primitives";

export const Route = createFileRoute("/admin/automation")({
  head: () => ({
    meta: [
      { title: "Automation · WAYVOLVE Admin" },
      {
        name: "description",
        content:
          "Placeholder for the WAYVOLVE Admin automation module. No automation events are queried in this preview.",
      },
      { property: "og:title", content: "Automation · WAYVOLVE Admin" },
      {
        property: "og:description",
        content: "Static placeholder for the WAYVOLVE Admin automation module.",
      },
    ],
  }),
  component: AutomationPage,
});

function AutomationPage() {
  return (
    <AppShell>
      <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
        <PageHeader
          eyebrow="Administration"
          title="Automation"
          description="Static placeholder for the automation module. No events are queried in this preview."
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

        <SectionCard title="Automation events" description="Nothing is loaded yet.">
          <EmptyState
            icon={Workflow}
            title="No automation events"
            description="This module will surface workflow runs and triggers in a later stage."
          />
        </SectionCard>
      </div>
    </AppShell>
  );
}
