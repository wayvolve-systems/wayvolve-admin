import { createFileRoute, Link, useNavigate, useParams } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { AppShell } from "@/components/admin/AppShell";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { softDeleteLead } from "@/lib/lead-recycle-bin.functions";
import { leadLifecycleMessage } from "@/lib/lead-recycle-bin";
import {
  Breadcrumbs,
  EmptyState,
  ErrorState,
  PageHeader,
  SectionCard,
  StatusBadge,
  type StatusTone,
} from "@/components/admin/primitives";
import {
  leadPriorityTone as priorityTone,
  leadStatusTone as statusTone,
} from "@/lib/lead-status-tone";
import { Button } from "@/components/ui/button";
import { RequireAuth, useAuth } from "@/lib/auth";
import { usePermissions } from "@/lib/permission-gate";
import { LEAD_STATUSES } from "@/lib/lead-status";
import { displaySource } from "@/lib/lead-source";
import {
  duplicateReasonLabel,
  getLeadDuplicateReview,
  type LeadDuplicateReviewResult,
} from "@/lib/lead-duplicates.functions";
import { duplicateReviewStateLabel } from "@/lib/duplicate-review";
import {
  LEAD_NOTE_MAX_LENGTH,
  LEAD_PRIORITIES,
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

import {
  TASK_TITLE_MAX_LENGTH,
  TASK_DESCRIPTION_MAX_LENGTH,
  createLeadTask,
  deleteLeadTask,
  listLeadTasks,
  setLeadTaskCompletion,
  updateLeadTask,
  type LeadTask,
  type TaskDeleteResult,
  type TaskMutationResult,
} from "@/lib/lead-tasks.functions";
import { LeadActivityTimeline } from "@/components/admin/LeadActivityTimeline";
import { LeadMeetingsSection } from "@/components/admin/LeadMeetingsSection";

import { buildDraftKey, clearDraft, readDraft, useAutosaveDraft } from "@/lib/session-form-draft";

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
  const canDelete = can("leads.delete");
  const navigate = useNavigate();
  const isValidId = UUID_RE.test(leadId);

  // Soft delete: the lead moves to the Recycle Bin, nothing is destroyed.
  const deleteMutation = useMutation({
    mutationFn: () => softDeleteLead({ data: { leadId } }),
    onSuccess: (result) => {
      if (result.status === "ok") {
        toast.success("Lead moved to the Recycle Bin.");
        void queryClient.invalidateQueries({ queryKey: ["leads"] });
        void queryClient.invalidateQueries({ queryKey: ["lead", leadId] });
        void queryClient.invalidateQueries({ queryKey: ["deleted-leads"] });
        void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
        void queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] });
        void queryClient.invalidateQueries({ queryKey: ["dashboard-lead-volume"] });
        void queryClient.invalidateQueries({ queryKey: ["follow-up-tasks"] });
        void queryClient.invalidateQueries({ queryKey: ["meetings"] });
        void queryClient.invalidateQueries({ queryKey: ["duplicate-leads"] });
        void navigate({ to: "/admin/leads" });
        return;
      }
      toast.error(leadLifecycleMessage(result.code));
    },
    onError: () => toast.error("Couldn't delete this lead. Please try again."),
  });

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
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to="/admin/leads"
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface-2 px-3 text-xs font-medium text-foreground hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
                Back to Leads
              </Link>
              {canDelete && detailQuery.data ? (
                <ConfirmDialog
                  title="Move this lead to the Recycle Bin?"
                  description="The lead is removed from Leads, Dashboard metrics, exports, tasks and meetings. Nothing is permanently deleted — you can restore it from the Recycle Bin."
                  confirmLabel="Delete lead"
                  destructive
                  onConfirm={() => deleteMutation.mutate()}
                  trigger={
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={deleteMutation.isPending}
                      className="h-9 rounded-full text-destructive hover:text-destructive"
                    >
                      <Trash2 className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                      Delete
                    </Button>
                  }
                />
              ) : null}
            </div>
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
                queryClient.invalidateQueries({ queryKey: ["lead-activity", leadId] });
                queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] });
              }}
            />
            <div className="mt-6">
              <LeadDuplicateReviewSection leadId={leadId} />
            </div>
            <div className="mt-6">
              <LeadNotesSection leadId={leadId} />
            </div>
            <div className="mt-6">
              <LeadMeetingsSection leadId={leadId} leadStatus={detailQuery.data.status} />
            </div>
            <div className="mt-6">
              <LeadTasksSection leadId={leadId} />
            </div>

            <div className="mt-6">
              <LeadActivityTimeline leadId={leadId} />
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}

