import { createFileRoute, Link, useParams } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ArrowLeft, RefreshCw } from "lucide-react";

import { AppShell } from "@/components/admin/AppShell";
import {
  Breadcrumbs,
  EmptyState,
  ErrorState,
  PageHeader,
  SectionCard,
  StatusBadge,
  type StatusTone,
} from "@/components/admin/primitives";
import { Button } from "@/components/ui/button";
import { RequireAuth, useAuth } from "@/lib/auth";
import { usePermissions } from "@/lib/permission-gate";
import {
  LEAD_NOTE_MAX_LENGTH,
  LEAD_PRIORITIES,
  LEAD_STATUSES,
  createLeadNote,
  deleteLeadNote,
  getLeadById,
  listAssignableUsers,
  listLeadNotes,
  updateLeadAssignment,
  updateLeadNote,
  updateLeadPriority,
  updateLeadStatus,
  type AssignableUser,
  type LeadDetail,
  type LeadMutationResult,
  type LeadNote,
  type NoteDeleteResult,
  type NoteMutationResult,
} from "@/lib/leads.functions";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOT_FOUND_MESSAGE = "Lead not found or you do not have access.";
const UPDATE_UNAVAILABLE_MESSAGE =
  "This lead could not be updated. It may no longer be available to you.";
const GENERIC_ERROR_MESSAGE = "Something went wrong. Please try again.";

export const Route = createFileRoute("/admin/leads/$leadId")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Lead · Wayvolve Admin" },
      { name: "description", content: "Lead details and controlled updates." },
      { property: "og:title", content: "Lead · Wayvolve Admin" },
      { property: "og:description", content: "Lead details and controlled updates." },
    ],
  }),
  component: () => (
    <RequireAuth permission="leads.view">
      <LeadDetailPage />
    </RequireAuth>
  ),
});

function statusTone(status: string): StatusTone {
  switch (status) {
    case "Won":
      return "success";
    case "Lost":
    case "Spam":
      return "destructive";
    case "New":
    case "Contacted":
    case "Qualified":
    case "Meeting Booked":
    case "Proposal Sent":
      return "info";
    case "No Response":
    case "Not Ready Yet":
      return "warning";
    default:
      return "neutral";
  }
}

function priorityTone(priority: string): StatusTone {
  switch (priority) {
    case "Urgent":
      return "destructive";
    case "High":
      return "warning";
    case "Normal":
      return "info";
    default:
      return "neutral";
  }
}

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function LeadDetailPage() {
  const { leadId } = useParams({ from: "/admin/leads/$leadId" });
  const queryClient = useQueryClient();
  const { can } = usePermissions();
  const canUpdate = can("leads.update");
  const canAssign = can("leads.assign");
  const isValidId = UUID_RE.test(leadId);

  const detailQuery = useQuery<LeadDetail | null>({
    queryKey: ["lead", leadId],
    queryFn: () => getLeadById({ data: { leadId } }),
    enabled: isValidId,
    staleTime: 15_000,
    retry: 1,
  });

  if (!isValidId) {
    return (
      <AppShell>
        <NotFoundLayout />
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
        <PageHeader
          eyebrow="Operations"
          title={detailQuery.data?.name ?? "Lead"}
          description={detailQuery.data?.business_name ?? "Lead details."}
          breadcrumbs={
            <Breadcrumbs
              items={[
                { label: "Home", href: "/" },
                { label: "Operations" },
                { label: "Leads", href: "/admin/leads" },
                { label: detailQuery.data?.name ?? "Lead" },
              ]}
            />
          }
          actions={
            <Link
              to="/admin/leads"
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface-2 px-3 text-xs font-medium text-foreground hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
              Back to Leads
            </Link>
          }
        />

        {detailQuery.isError ? (
          <ErrorState
            title="Couldn't load this lead"
            description={GENERIC_ERROR_MESSAGE}
            action={
              <Button
                variant="outline"
                size="sm"
                onClick={() => detailQuery.refetch()}
                className="rounded-full"
              >
                <RefreshCw className="mr-2 h-4 w-4" aria-hidden />
                Retry
              </Button>
            }
          />
        ) : detailQuery.isPending ? (
          <LoadingSkeleton />
        ) : !detailQuery.data ? (
          <NotFoundLayout />
        ) : (
          <>
            <LeadDetailContent
              lead={detailQuery.data}
              canUpdate={canUpdate}
              canAssign={canAssign}
              onLeadUpdated={(next) => {
                queryClient.setQueryData(["lead", leadId], next);
                queryClient.invalidateQueries({ queryKey: ["leads"] });
              }}
            />
            <div className="mt-6">
              <LeadNotesSection leadId={leadId} />
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}

function NotFoundLayout() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6 lg:px-8">
      <PageHeader
        eyebrow="Operations"
        title="Lead"
        breadcrumbs={
          <Breadcrumbs
            items={[
              { label: "Home", href: "/" },
              { label: "Operations" },
              { label: "Leads", href: "/admin/leads" },
              { label: "Lead" },
            ]}
          />
        }
      />
      <EmptyState title="Unavailable" description={NOT_FOUND_MESSAGE} />
      <div className="mt-4">
        <Link
          to="/admin/leads"
          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface-2 px-3 text-xs font-medium text-foreground hover:bg-surface"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
          Back to Leads
        </Link>
      </div>
    </div>
  );
}

function LoadingSkeleton() {
  return (
    <div className="grid gap-4">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="h-32 animate-pulse rounded-2xl border border-border bg-surface" />
      ))}
    </div>
  );
}

