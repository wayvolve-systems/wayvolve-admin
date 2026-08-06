import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarPlus, ChevronDown, ChevronRight, ExternalLink, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  EmptyState,
  ErrorState,
  SectionCard,
  StatusBadge,
  type StatusTone,
} from "@/components/admin/primitives";
import {
  MeetingForm,
  DURATION_OPTIONS,
  type MeetingFormSubmit,
} from "@/components/admin/MeetingForm";
import { usePermissions } from "@/lib/permission-gate";
import { useAuth } from "@/lib/auth";
import {
  cancelMeeting,
  completeMeeting,
  createMeeting,
  getMeetingById,
  listLeadMeetings,
  rescheduleMeeting,
  updateMeeting,
  type MeetingDetail,
  type MeetingSummary,
} from "@/lib/lead-meetings.functions";
import {
  MEETING_CANCEL_REASON_MAX,
  MEETING_OUTCOME_MAX,
  normalizeSchedule,
} from "@/lib/meeting-status";
import { listAssignableUsers, updateLeadStatus, type AssignableUser } from "@/lib/leads.functions";

const GENERIC_ERROR_MESSAGE = "Something went wrong. Please try again.";
const NOT_UPDATABLE_MESSAGE =
  "This meeting could not be updated. It may already be completed or cancelled.";

/** Lead statuses where offering "Meeting Booked" makes sense. */
const STATUS_CHECKBOX_ELIGIBLE = ["New", "Contacted", "Qualified"] as const;

const FIELD =
  "h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const AREA =
  "w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const LABEL = "text-xs font-medium text-muted-foreground";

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

function durationLabel(start: string, end: string): string {
  const ms = Date.parse(end) - Date.parse(start);
  if (!Number.isFinite(ms) || ms <= 0) return "";
  return `${Math.round(ms / 60_000)} min`;
}

function statusTone(status: string): StatusTone {
  if (status === "Completed") return "success";
  if (status === "Cancelled") return "destructive";
  return "info";
}

function isHttpsLink(link: string | null): link is string {
  return typeof link === "string" && /^https:\/\//i.test(link);
}