/**
 * Owner / Administrator-only duplicate review. The server function enforces
 * the same restriction — this gate is a UI affordance, not the security
 * boundary — and no duplicate data is fetched for other roles.
 */
function LeadDuplicateReviewSection({ leadId }: { leadId: string }) {
  const { role } = usePermissions();
  const allowed = role === "owner" || role === "administrator";

  const query = useQuery<LeadDuplicateReviewResult>({
    queryKey: ["lead-duplicate-review", leadId],
    queryFn: () => getLeadDuplicateReview({ data: { leadId } }),
    enabled: allowed,
    staleTime: 30_000,
    retry: 1,
  });

  if (!allowed) return null;
  if (query.isPending || query.isError) return null;
  if (query.data.status !== "ok" || !query.data.review) return null;

  const review = query.data.review;
  const flagged = review.is_possible_duplicate;

  return (
    <SectionCard
      title="Duplicate review"
      description="Duplicate detection and review outcome. Read-only."
    >
      <div className="grid gap-4">
        <ReadOnlyRow
          label="Possible duplicate"
          value={
            <StatusBadge tone={flagged ? "warning" : "neutral"}>
              {flagged ? "Yes" : "No"}
            </StatusBadge>
          }
        />
        <ReadOnlyRow
          label="Review status"
          value={
            <StatusBadge
              tone={
                review.duplicate_status === "confirmed_duplicate"
                  ? "destructive"
                  : review.duplicate_status === "original"
                    ? "success"
                    : review.duplicate_status === "not_duplicate"
                      ? "neutral"
                      : "warning"
              }
            >
              {duplicateReviewStateLabel(review.duplicate_status)}
            </StatusBadge>
          }
        />
        {review.duplicate_status === "confirmed_duplicate" ? (
          <p className="text-xs text-muted-foreground">
            This lead is a confirmed duplicate and is excluded from Leads-list, Dashboard and export
            totals by default.
          </p>
        ) : null}
        <ReadOnlyRow label="Match reason" value={duplicateReasonLabel(review.duplicate_reason)} />
        <ReadOnlyRow
          label={
            review.duplicate_status === "confirmed_duplicate" ? "Original lead" : "Duplicate lead"
          }
          value={
            review.duplicate_of ? (
              <Link
                to="/admin/leads/$leadId"
                params={{ leadId: review.duplicate_of }}
                className="underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
              >
                {review.duplicate_status === "confirmed_duplicate"
                  ? "View original lead"
                  : "View matched lead"}
              </Link>
            ) : (
              "—"
            )
          }
        />
        <ReadOnlyRow
          label="Reviewed"
          value={
            review.duplicate_reviewed_at
              ? formatDateTime(review.duplicate_reviewed_at)
              : flagged
                ? "Not reviewed"
                : "—"
          }
        />
      </div>
    </SectionCard>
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
            { label: "Source", value: displaySource(lead.source) },
            { label: "Source page", value: lead.source_page ?? "—" },
            { label: "Monthly call volume", value: lead.call_volume ?? "—" },
            { label: "Primary use case", value: lead.use_case ?? "—" },
          ]}
        />
      </SectionCard>

      <SectionCard
        title="Enquiry"
        description="What the lead told us."
        className="min-w-0"
        bodyClassName="min-w-0"
      >
        <p className="min-w-0 max-w-full whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-sm text-foreground">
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

// ---------------------------------------------------------------------------
// Notes
// ---------------------------------------------------------------------------

function formatAuthor(note: LeadNote): string {
  return note.author_full_name ?? note.author_email ?? "Unavailable";
}

function canEditNote(
  role: string | null | undefined,
  currentUserId: string | null | undefined,
  note: LeadNote,
): boolean {
  if (role === "owner" || role === "administrator") return true;
  if (role === "sales" && currentUserId && note.created_by === currentUserId) return true;
  return false;
}

function canDeleteNote(role: string | null | undefined): boolean {
  return role === "owner" || role === "administrator";
}