function LeadDetailContent({
  lead,
  canUpdate,
  canAssign,
  onLeadUpdated,
}: {
  lead: LeadDetail;
  canUpdate: boolean;
  canAssign: boolean;
  onLeadUpdated: (next: LeadDetail) => void;
}) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <SectionCard title="Contact" description="How to reach this lead.">
        <DefinitionList
          items={[
            { label: "Full name", value: lead.name },
            { label: "Email", value: <a href={`mailto:${lead.email}`}>{lead.email}</a> },
            {
              label: "Phone",
              value: `${lead.phone_country_code} ${lead.phone_number}`.trim(),
            },
            {
              label: "Website",
              value: lead.website ? (
                <a
                  href={lead.website}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="underline"
                >
                  {lead.website}
                </a>
              ) : (
                "—"
              ),
            },
          ]}
        />
      </SectionCard>

      <SectionCard title="Business" description="Company and industry.">
        <DefinitionList
          items={[
            { label: "Business", value: lead.business_name },
            { label: "Industry", value: lead.industry },
            {
              label: "Services",
              value:
                lead.services.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {lead.services.map((s) => (
                      <StatusBadge key={s} tone="neutral">
                        {s}
                      </StatusBadge>
                    ))}
                  </div>
                ) : (
                  "—"
                ),
            },
            { label: "Source page", value: lead.source_page ?? "—" },
          ]}
        />
      </SectionCard>

      <SectionCard title="Enquiry" description="What the lead told us.">
        <p className="whitespace-pre-wrap text-sm text-foreground">
          {lead.biggest_challenge?.trim() ? lead.biggest_challenge : "—"}
        </p>
      </SectionCard>

      <SectionCard title="Lead management" description="Status, priority and ownership.">
        <div className="grid gap-4">
          <ReadOnlyRow
            label="Current status"
            value={<StatusBadge tone={statusTone(lead.status)}>{lead.status}</StatusBadge>}
          />
          <ReadOnlyRow
            label="Current priority"
            value={<StatusBadge tone={priorityTone(lead.priority)}>{lead.priority}</StatusBadge>}
          />
          <ReadOnlyRow
            label="Assigned to"
            value={lead.assigned_full_name ?? (lead.assigned_to ? "Unavailable" : "Unassigned")}
          />
          <ReadOnlyRow label="Created" value={formatDateTime(lead.created_at)} />
          <ReadOnlyRow label="Last updated" value={formatDateTime(lead.updated_at)} />

          {canUpdate ? (
            <div className="grid gap-4 border-t border-border pt-4">
              <StatusUpdater lead={lead} onUpdated={onLeadUpdated} />
              <PriorityUpdater lead={lead} onUpdated={onLeadUpdated} />
              {canAssign ? <AssignmentUpdater lead={lead} onUpdated={onLeadUpdated} /> : null}
            </div>
          ) : null}
        </div>
      </SectionCard>
    </div>
  );
}

