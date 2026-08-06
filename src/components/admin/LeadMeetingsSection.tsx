import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarPlus, ChevronDown, ChevronRight, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState, ErrorState, SectionCard, StatusBadge } from "@/components/admin/primitives";
import { MeetingForm, type MeetingFormSubmit } from "@/components/admin/MeetingForm";
import {
  MeetingDetailsDialog,
  formatMeetingDateTime,
  meetingDurationLabel,
  meetingStatusTone,
  GENERIC_ERROR_MESSAGE,
} from "@/components/admin/MeetingDetailsDialog";
import { usePermissions } from "@/lib/permission-gate";
import { useAuth } from "@/lib/auth";
import {
  createMeeting,
  listLeadMeetings,
  type MeetingSummary,
} from "@/lib/lead-meetings.functions";
import { listAssignableUsers, updateLeadStatus, type AssignableUser } from "@/lib/leads.functions";

/** Lead statuses where offering "Meeting Booked" makes sense. */
const STATUS_CHECKBOX_ELIGIBLE = ["New", "Contacted", "Qualified"] as const;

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
    queryClient.invalidateQueries({ queryKey: ["meetings"] });
    // Dashboard Upcoming Meetings KPI + panel.
    queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] });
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
            {formatMeetingDateTime(meeting.scheduled_start)}
          </span>
          <StatusBadge tone={meetingStatusTone(meeting.status)}>{meeting.status}</StatusBadge>
          {meeting.has_client_issue ? (
            <StatusBadge tone="warning">Client issue noted</StatusBadge>
          ) : null}
        </div>
        <p className="truncate text-sm text-foreground">{meeting.title}</p>
        <p className="text-xs text-muted-foreground">
          {meeting.meeting_type} · {meeting.mode} ·{" "}
          {meetingDurationLabel(meeting.scheduled_start, meeting.scheduled_end)} ·{" "}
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