function LeadNotesSection({ leadId }: { leadId: string }) {
  const queryClient = useQueryClient();
  const { can } = usePermissions();
  const canCreate = can("leads.update");
  const notesQuery = useQuery<LeadNote[]>({
    queryKey: ["lead-notes", leadId],
    queryFn: () => listLeadNotes({ data: { leadId } }),
    staleTime: 15_000,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["lead-notes", leadId] });
    queryClient.invalidateQueries({ queryKey: ["lead-activity", leadId] });
  };

  return (
    <SectionCard
      title="Notes"
      description="Private context shared with teammates who can access this lead."
    >
      <div className="grid gap-4">
        {canCreate ? <NoteComposer leadId={leadId} onCreated={invalidate} /> : null}

        {notesQuery.isPending ? (
          <div className="grid gap-2">
            {[0, 1].map((i) => (
              <div
                key={i}
                className="h-20 animate-pulse rounded-2xl border border-border bg-surface"
              />
            ))}
          </div>
        ) : notesQuery.isError ? (
          <ErrorState
            title="Couldn't load notes"
            description={GENERIC_ERROR_MESSAGE}
            action={
              <Button
                variant="outline"
                size="sm"
                className="rounded-full"
                onClick={() => notesQuery.refetch()}
              >
                <RefreshCw className="mr-2 h-4 w-4" aria-hidden />
                Retry
              </Button>
            }
          />
        ) : (notesQuery.data ?? []).length === 0 ? (
          <EmptyState
            title="No notes yet"
            description={
              canCreate
                ? "Add the first note to capture context for this lead."
                : "There are no notes for this lead."
            }
          />
        ) : (
          <ul className="grid gap-3">
            {(notesQuery.data ?? []).map((note) => (
              <li key={note.id}>
                <NoteItem note={note} onChanged={invalidate} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </SectionCard>
  );
}

function NoteComposer({ leadId, onCreated }: { leadId: string; onCreated: () => void }) {
  const { me } = useAuth();
  const userId = me?.userId ?? null;
  const draftKey = useMemo(
    () => (userId ? buildDraftKey(["lead", leadId, "note", "new", userId]) : null),
    [userId, leadId],
  );
  const initialBody = useMemo<string>(
    () => (draftKey ? (readDraft<{ body: string }>(draftKey)?.body ?? "") : ""),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const [body, setBody] = useState(initialBody);
  const { feedback, setFeedback } = useMutationFeedback();

  useAutosaveDraft(draftKey, { body }, { skip: body.trim().length === 0 });

  const mutation = useMutation<NoteMutationResult, Error, string>({
    mutationFn: (b) => createLeadNote({ data: { leadId, body: b } }),
    onSuccess: (result) => {
      if (result.ok) {
        setBody("");
        clearDraft(draftKey);
        onCreated();
        setFeedback({ tone: "success", message: "Note added." });
      } else {
        setFeedback({ tone: "error", message: UPDATE_UNAVAILABLE_MESSAGE });
      }
    },
    onError: () => setFeedback({ tone: "error", message: GENERIC_ERROR_MESSAGE }),
  });

  const trimmed = body.trim();
  const disabled =
    trimmed.length < 1 || trimmed.length > LEAD_NOTE_MAX_LENGTH || mutation.isPending;

  return (
    <div className="grid gap-2">
      <label className="text-xs uppercase tracking-wide text-muted-foreground" htmlFor="note-body">
        Add a note
      </label>
      <textarea
        id="note-body"
        value={body}
        onChange={(e) => setBody(e.target.value.slice(0, LEAD_NOTE_MAX_LENGTH))}
        rows={3}
        maxLength={LEAD_NOTE_MAX_LENGTH}
        placeholder="Share context, next steps, or reminders…"
        disabled={mutation.isPending}
        className="min-h-[80px] w-full rounded-2xl border border-border bg-surface px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
      />
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs text-muted-foreground">
          {trimmed.length}/{LEAD_NOTE_MAX_LENGTH}
        </span>
        <Button
          size="sm"
          className="rounded-full"
          disabled={disabled}
          aria-busy={mutation.isPending}
          onClick={() => mutation.mutate(trimmed)}
        >
          {mutation.isPending ? "Saving…" : "Add note"}
        </Button>
      </div>
      <FeedbackText feedback={feedback} />
    </div>
  );
}

function NoteItem({ note, onChanged }: { note: LeadNote; onChanged: () => void }) {
  const { me } = useAuth();
  const currentUserId = me?.userId ?? null;
  const role = me?.role ?? null;
  const editable = canEditNote(role, currentUserId, note);
  const deletable = canDeleteNote(role);

  const draftKey = useMemo(
    () => (currentUserId ? buildDraftKey(["lead-note", note.id, "edit", currentUserId]) : null),
    [currentUserId, note.id],
  );
  const savedDraft = useMemo<string | null>(
    () => (draftKey ? (readDraft<{ body: string }>(draftKey)?.body ?? null) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [editing, setEditing] = useState<boolean>(savedDraft !== null && savedDraft !== note.body);
  const [draft, setDraft] = useState(savedDraft ?? note.body);
  useEffect(() => {
    // If the server body changes and we have no local edits, sync.
    if (!editing) setDraft(note.body);
  }, [note.body, editing]);
  const { feedback, setFeedback } = useMutationFeedback();

  useAutosaveDraft(draftKey, { body: draft }, { skip: !editing || draft === note.body });

  const updateMutation = useMutation<NoteMutationResult, Error, string>({
    mutationFn: (body) => updateLeadNote({ data: { noteId: note.id, body } }),
    onSuccess: (result) => {
      if (result.ok) {
        setEditing(false);
        clearDraft(draftKey);
        onChanged();
        setFeedback({ tone: "success", message: "Note updated." });
      } else {
        setFeedback({ tone: "error", message: UPDATE_UNAVAILABLE_MESSAGE });
      }
    },
    onError: () => setFeedback({ tone: "error", message: GENERIC_ERROR_MESSAGE }),
  });

  const deleteMutation = useMutation<NoteDeleteResult, Error, void>({
    mutationFn: () => deleteLeadNote({ data: { noteId: note.id } }),
    onSuccess: (result) => {
      if (result.ok) {
        clearDraft(draftKey);
        onChanged();
      } else {
        setFeedback({ tone: "error", message: UPDATE_UNAVAILABLE_MESSAGE });
      }
    },
    onError: () => setFeedback({ tone: "error", message: GENERIC_ERROR_MESSAGE }),
  });

  const trimmed = draft.trim();
  const dirty = trimmed !== note.body;
  const invalid = trimmed.length < 1 || trimmed.length > LEAD_NOTE_MAX_LENGTH;

  return (
    <article className="rounded-2xl border border-border bg-surface p-4">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-sm text-foreground">{formatAuthor(note)}</div>
        <div className="text-xs text-muted-foreground">
          {formatDateTime(note.created_at)}
          {note.is_edited ? " · edited" : ""}
        </div>
      </header>

      {editing ? (
        <div className="mt-3 grid gap-2">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value.slice(0, LEAD_NOTE_MAX_LENGTH))}
            rows={3}
            maxLength={LEAD_NOTE_MAX_LENGTH}
            disabled={updateMutation.isPending}
            className="min-h-[80px] w-full rounded-2xl border border-border bg-surface-2 px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">
              {trimmed.length}/{LEAD_NOTE_MAX_LENGTH}
            </span>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                className="rounded-full"
                onClick={() => {
                  setDraft(note.body);
                  clearDraft(draftKey);
                  setEditing(false);
                }}
                disabled={updateMutation.isPending}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                className="rounded-full"
                disabled={!dirty || invalid || updateMutation.isPending}
                aria-busy={updateMutation.isPending}
                onClick={() => updateMutation.mutate(trimmed)}
              >
                {updateMutation.isPending ? "Saving…" : "Save note"}
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <p className="mt-3 whitespace-pre-wrap break-words text-sm text-foreground">{note.body}</p>
      )}

      {!editing && (editable || deletable) ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {editable ? (
            <Button
              size="sm"
              variant="outline"
              className="rounded-full"
              onClick={() => setEditing(true)}
            >
              Edit
            </Button>
          ) : null}
          {deletable ? (
            <Button
              size="sm"
              variant="outline"
              className="rounded-full text-destructive-foreground"
              disabled={deleteMutation.isPending}
              aria-busy={deleteMutation.isPending}
              onClick={() => {
                if (window.confirm("Delete this note? This cannot be undone.")) {
                  deleteMutation.mutate();
                }
              }}
            >
              {deleteMutation.isPending ? "Deleting…" : "Delete"}
            </Button>
          ) : null}
        </div>
      ) : null}

      <FeedbackText feedback={feedback} />
    </article>
  );
}

// ---------------------------------------------------------------------------
// Follow-up Tasks
// ---------------------------------------------------------------------------

type TaskGroup = "overdue" | "upcoming" | "done";

function classifyTask(task: LeadTask): TaskGroup {
  if (task.completed_at) return "done";
  if (task.due_at && Date.parse(task.due_at) < Date.now()) return "overdue";
  return "upcoming";
}

function sortTasks(tasks: LeadTask[]): LeadTask[] {
  const rank: Record<TaskGroup, number> = { overdue: 0, upcoming: 1, done: 2 };
  return [...tasks].sort((a, b) => {
    const ga = classifyTask(a);
    const gb = classifyTask(b);
    if (ga !== gb) return rank[ga] - rank[gb];
    const da = a.due_at ? Date.parse(a.due_at) : Number.POSITIVE_INFINITY;
    const db = b.due_at ? Date.parse(b.due_at) : Number.POSITIVE_INFINITY;
    if (da !== db) return ga === "done" ? db - da : da - db;
    return a.id.localeCompare(b.id);
  });
}

function toLocalInputValue(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    d.getFullYear() +
    "-" +
    pad(d.getMonth() + 1) +
    "-" +
    pad(d.getDate()) +
    "T" +
    pad(d.getHours()) +
    ":" +
    pad(d.getMinutes())
  );
}

function fromLocalInputValue(value: string): string | null {
  if (!value) return null;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

function canDeleteTask(role: string | null | undefined): boolean {
  return role === "owner" || role === "administrator";
}

function LeadTasksSection({ leadId }: { leadId: string }) {
  const queryClient = useQueryClient();
  const { can } = usePermissions();
  const canCreate = can("leads.update");
  const canAssign = can("leads.assign");

  const tasksQuery = useQuery<LeadTask[]>({
    queryKey: ["lead-tasks", leadId],
    queryFn: () => listLeadTasks({ data: { leadId } }),
    staleTime: 15_000,
  });

  const assigneesQuery = useQuery<AssignableUser[]>({
    queryKey: ["assignable-users"],
    queryFn: () => listAssignableUsers(),
    staleTime: 60_000,
    enabled: canAssign,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["lead-tasks", leadId] });
    queryClient.invalidateQueries({ queryKey: ["lead-activity", leadId] });
    queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] });
  };

  const tasks = sortTasks(tasksQuery.data ?? []);

  return (
    <SectionCard title="Follow-up tasks" description="Actions and reminders scoped to this lead.">
      <div className="grid gap-4">
        {canCreate ? (
          <TaskComposer
            leadId={leadId}
            canAssign={canAssign}
            assignees={assigneesQuery.data ?? []}
            onCreated={invalidate}
          />
        ) : null}

        {tasksQuery.isPending ? (
          <div className="grid gap-2">
            {[0, 1].map((i) => (
              <div
                key={i}
                className="h-20 animate-pulse rounded-2xl border border-border bg-surface"
              />
            ))}
          </div>
        ) : tasksQuery.isError ? (
          <ErrorState
            title="Couldn't load tasks"
            description={GENERIC_ERROR_MESSAGE}
            action={
              <Button
                variant="outline"
                size="sm"
                className="rounded-full"
                onClick={() => tasksQuery.refetch()}
              >
                <RefreshCw className="mr-2 h-4 w-4" aria-hidden />
                Retry
              </Button>
            }
          />
        ) : tasks.length === 0 ? (
          <EmptyState title="No follow-up tasks yet." />
        ) : (
          <ul className="grid gap-3">
            {tasks.map((task) => (
              <li key={task.id}>
                <TaskItem
                  task={task}
                  canAssign={canAssign}
                  assignees={assigneesQuery.data ?? []}
                  onChanged={invalidate}
                />
              </li>
            ))}
          </ul>
        )}
      </div>
    </SectionCard>
  );
}