function toLocalDate(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function toLocalTime(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/* ------------------------------- Main section ------------------------------ */

export function LeadMeetingsSection({
  leadId,
  leadStatus,
}: {
  leadId: string;
  leadStatus: string;
}) {
  const queryClient = useQueryClient();
  const { can, role } = usePermissions();
  const { me } = useAuth();
  const canManage = can("meetings.manage");
  const canUpdateLead = can("leads.update");
  const canAssignOthers = role === "owner" || role === "administrator";

  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [openMeetingId, setOpenMeetingId] = useState<string | null>(null);

  const meetingsQuery = useQuery<MeetingSummary[]>({
    queryKey: ["lead-meetings", leadId],
    queryFn: () => listLeadMeetings({ data: { leadId } }),
    staleTime: 15_000,
  });

  const assigneesQuery = useQuery<AssignableUser[]>({
    queryKey: ["assignable-users"],
    queryFn: () => listAssignableUsers(),
    staleTime: 60_000,
    enabled: canAssignOthers,
  });

  const invalidateAll = (meetingId?: string) => {
    queryClient.invalidateQueries({ queryKey: ["lead-meetings", leadId] });
    queryClient.invalidateQueries({ queryKey: ["lead-activity", leadId] });
    if (meetingId) queryClient.invalidateQueries({ queryKey: ["meeting", meetingId] });
  };

  const groups = useMemo(() => {
    const rows = meetingsQuery.data ?? [];
    const now = Date.now();
    const scheduled = rows.filter((r) => r.status === "Scheduled");
    const upcoming = scheduled
      .filter((r) => Date.parse(r.scheduled_start) >= now)
      .sort((a, b) => Date.parse(a.scheduled_start) - Date.parse(b.scheduled_start));
    const pastScheduled = scheduled
      .filter((r) => Date.parse(r.scheduled_start) < now)
      .sort((a, b) => Date.parse(b.scheduled_start) - Date.parse(a.scheduled_start));
    const byRecent = (a: MeetingSummary, b: MeetingSummary) =>
      Date.parse(b.scheduled_start) - Date.parse(a.scheduled_start);
    return {
      next: upcoming[0] ?? null,
      upcoming: upcoming.slice(1),
      pastScheduled,
      completed: rows.filter((r) => r.status === "Completed").sort(byRecent),
      cancelled: rows.filter((r) => r.status === "Cancelled").sort(byRecent),
    };
  }, [meetingsQuery.data]);

  const total = meetingsQuery.data?.length ?? 0;

  return (
    <SectionCard
      title="Meetings"
      description="Calls and meetings scheduled with this lead."
      actions={
        canManage ? (
          <Button
            size="sm"
            className="rounded-full"
            onClick={() => setScheduleOpen(true)}
            disabled={meetingsQuery.isPending}
          >
            <CalendarPlus className="mr-2 h-4 w-4" aria-hidden />
            Schedule meeting
          </Button>
        ) : null
      }
    >
      <div className="grid gap-4">
        {meetingsQuery.isPending ? (
          <div className="grid gap-2">
            {[0, 1].map((i) => (
              <div
                key={i}
                className="h-20 animate-pulse rounded-2xl border border-border bg-surface"
              />
            ))}
          </div>
        ) : meetingsQuery.isError ? (
          <ErrorState
            title="Couldn't load meetings"
            description={GENERIC_ERROR_MESSAGE}
            action={
              <Button
                variant="outline"
                size="sm"
                className="rounded-full"
                onClick={() => meetingsQuery.refetch()}
              >
                <RefreshCw className="mr-2 h-4 w-4" aria-hidden />
                Retry
              </Button>
            }
          />
        ) : total === 0 ? (
          <EmptyState
            title="No meetings scheduled yet."
            description={
              canManage ? "Use Schedule meeting to book a first or follow-up call." : undefined
            }
          />
        ) : (
          <div className="grid gap-5">
            {groups.next ? (
              <MeetingGroup
                title="Next meeting"
                items={[groups.next]}
                onOpen={setOpenMeetingId}
                highlight
              />
            ) : null}
            {groups.upcoming.length > 0 ? (
              <MeetingGroup title="Upcoming" items={groups.upcoming} onOpen={setOpenMeetingId} />
            ) : null}
            {groups.pastScheduled.length > 0 ? (
              <MeetingGroup
                title="Past scheduled"
                items={groups.pastScheduled}
                onOpen={setOpenMeetingId}
                collapsible
              />
            ) : null}
            {groups.completed.length > 0 ? (
              <MeetingGroup title="Completed" items={groups.completed} onOpen={setOpenMeetingId} />
            ) : null}
            {groups.cancelled.length > 0 ? (
              <MeetingGroup
                title="Cancelled"
                items={groups.cancelled}
                onOpen={setOpenMeetingId}
                collapsible
              />
            ) : null}
          </div>
        )}
      </div>

      {canManage && me ? (
        <ScheduleMeetingDialog
          open={scheduleOpen}
          onOpenChange={setScheduleOpen}
          leadId={leadId}
          leadStatus={leadStatus}
          canUpdateLead={canUpdateLead}
          canAssignOthers={canAssignOthers}
          assignees={assigneesQuery.data ?? []}
          currentUserId={me.userId}
          currentUserLabel={me.fullName ?? me.email}
          onDone={() => invalidateAll()}
          onLeadStatusChanged={() => {
            queryClient.invalidateQueries({ queryKey: ["lead", leadId] });
            queryClient.invalidateQueries({ queryKey: ["leads"] });
            queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] });
          }}
        />
      ) : null}

      {openMeetingId ? (
        <MeetingDetailsDialog
          meetingId={openMeetingId}
          onClose={() => setOpenMeetingId(null)}
          canManage={canManage}
          canAssignOthers={canAssignOthers}
          assignees={assigneesQuery.data ?? []}
          currentUserId={me?.userId ?? ""}
          currentUserLabel={me?.fullName ?? me?.email ?? "You"}
          onChanged={() => invalidateAll(openMeetingId)}
        />
      ) : null}
    </SectionCard>
  );
}