function DefinitionList({ items }: { items: { label: string; value: React.ReactNode }[] }) {
  return (
    <dl className="grid gap-3">
      {items.map((it) => (
        <div key={it.label} className="grid grid-cols-[7rem_1fr] gap-3 text-sm">
          <dt className="text-xs uppercase tracking-wide text-muted-foreground">{it.label}</dt>
          <dd className="min-w-0 break-words text-foreground">{it.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function ReadOnlyRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[8rem_1fr] items-center gap-3 text-sm">
      <span className="text-xs uppercase tracking-wide text-muted-foreground">{label}</span>
      <span className="text-foreground">{value}</span>
    </div>
  );
}

type MutationFeedback = { tone: "success" | "error"; message: string } | null;

function useMutationFeedback() {
  const [feedback, setFeedback] = useState<MutationFeedback>(null);
  useEffect(() => {
    if (!feedback) return;
    const t = window.setTimeout(() => setFeedback(null), 4000);
    return () => window.clearTimeout(t);
  }, [feedback]);
  return { feedback, setFeedback } as const;
}

function FeedbackText({ feedback }: { feedback: MutationFeedback }) {
  if (!feedback) return null;
  return (
    <p
      role="status"
      aria-live="polite"
      className={
        "text-xs " +
        (feedback.tone === "success" ? "text-emerald-400" : "text-destructive-foreground")
      }
    >
      {feedback.message}
    </p>
  );
}

function StatusUpdater({
  lead,
  onUpdated,
}: {
  lead: LeadDetail;
  onUpdated: (next: LeadDetail) => void;
}) {
  const [value, setValue] = useState(lead.status);
  useEffect(() => setValue(lead.status), [lead.status]);
  const { feedback, setFeedback } = useMutationFeedback();

  const mutation = useMutation<LeadMutationResult, Error, string>({
    mutationFn: (status) => updateLeadStatus({ data: { leadId: lead.id, status } }),
    onSuccess: (result) => {
      if (result.ok) {
        onUpdated(result.lead);
        setFeedback({ tone: "success", message: "Status updated." });
      } else {
        setFeedback({ tone: "error", message: UPDATE_UNAVAILABLE_MESSAGE });
        setValue(lead.status);
      }
    },
    onError: () => {
      setFeedback({ tone: "error", message: GENERIC_ERROR_MESSAGE });
      setValue(lead.status);
    },
  });

  const dirty = value !== lead.status;

  return (
    <div className="grid gap-2">
      <label className="text-xs uppercase tracking-wide text-muted-foreground" htmlFor="status">
        Update status
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <select
          id="status"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          disabled={mutation.isPending}
          className="h-10 rounded-full border border-border bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
        >
          {LEAD_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <Button
          size="sm"
          className="rounded-full"
          disabled={!dirty || mutation.isPending}
          aria-busy={mutation.isPending}
          onClick={() => mutation.mutate(value)}
        >
          {mutation.isPending ? "Saving…" : "Save status"}
        </Button>
      </div>
      <FeedbackText feedback={feedback} />
    </div>
  );
}

function PriorityUpdater({
  lead,
  onUpdated,
}: {
  lead: LeadDetail;
  onUpdated: (next: LeadDetail) => void;
}) {
  const [value, setValue] = useState(lead.priority);
  useEffect(() => setValue(lead.priority), [lead.priority]);
  const { feedback, setFeedback } = useMutationFeedback();

  const mutation = useMutation<LeadMutationResult, Error, string>({
    mutationFn: (priority) => updateLeadPriority({ data: { leadId: lead.id, priority } }),
    onSuccess: (result) => {
      if (result.ok) {
        onUpdated(result.lead);
        setFeedback({ tone: "success", message: "Priority updated." });
      } else {
        setFeedback({ tone: "error", message: UPDATE_UNAVAILABLE_MESSAGE });
        setValue(lead.priority);
      }
    },
    onError: () => {
      setFeedback({ tone: "error", message: GENERIC_ERROR_MESSAGE });
      setValue(lead.priority);
    },
  });

  const dirty = value !== lead.priority;

  return (
    <div className="grid gap-2">
      <label className="text-xs uppercase tracking-wide text-muted-foreground" htmlFor="priority">
        Update priority
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <select
          id="priority"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          disabled={mutation.isPending}
          className="h-10 rounded-full border border-border bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
        >
          {LEAD_PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <Button
          size="sm"
          className="rounded-full"
          disabled={!dirty || mutation.isPending}
          aria-busy={mutation.isPending}
          onClick={() => mutation.mutate(value)}
        >
          {mutation.isPending ? "Saving…" : "Save priority"}
        </Button>
      </div>
      <FeedbackText feedback={feedback} />
    </div>
  );
}

function AssignmentUpdater({
  lead,
  onUpdated,
}: {
  lead: LeadDetail;
  onUpdated: (next: LeadDetail) => void;
}) {
  const assigneesQuery = useQuery<AssignableUser[]>({
    queryKey: ["assignable-users"],
    queryFn: () => listAssignableUsers(),
    staleTime: 60_000,
  });

  const [value, setValue] = useState<string>(lead.assigned_to ?? "");
  useEffect(() => setValue(lead.assigned_to ?? ""), [lead.assigned_to]);
  const { feedback, setFeedback } = useMutationFeedback();

  const mutation = useMutation<LeadMutationResult, Error, string | null>({
    mutationFn: (assignedTo) => updateLeadAssignment({ data: { leadId: lead.id, assignedTo } }),
    onSuccess: (result) => {
      if (result.ok) {
        onUpdated(result.lead);
        setFeedback({ tone: "success", message: "Assignment updated." });
      } else {
        setFeedback({ tone: "error", message: UPDATE_UNAVAILABLE_MESSAGE });
        setValue(lead.assigned_to ?? "");
      }
    },
    onError: () => {
      setFeedback({ tone: "error", message: GENERIC_ERROR_MESSAGE });
      setValue(lead.assigned_to ?? "");
    },
  });

  const dirty = (value || null) !== (lead.assigned_to ?? null);

  return (
    <div className="grid gap-2">
      <label className="text-xs uppercase tracking-wide text-muted-foreground" htmlFor="assignee">
        Assign to
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <select
          id="assignee"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          disabled={mutation.isPending || assigneesQuery.isPending}
          className="h-10 min-w-[16rem] rounded-full border border-border bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
        >
          <option value="">Unassigned</option>
          {(assigneesQuery.data ?? []).map((u) => (
            <option key={u.user_id} value={u.user_id}>
              {(u.full_name ?? u.email) + " · " + u.role}
            </option>
          ))}
        </select>
        <Button
          size="sm"
          className="rounded-full"
          disabled={!dirty || mutation.isPending}
          aria-busy={mutation.isPending}
          onClick={() => mutation.mutate(value ? value : null)}
        >
          {mutation.isPending ? "Saving…" : "Save assignment"}
        </Button>
      </div>
      {assigneesQuery.isError ? (
        <p className="text-xs text-destructive-foreground">Couldn&apos;t load assignees.</p>
      ) : null}
      <FeedbackText feedback={feedback} />
    </div>
  );
}