function TaskComposer({
  leadId,
  canAssign,
  assignees,
  onCreated,
}: {
  leadId: string;
  canAssign: boolean;
  assignees: AssignableUser[];
  onCreated: () => void;
}) {
  const { me } = useAuth();
  const userId = me?.userId ?? null;
  const draftKey = useMemo(
    () => (userId ? buildDraftKey(["lead", leadId, "task", "new", userId]) : null),
    [userId, leadId],
  );
  type TaskDraft = { title: string; description: string; dueAt: string; assignedTo: string };
  const initialDraft = useMemo<TaskDraft | null>(
    () => (draftKey ? readDraft<TaskDraft>(draftKey) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const [title, setTitle] = useState(initialDraft?.title ?? "");
  const [description, setDescription] = useState(initialDraft?.description ?? "");
  const [dueAt, setDueAt] = useState(initialDraft?.dueAt ?? "");
  const [assignedTo, setAssignedTo] = useState(initialDraft?.assignedTo ?? "");
  const { feedback, setFeedback } = useMutationFeedback();

  const reset = () => {
    setTitle("");
    setDescription("");
    setDueAt("");
    setAssignedTo("");
  };

  useAutosaveDraft<TaskDraft>(
    draftKey,
    { title, description, dueAt, assignedTo },
    { skip: title.trim().length === 0 && description.trim().length === 0 && !dueAt && !assignedTo },
  );

  const mutation = useMutation<TaskMutationResult, Error, void>({
    mutationFn: () =>
      createLeadTask({
        data: {
          leadId,
          title: title.trim(),
          description: description.trim() ? description.trim() : null,
          dueAt: fromLocalInputValue(dueAt),
          assignedTo: assignedTo || null,
        },
      }),
    onSuccess: (result) => {
      if (result.ok) {
        reset();
        clearDraft(draftKey);
        onCreated();
        setFeedback({ tone: "success", message: "Task added." });
      } else {
        setFeedback({ tone: "error", message: UPDATE_UNAVAILABLE_MESSAGE });
      }
    },
    onError: () => setFeedback({ tone: "error", message: GENERIC_ERROR_MESSAGE }),
  });

  const trimmed = title.trim();
  const invalid =
    trimmed.length < 1 ||
    trimmed.length > TASK_TITLE_MAX_LENGTH ||
    description.trim().length > TASK_DESCRIPTION_MAX_LENGTH ||
    (dueAt !== "" && !Number.isFinite(Date.parse(dueAt)));
  const disabled = invalid || mutation.isPending;

  return (
    <div className="grid gap-3 rounded-2xl border border-border bg-surface-2/40 p-4">
      <div className="grid gap-2">
        <label
          className="text-xs uppercase tracking-wide text-muted-foreground"
          htmlFor="task-title"
        >
          Task title
        </label>
        <input
          id="task-title"
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value.slice(0, TASK_TITLE_MAX_LENGTH))}
          maxLength={TASK_TITLE_MAX_LENGTH}
          placeholder="e.g. Follow up on proposal"
          disabled={mutation.isPending}
          className="h-10 rounded-full border border-border bg-surface px-4 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
        />
      </div>
      <div className="grid gap-2">
        <label
          className="text-xs uppercase tracking-wide text-muted-foreground"
          htmlFor="task-description"
        >
          Description (optional)
        </label>
        <textarea
          id="task-description"
          value={description}
          onChange={(e) => setDescription(e.target.value.slice(0, TASK_DESCRIPTION_MAX_LENGTH))}
          rows={2}
          maxLength={TASK_DESCRIPTION_MAX_LENGTH}
          disabled={mutation.isPending}
          className="min-h-[60px] w-full rounded-2xl border border-border bg-surface px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-2">
          <label
            className="text-xs uppercase tracking-wide text-muted-foreground"
            htmlFor="task-due"
          >
            Due date
          </label>
          <input
            id="task-due"
            type="datetime-local"
            value={dueAt}
            onChange={(e) => setDueAt(e.target.value)}
            disabled={mutation.isPending}
            className="h-10 rounded-full border border-border bg-surface px-4 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
          />
        </div>
        {canAssign ? (
          <div className="grid gap-2">
            <label
              className="text-xs uppercase tracking-wide text-muted-foreground"
              htmlFor="task-assignee"
            >
              Assign to
            </label>
            <select
              id="task-assignee"
              value={assignedTo}
              onChange={(e) => setAssignedTo(e.target.value)}
              disabled={mutation.isPending}
              className="h-10 rounded-full border border-border bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
            >
              <option value="">Unassigned</option>
              {assignees.map((u) => (
                <option key={u.user_id} value={u.user_id}>
                  {u.full_name ?? u.email}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs text-muted-foreground">
          {trimmed.length}/{TASK_TITLE_MAX_LENGTH}
        </span>
        <Button
          size="sm"
          className="rounded-full"
          disabled={disabled}
          aria-busy={mutation.isPending}
          onClick={() => mutation.mutate()}
        >
          {mutation.isPending ? "Saving…" : "Add task"}
        </Button>
      </div>
      <FeedbackText feedback={feedback} />
    </div>
  );
}

function TaskItem({
  task,
  canAssign,
  assignees,
  onChanged,
}: {
  task: LeadTask;
  canAssign: boolean;
  assignees: AssignableUser[];
  onChanged: () => void;
}) {
  const { me } = useAuth();
  const role = me?.role ?? null;
  const currentUserId = me?.userId ?? null;
  const { can } = usePermissions();
  const canEdit = can("leads.update");
  const deletable = canDeleteTask(role);

  const draftKey = useMemo(
    () => (currentUserId ? buildDraftKey(["lead-task", task.id, "edit", currentUserId]) : null),
    [currentUserId, task.id],
  );
  type TaskDraft = { title: string; description: string; dueAt: string; assignedTo: string };
  const savedDraft = useMemo<TaskDraft | null>(
    () => (draftKey ? readDraft<TaskDraft>(draftKey) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const serverSnapshot: TaskDraft = {
    title: task.title,
    description: task.description ?? "",
    dueAt: toLocalInputValue(task.due_at),
    assignedTo: task.assigned_to ?? "",
  };
  const draftDiffers =
    savedDraft !== null &&
    (savedDraft.title !== serverSnapshot.title ||
      savedDraft.description !== serverSnapshot.description ||
      savedDraft.dueAt !== serverSnapshot.dueAt ||
      savedDraft.assignedTo !== serverSnapshot.assignedTo);

  const [editing, setEditing] = useState<boolean>(draftDiffers);
  const [title, setTitle] = useState(savedDraft?.title ?? task.title);
  const [description, setDescription] = useState(savedDraft?.description ?? task.description ?? "");
  const [dueAt, setDueAt] = useState(savedDraft?.dueAt ?? toLocalInputValue(task.due_at));
  const [assignedTo, setAssignedTo] = useState(savedDraft?.assignedTo ?? task.assigned_to ?? "");
  useEffect(() => {
    if (editing) return;
    setTitle(task.title);
    setDescription(task.description ?? "");
    setDueAt(toLocalInputValue(task.due_at));
    setAssignedTo(task.assigned_to ?? "");
  }, [task.title, task.description, task.due_at, task.assigned_to, editing]);
  const { feedback, setFeedback } = useMutationFeedback();

  useAutosaveDraft<TaskDraft>(
    draftKey,
    { title, description, dueAt, assignedTo },
    {
      skip:
        !editing ||
        (title === serverSnapshot.title &&
          description === serverSnapshot.description &&
          dueAt === serverSnapshot.dueAt &&
          assignedTo === serverSnapshot.assignedTo),
    },
  );

  const updateMutation = useMutation<TaskMutationResult, Error, void>({
    mutationFn: () =>
      updateLeadTask({
        data: {
          taskId: task.id,
          title: title.trim(),
          description: description.trim() ? description.trim() : null,
          dueAt: fromLocalInputValue(dueAt),
          assignedTo: assignedTo || null,
        },
      }),
    onSuccess: (result) => {
      if (result.ok) {
        setEditing(false);
        clearDraft(draftKey);
        onChanged();
        setFeedback({ tone: "success", message: "Task updated." });
      } else {
        setFeedback({ tone: "error", message: UPDATE_UNAVAILABLE_MESSAGE });
      }
    },
    onError: () => setFeedback({ tone: "error", message: GENERIC_ERROR_MESSAGE }),
  });

  const completionMutation = useMutation<TaskMutationResult, Error, boolean>({
    mutationFn: (completed) => setLeadTaskCompletion({ data: { taskId: task.id, completed } }),
    onSuccess: (result) => {
      if (result.ok) {
        onChanged();
      } else {
        setFeedback({ tone: "error", message: UPDATE_UNAVAILABLE_MESSAGE });
      }
    },
    onError: () => setFeedback({ tone: "error", message: GENERIC_ERROR_MESSAGE }),
  });

  const deleteMutation = useMutation<TaskDeleteResult, Error, void>({
    mutationFn: () => deleteLeadTask({ data: { taskId: task.id } }),
    onSuccess: (result) => {
      if (result.ok) {
        clearDraft(draftKey);
        onChanged();
      } else {
        setFeedback({ tone: "error", message: UPDATE_UNAVAILABLE_MESSAGE });
      }
    },
    onError: () => setFeedback({ tone: "error", message: GENERIC_ERROR_MESSAGE }),
  });

  const group = classifyTask(task);
  const tone: StatusTone =
    group === "done" ? "success" : group === "overdue" ? "destructive" : "info";
  const label = group === "done" ? "Completed" : group === "overdue" ? "Overdue" : "Upcoming";
  const trimmedTitle = title.trim();
  const invalid =
    trimmedTitle.length < 1 ||
    trimmedTitle.length > TASK_TITLE_MAX_LENGTH ||
    description.trim().length > TASK_DESCRIPTION_MAX_LENGTH ||
    (dueAt !== "" && !Number.isFinite(Date.parse(dueAt)));

  const assigneeLabel = task.assigned_full_name
    ? task.assigned_full_name
    : task.assigned_to
      ? "Unavailable"
      : "Unassigned";
  const creatorLabel = task.created_by_full_name ?? "Unavailable";

  return (
    <article className="rounded-2xl border border-border bg-surface p-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3
              className={
                "text-sm font-semibold text-foreground " +
                (group === "done" ? "line-through opacity-70" : "")
              }
            >
              {task.title}
            </h3>
            <StatusBadge tone={tone}>{label}</StatusBadge>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {task.due_at ? `Due ${formatDateTime(task.due_at)} · ` : "No due date · "}
            {assigneeLabel === "Unassigned" ? "Unassigned" : `Assigned to ${assigneeLabel}`}
          </p>
        </div>
      </header>

      {editing ? (
        <div className="mt-3 grid gap-3">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value.slice(0, TASK_TITLE_MAX_LENGTH))}
            maxLength={TASK_TITLE_MAX_LENGTH}
            disabled={updateMutation.isPending}
            className="h-10 rounded-full border border-border bg-surface-2 px-4 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
          />
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value.slice(0, TASK_DESCRIPTION_MAX_LENGTH))}
            rows={2}
            maxLength={TASK_DESCRIPTION_MAX_LENGTH}
            disabled={updateMutation.isPending}
            className="min-h-[60px] w-full rounded-2xl border border-border bg-surface-2 px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              type="datetime-local"
              value={dueAt}
              onChange={(e) => setDueAt(e.target.value)}
              disabled={updateMutation.isPending}
              className="h-10 rounded-full border border-border bg-surface-2 px-4 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
            />
            {canAssign ? (
              <select
                value={assignedTo}
                onChange={(e) => setAssignedTo(e.target.value)}
                disabled={updateMutation.isPending}
                className="h-10 rounded-full border border-border bg-surface-2 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
              >
                <option value="">Unassigned</option>
                {assignees.map((u) => (
                  <option key={u.user_id} value={u.user_id}>
                    {u.full_name ?? u.email}
                  </option>
                ))}
              </select>
            ) : null}
          </div>
          <div className="flex items-center justify-end gap-2">
            <Button
              size="sm"
              variant="outline"
              className="rounded-full"
              disabled={updateMutation.isPending}
              onClick={() => {
                setTitle(task.title);
                setDescription(task.description ?? "");
                setDueAt(toLocalInputValue(task.due_at));
                setAssignedTo(task.assigned_to ?? "");
                clearDraft(draftKey);
                setEditing(false);
              }}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              className="rounded-full"
              disabled={invalid || updateMutation.isPending}
              aria-busy={updateMutation.isPending}
              onClick={() => updateMutation.mutate()}
            >
              {updateMutation.isPending ? "Saving…" : "Save task"}
            </Button>
          </div>
        </div>
      ) : (
        <>
          {task.description ? (
            <p className="mt-3 whitespace-pre-wrap break-words text-sm text-foreground">
              {task.description}
            </p>
          ) : null}
          <p className="mt-2 text-xs text-muted-foreground">
            Created {formatDateTime(task.created_at)} by {creatorLabel}
            {task.completed_at ? ` · Completed ${formatDateTime(task.completed_at)}` : ""}
          </p>
        </>
      )}

      {!editing ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {canEdit ? (
            <Button
              size="sm"
              variant="outline"
              className="rounded-full"
              disabled={completionMutation.isPending}
              aria-busy={completionMutation.isPending}
              onClick={() => completionMutation.mutate(!task.completed_at)}
            >
              {completionMutation.isPending
                ? "Saving…"
                : task.completed_at
                  ? "Reopen"
                  : "Mark complete"}
            </Button>
          ) : null}
          {canEdit ? (
            <Button
              size="sm"
              variant="outline"
              className="rounded-full"
              onClick={() => setEditing(true)}
            >
              Edit
            </Button>
          ) : null}
          {deletable ? (
            <Button
              size="sm"
              variant="outline"
              className="rounded-full text-destructive-foreground"
              disabled={deleteMutation.isPending}
              aria-busy={deleteMutation.isPending}
              onClick={() => {
                if (window.confirm("Delete this task? This cannot be undone.")) {
                  deleteMutation.mutate();
                }
              }}
            >
              {deleteMutation.isPending ? "Deleting…" : "Delete"}
            </Button>
          ) : null}
        </div>
      ) : null}

      <FeedbackText feedback={feedback} />
    </article>
  );
}