/* --------------------------------- Groups --------------------------------- */

function MeetingGroup({
  title,
  items,
  onOpen,
  collapsible = false,
  highlight = false,
}: {
  title: string;
  items: MeetingSummary[];
  onOpen: (id: string) => void;
  collapsible?: boolean;
  highlight?: boolean;
}) {
  const [open, setOpen] = useState(!collapsible);
  return (
    <div className="grid gap-2">
      {collapsible ? (
        <button
          type="button"
          className="flex w-fit items-center gap-1.5 rounded-full text-xs font-semibold uppercase tracking-wider text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? (
            <ChevronDown className="h-3.5 w-3.5" aria-hidden />
          ) : (
            <ChevronRight className="h-3.5 w-3.5" aria-hidden />
          )}
          {title} ({items.length})
        </button>
      ) : (
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {title}
        </h3>
      )}
      {open ? (
        <ul className="grid gap-2">
          {items.map((m) => (
            <li key={m.id}>
              <MeetingRow meeting={m} onOpen={onOpen} highlight={highlight} />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function MeetingRow({
  meeting,
  onOpen,
  highlight,
}: {
  meeting: MeetingSummary;
  onOpen: (id: string) => void;
  highlight?: boolean;
}) {
  return (
    <div
      className={
        "grid gap-3 rounded-2xl border p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center " +
        (highlight ? "border-primary/40 bg-surface-2" : "border-border bg-surface-2/40")
      }
    >
      <div className="min-w-0 grid gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-foreground">
            {formatDateTime(meeting.scheduled_start)}
          </span>
          <StatusBadge tone={statusTone(meeting.status)}>{meeting.status}</StatusBadge>
          {meeting.has_client_issue ? (
            <StatusBadge tone="warning">Client issue noted</StatusBadge>
          ) : null}
        </div>
        <p className="truncate text-sm text-foreground">{meeting.title}</p>
        <p className="text-xs text-muted-foreground">
          {meeting.meeting_type} · {meeting.mode} ·{" "}
          {durationLabel(meeting.scheduled_start, meeting.scheduled_end)} ·{" "}
          {meeting.assigned_full_name ?? "Unassigned"}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          className="rounded-full"
          onClick={() => onOpen(meeting.id)}
        >
          View details
        </Button>
      </div>
    </div>
  );
}

/* ---------------------------- Schedule (create) ---------------------------- */

function ScheduleMeetingDialog({
  open,
  onOpenChange,
  leadId,
  leadStatus,
  canUpdateLead,
  canAssignOthers,
  assignees,
  currentUserId,
  currentUserLabel,
  onDone,
  onLeadStatusChanged,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  leadId: string;
  leadStatus: string;
  canUpdateLead: boolean;
  canAssignOthers: boolean;
  assignees: AssignableUser[];
  currentUserId: string;
  currentUserLabel: string;
  onDone: () => void;
  onLeadStatusChanged: () => void;
}) {
  const eligible = (STATUS_CHECKBOX_ELIGIBLE as readonly string[]).includes(leadStatus);
  const [setBooked, setSetBooked] = useState(eligible);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async (values: MeetingFormSubmit) => {
      const result = await createMeeting({
        data: {
          leadId,
          meetingType: values.meetingType,
          title: values.title,
          scheduledStart: values.scheduledStart!,
          scheduledEnd: values.scheduledEnd!,
          mode: values.mode,
          meetingLink: values.meetingLink,
          purposeDetail: values.purposeDetail,
          hasClientIssue: values.hasClientIssue,
          clientIssueDetail: values.clientIssueDetail,
          internalNotes: values.internalNotes,
          assignedTo: values.assignedTo,
        },
      });
      if (!result.ok) throw new Error("NOT_CREATED");

      // The meeting is already persisted. A failing status update must never
      // roll it back or trigger another create.
      let statusFailed = false;
      if (setBooked && canUpdateLead && eligible) {
        try {
          const statusResult = await updateLeadStatus({
            data: { leadId, status: "Meeting Booked" },
          });
          if (!statusResult.ok) statusFailed = true;
        } catch {
          statusFailed = true;
        }
      }
      return { statusFailed, statusAttempted: setBooked && canUpdateLead && eligible };
    },
    onSuccess: ({ statusFailed, statusAttempted }) => {
      onDone();
      if (statusAttempted && !statusFailed) onLeadStatusChanged();
      if (statusFailed) {
        setWarning(
          "The meeting was scheduled, but the Lead status was not updated to Meeting Booked. Update it manually.",
        );
        return;
      }
      setError(null);
      onOpenChange(false);
    },
    onError: () => setError(GENERIC_ERROR_MESSAGE),
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (mutation.isPending) return;
        if (!next) {
          setError(null);
          setWarning(null);
        }
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-h-[85vh] overflow-y-auto rounded-2xl border-border bg-surface sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Schedule meeting</DialogTitle>
          <DialogDescription>
            Book a first or follow-up call with this lead. Private details stay internal.
          </DialogDescription>
        </DialogHeader>

        {warning ? (
          <p
            className="rounded-xl border border-warning/30 bg-warning/10 p-3 text-xs text-warning"
            role="alert"
          >
            {warning}
          </p>
        ) : null}

        <MeetingForm
          mode="create"
          currentUserId={currentUserId}
          currentUserLabel={currentUserLabel}
          assignees={assignees}
          canAssignOthers={canAssignOthers}
          submitting={mutation.isPending}
          submitLabel="Schedule meeting"
          errorMessage={error}
          onCancel={() => onOpenChange(false)}
          onSubmit={(values) => mutation.mutate(values)}
          extra={
            canUpdateLead ? (
              <label className="flex items-start gap-2 rounded-xl border border-border bg-surface-2/40 p-3 text-sm text-foreground">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 rounded border-border bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  checked={eligible ? setBooked : false}
                  disabled={!eligible || mutation.isPending}
                  onChange={(e) => setSetBooked(e.target.checked)}
                />
                <span>
                  Also set Lead status to Meeting Booked
                  {!eligible ? (
                    <span className="block text-xs text-muted-foreground">
                      Not available while the lead status is {leadStatus}.
                    </span>
                  ) : null}
                </span>
              </label>
            ) : null
          }
        />
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------ Details dialog ----------------------------- */

type DetailMode = "view" | "edit" | "reschedule" | "complete" | "cancel";

function MeetingDetailsDialog({
  meetingId,
  onClose,
  canManage,
  canAssignOthers,
  assignees,
  currentUserId,
  currentUserLabel,
  onChanged,
}: {
  meetingId: string;
  onClose: () => void;
  canManage: boolean;
  canAssignOthers: boolean;
  assignees: AssignableUser[];
  currentUserId: string;
  currentUserLabel: string;
  onChanged: () => void;
}) {
  const [mode, setMode] = useState<DetailMode>("view");

  // Protected fields are only ever read through getMeetingById.
  const detailQuery = useQuery<MeetingDetail>({
    queryKey: ["meeting", meetingId],
    queryFn: () => getMeetingById({ data: { meetingId } }),
    staleTime: 10_000,
  });

  const meeting = detailQuery.data ?? null;
  const readOnly = !!meeting && meeting.status !== "Scheduled";

  return (
    <Dialog open onOpenChange={(next) => (!next ? onClose() : undefined)}>
      <DialogContent className="max-h-[85vh] overflow-y-auto rounded-2xl border-border bg-surface sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Meeting details</DialogTitle>
          <DialogDescription>
            {meeting
              ? `${meeting.lead_name ?? "Lead"}${meeting.lead_business_name ? ` · ${meeting.lead_business_name}` : ""}`
              : "Loading meeting details."}
          </DialogDescription>
        </DialogHeader>

        {detailQuery.isPending ? (
          <div className="grid gap-2">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-10 animate-pulse rounded-xl border border-border bg-surface-2"
              />
            ))}
          </div>
        ) : detailQuery.isError || !meeting ? (
          <ErrorState
            title="Couldn't load this meeting"
            description={GENERIC_ERROR_MESSAGE}
            action={
              <Button
                variant="outline"
                size="sm"
                className="rounded-full"
                onClick={() => detailQuery.refetch()}
              >
                <RefreshCw className="mr-2 h-4 w-4" aria-hidden />
                Retry
              </Button>
            }
          />
        ) : mode === "edit" ? (
          <EditMeetingPanel
            meeting={meeting}
            assignees={assignees}
            canAssignOthers={canAssignOthers}
            currentUserId={currentUserId}
            currentUserLabel={currentUserLabel}
            onCancel={() => setMode("view")}
            onSaved={() => {
              onChanged();
              setMode("view");
            }}
          />
        ) : mode === "reschedule" ? (
          <ReschedulePanel
            meeting={meeting}
            onCancel={() => setMode("view")}
            onSaved={() => {
              onChanged();
              setMode("view");
            }}
          />
        ) : mode === "complete" ? (
          <CompletePanel
            meeting={meeting}
            onCancel={() => setMode("view")}
            onSaved={() => {
              onChanged();
              setMode("view");
            }}
          />
        ) : mode === "cancel" ? (
          <CancelPanel
            meeting={meeting}
            onCancel={() => setMode("view")}
            onSaved={() => {
              onChanged();
              setMode("view");
            }}
          />
        ) : (
          <>
            <MeetingDetailBody meeting={meeting} />
            <DialogFooter className="flex-wrap gap-2">
              {canManage && !readOnly ? (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    className="rounded-full"
                    onClick={() => setMode("edit")}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="rounded-full"
                    onClick={() => setMode("reschedule")}
                  >
                    Reschedule
                  </Button>
                  <Button size="sm" className="rounded-full" onClick={() => setMode("complete")}>
                    Complete
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="rounded-full text-destructive"
                    onClick={() => setMode("cancel")}
                  >
                    Cancel meeting
                  </Button>
                </>
              ) : null}
              <Button variant="ghost" size="sm" className="rounded-full" onClick={onClose}>
                Close
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="grid gap-0.5 border-b border-border/60 py-2 last:border-b-0 sm:grid-cols-[160px_minmax(0,1fr)] sm:gap-3">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-sm text-foreground [overflow-wrap:anywhere] whitespace-pre-wrap">
        {value}
      </dd>
    </div>
  );
}

function MeetingDetailBody({ meeting }: { meeting: MeetingDetail }) {
  return (
    <dl className="grid">
      <DetailRow
        label="Lead"
        value={`${meeting.lead_name ?? "—"}${meeting.lead_business_name ? ` · ${meeting.lead_business_name}` : ""}`}
      />
      <DetailRow
        label="When"
        value={`${formatDateTime(meeting.scheduled_start)} – ${formatDateTime(meeting.scheduled_end)} (${durationLabel(meeting.scheduled_start, meeting.scheduled_end)})`}
      />
      <DetailRow
        label="Status"
        value={<StatusBadge tone={statusTone(meeting.status)}>{meeting.status}</StatusBadge>}
      />
      <DetailRow label="Meeting type" value={meeting.meeting_type} />
      <DetailRow label="Short purpose" value={meeting.title} />
      {meeting.purpose_detail ? (
        <DetailRow label="Full purpose" value={meeting.purpose_detail} />
      ) : null}
      <DetailRow label="Mode" value={meeting.mode} />
      {isHttpsLink(meeting.meeting_link) ? (
        <DetailRow
          label="Meeting link"
          value={
            <a
              href={meeting.meeting_link}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-primary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Open link
              <ExternalLink className="h-3.5 w-3.5" aria-hidden />
            </a>
          }
        />
      ) : null}
      <DetailRow
        label="Assigned to"
        value={meeting.assigned_profile?.full_name ?? meeting.assigned_profile?.email ?? "—"}
      />
      <DetailRow label="Client issue" value={meeting.has_client_issue ? "Noted" : "None noted"} />
      {meeting.has_client_issue && meeting.client_issue_detail ? (
        <DetailRow label="Issue description" value={meeting.client_issue_detail} />
      ) : null}
      {meeting.internal_notes ? (
        <DetailRow label="Internal notes" value={meeting.internal_notes} />
      ) : null}
      {meeting.outcome_summary ? (
        <DetailRow label="Outcome" value={meeting.outcome_summary} />
      ) : null}
      {meeting.completed_at ? (
        <DetailRow label="Completed" value={formatDateTime(meeting.completed_at)} />
      ) : null}
      {meeting.cancel_reason ? (
        <DetailRow label="Cancellation reason" value={meeting.cancel_reason} />
      ) : null}
      {meeting.cancelled_at ? (
        <DetailRow label="Cancelled" value={formatDateTime(meeting.cancelled_at)} />
      ) : null}
      <DetailRow
        label="Created"
        value={`${formatDateTime(meeting.created_at)} by ${meeting.created_profile?.full_name ?? meeting.created_profile?.email ?? "—"}`}
      />
      <DetailRow
        label="Last updated"
        value={`${formatDateTime(meeting.updated_at)}${
          meeting.updated_profile
            ? ` by ${meeting.updated_profile.full_name ?? meeting.updated_profile.email}`
            : ""
        }`}
      />
    </dl>
  );
}

/* --------------------------------- Actions -------------------------------- */

function EditMeetingPanel({
  meeting,
  assignees,
  canAssignOthers,
  currentUserId,
  currentUserLabel,
  onCancel,
  onSaved,
}: {
  meeting: MeetingDetail;
  assignees: AssignableUser[];
  canAssignOthers: boolean;
  currentUserId: string;
  currentUserLabel: string;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: async (values: MeetingFormSubmit) => {
      const result = await updateMeeting({
        data: {
          meetingId: meeting.id,
          meetingType: values.meetingType,
          title: values.title,
          mode: values.mode,
          meetingLink: values.meetingLink,
          purposeDetail: values.purposeDetail,
          hasClientIssue: values.hasClientIssue,
          clientIssueDetail: values.clientIssueDetail,
          internalNotes: values.internalNotes,
          assignedTo: values.assignedTo,
        },
      });
      if (!result.ok) throw new Error("NOT_UPDATABLE");
      return result;
    },
    onSuccess: onSaved,
    onError: (err) =>
      setError(
        err instanceof Error && err.message === "NOT_UPDATABLE"
          ? NOT_UPDATABLE_MESSAGE
          : GENERIC_ERROR_MESSAGE,
      ),
  });

  return (
    <div className="grid gap-3">
      <p className="text-xs text-muted-foreground">
        The lead, status and schedule cannot be changed here. Use Reschedule to move the meeting.
      </p>
      <MeetingForm
        mode="edit"
        initial={{
          meetingType: meeting.meeting_type,
          title: meeting.title,
          mode: meeting.mode,
          meetingLink: meeting.meeting_link,
          purposeDetail: meeting.purpose_detail,
          hasClientIssue: meeting.has_client_issue,
          clientIssueDetail: meeting.client_issue_detail,
          internalNotes: meeting.internal_notes,
          assignedTo: meeting.assigned_to,
        }}
        currentUserId={currentUserId}
        currentUserLabel={
          canAssignOthers
            ? currentUserLabel
            : (meeting.assigned_profile?.full_name ?? currentUserLabel)
        }
        assignees={assignees}
        canAssignOthers={canAssignOthers}
        submitting={mutation.isPending}
        submitLabel="Save changes"
        errorMessage={error}
        onCancel={onCancel}
        onSubmit={(values) => mutation.mutate(values)}
      />
    </div>
  );
}

function ReschedulePanel({
  meeting,
  onCancel,
  onSaved,
}: {
  meeting: MeetingDetail;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const currentMinutes = Math.max(
    1,
    Math.round((Date.parse(meeting.scheduled_end) - Date.parse(meeting.scheduled_start)) / 60_000),
  );
  const [date, setDate] = useState(toLocalDate(meeting.scheduled_start));
  const [time, setTime] = useState(toLocalTime(meeting.scheduled_start));
  const [duration, setDuration] = useState(String(currentMinutes));
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async () => {
      const ms = Date.parse(`${date}T${time}`);
      if (!Number.isFinite(ms)) throw new Error("INVALID_SCHEDULE");
      const minutes = Number(duration);
      if (!Number.isFinite(minutes) || minutes <= 0) throw new Error("INVALID_SCHEDULE");
      const schedule = normalizeSchedule(
        new Date(ms).toISOString(),
        new Date(ms + minutes * 60_000).toISOString(),
      );
      const result = await rescheduleMeeting({
        data: {
          meetingId: meeting.id,
          scheduledStart: schedule.scheduledStart,
          scheduledEnd: schedule.scheduledEnd,
        },
      });
      if (!result.ok) throw new Error("NOT_UPDATABLE");
      return result;
    },
    onSuccess: onSaved,
    onError: (err) =>
      setError(
        err instanceof Error && err.message === "NOT_UPDATABLE"
          ? NOT_UPDATABLE_MESSAGE
          : "Choose a valid new date, start time and duration.",
      ),
  });

  return (
    <div className="grid gap-4">
      <p className="text-xs text-muted-foreground">
        This moves the existing meeting. No replacement meeting is created.
      </p>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="grid gap-1.5">
          <label className={LABEL} htmlFor="reschedule-date">
            New date
          </label>
          <input
            id="reschedule-date"
            type="date"
            className={FIELD}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
        <div className="grid gap-1.5">
          <label className={LABEL} htmlFor="reschedule-time">
            New start time
          </label>
          <input
            id="reschedule-time"
            type="time"
            className={FIELD}
            value={time}
            onChange={(e) => setTime(e.target.value)}
          />
        </div>
        <div className="grid gap-1.5">
          <label className={LABEL} htmlFor="reschedule-duration">
            Duration
          </label>
          <select
            id="reschedule-duration"
            className={FIELD}
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
          >
            {Array.from(new Set([...DURATION_OPTIONS, currentMinutes]))
              .sort((a, b) => a - b)
              .map((d) => (
                <option key={d} value={String(d)}>
                  {d} minutes
                </option>
              ))}
          </select>
        </div>
      </div>
      {error ? (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <DialogFooter className="gap-2">
        <Button
          variant="outline"
          size="sm"
          className="rounded-full"
          onClick={onCancel}
          disabled={mutation.isPending}
        >
          Back
        </Button>
        <Button
          size="sm"
          className="rounded-full"
          onClick={() => mutation.mutate()}
          disabled={mutation.isPending}
        >
          {mutation.isPending ? "Saving…" : "Reschedule"}
        </Button>
      </DialogFooter>
    </div>
  );
}

function CompletePanel({
  meeting,
  onCancel,
  onSaved,
}: {
  meeting: MeetingDetail;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const isFuture = Date.parse(meeting.scheduled_start) > Date.now();
  const [outcome, setOutcome] = useState("");
  const [confirmFuture, setConfirmFuture] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async () => {
      const result = await completeMeeting({
        data: {
          meetingId: meeting.id,
          outcomeSummary: outcome,
          confirmFutureCompletion: confirmFuture,
        },
      });
      if (!result.ok) {
        throw new Error(result.reason === "future_meeting" ? "FUTURE" : "NOT_UPDATABLE");
      }
      return result;
    },
    onSuccess: onSaved,
    onError: (err) => {
      const code = err instanceof Error ? err.message : "";
      setError(
        code === "FUTURE"
          ? "This meeting is in the future. Confirm below to mark it completed."
          : code === "NOT_UPDATABLE"
            ? NOT_UPDATABLE_MESSAGE
            : GENERIC_ERROR_MESSAGE,
      );
    },
  });

  const blocked = isFuture && !confirmFuture;

  return (
    <div className="grid gap-4">
      <div className="grid gap-1.5">
        <label className={LABEL} htmlFor="complete-outcome">
          Outcome summary (optional)
        </label>
        <textarea
          id="complete-outcome"
          rows={4}
          className={AREA}
          value={outcome}
          maxLength={MEETING_OUTCOME_MAX}
          onChange={(e) => setOutcome(e.target.value)}
        />
      </div>
      {isFuture ? (
        <label className="flex items-start gap-2 rounded-xl border border-warning/30 bg-warning/10 p-3 text-sm text-foreground">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 rounded border-border bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            checked={confirmFuture}
            onChange={(e) => setConfirmFuture(e.target.checked)}
          />
          <span>
            This meeting is scheduled for {formatDateTime(meeting.scheduled_start)}. Confirm you
            want to mark it completed anyway.
          </span>
        </label>
      ) : null}
      {error ? (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <DialogFooter className="gap-2">
        <Button
          variant="outline"
          size="sm"
          className="rounded-full"
          onClick={onCancel}
          disabled={mutation.isPending}
        >
          Back
        </Button>
        <Button
          size="sm"
          className="rounded-full"
          onClick={() => mutation.mutate()}
          disabled={mutation.isPending || blocked}
        >
          {mutation.isPending ? "Saving…" : "Mark completed"}
        </Button>
      </DialogFooter>
    </div>
  );
}

function CancelPanel({
  meeting,
  onCancel,
  onSaved,
}: {
  meeting: MeetingDetail;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async () => {
      const result = await cancelMeeting({
        data: { meetingId: meeting.id, cancelReason: reason },
      });
      if (!result.ok) throw new Error("NOT_UPDATABLE");
      return result;
    },
    onSuccess: onSaved,
    onError: (err) =>
      setError(
        err instanceof Error && err.message === "NOT_UPDATABLE"
          ? NOT_UPDATABLE_MESSAGE
          : GENERIC_ERROR_MESSAGE,
      ),
  });

  return (
    <div className="grid gap-4">
      <p className="text-sm text-foreground">
        Cancel the meeting on {formatDateTime(meeting.scheduled_start)}? It stays visible in
        history.
      </p>
      <div className="grid gap-1.5">
        <label className={LABEL} htmlFor="cancel-reason">
          Cancellation reason (optional)
        </label>
        <textarea
          id="cancel-reason"
          rows={3}
          className={AREA}
          value={reason}
          maxLength={MEETING_CANCEL_REASON_MAX}
          onChange={(e) => setReason(e.target.value)}
        />
      </div>
      {error ? (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <DialogFooter className="gap-2">
        <Button
          variant="outline"
          size="sm"
          className="rounded-full"
          onClick={onCancel}
          disabled={mutation.isPending}
        >
          Back
        </Button>
        <Button
          size="sm"
          className="rounded-full bg-destructive text-destructive-foreground hover:bg-destructive/90"
          onClick={() => mutation.mutate()}
          disabled={mutation.isPending}
        >
          {mutation.isPending ? "Cancelling…" : "Cancel meeting"}
        </Button>
      </DialogFooter>
    </div>
  );
}
