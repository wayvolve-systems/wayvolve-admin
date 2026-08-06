import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ExternalLink, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ErrorState, StatusBadge, type StatusTone } from "@/components/admin/primitives";
import {
  MeetingForm,
  DURATION_OPTIONS,
  type MeetingFormSubmit,
} from "@/components/admin/MeetingForm";
import { useAuth } from "@/lib/auth";
import { usePermissions } from "@/lib/permission-gate";
import {
  cancelMeeting,
  completeMeeting,
  getMeetingById,
  rescheduleMeeting,
  updateMeeting,
  type MeetingDetail,
} from "@/lib/lead-meetings.functions";
import {
  MEETING_CANCEL_REASON_MAX,
  MEETING_OUTCOME_MAX,
  normalizeSchedule,
} from "@/lib/meeting-status";
import { listAssignableUsers, type AssignableUser } from "@/lib/leads.functions";

export const GENERIC_ERROR_MESSAGE = "Something went wrong. Please try again.";
export const NOT_UPDATABLE_MESSAGE =
  "This meeting could not be updated. It may already be completed or cancelled.";

const FIELD =
  "h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const AREA =
  "w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const LABEL = "text-xs font-medium text-muted-foreground";

/* -------------------------------- Formatting ------------------------------- */

export function formatMeetingDateTime(iso: string): string {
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

export function meetingDurationLabel(start: string, end: string): string {
  const ms = Date.parse(end) - Date.parse(start);
  if (!Number.isFinite(ms) || ms <= 0) return "";
  return `${Math.round(ms / 60_000)} min`;
}

export function meetingStatusTone(status: string): StatusTone {
  if (status === "Completed") return "success";
  if (status === "Cancelled") return "destructive";
  return "info";
}

/** A Scheduled meeting whose start time has already passed. */
export function isPastScheduled(
  meeting: { status: string; scheduled_start: string },
  nowMs: number = Date.now(),
): boolean {
  return meeting.status === "Scheduled" && Date.parse(meeting.scheduled_start) < nowMs;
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

/* ------------------------------ Details dialog ----------------------------- */

type DetailMode = "view" | "edit" | "reschedule" | "complete" | "cancel";

/**
 * Shared Meeting Details dialog used by both the Lead Details Meetings section
 * and the standalone Meetings page.
 *
 * Protected fields (full purpose, private client issue description, internal
 * notes, outcome summary, cancellation reason) are never passed in — they are
 * only ever read through `getMeetingById` after this dialog opens.
 */
export function MeetingDetailsDialog({
  meetingId,
  onClose,
  onChanged,
  footerExtra,
}: {
  meetingId: string;
  onClose: () => void;
  /** Called after any successful mutation so the caller can invalidate queries. */
  onChanged: () => void;
  /** Optional extra footer control, e.g. a "View lead" link. */
  footerExtra?: React.ReactNode;
}) {
  const [mode, setMode] = useState<DetailMode>("view");
  const { can, role } = usePermissions();
  const { me } = useAuth();
  const canManage = can("meetings.manage");
  const canAssignOthers = role === "owner" || role === "administrator";

  const assigneesQuery = useQuery<AssignableUser[]>({
    queryKey: ["assignable-users"],
    queryFn: () => listAssignableUsers(),
    staleTime: 60_000,
    enabled: canAssignOthers,
  });
  const assignees = assigneesQuery.data ?? [];
  const currentUserId = me?.userId ?? "";
  const currentUserLabel = me?.fullName ?? me?.email ?? "You";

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
              {footerExtra}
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
        value={`${formatMeetingDateTime(meeting.scheduled_start)} – ${formatMeetingDateTime(meeting.scheduled_end)} (${meetingDurationLabel(meeting.scheduled_start, meeting.scheduled_end)})`}
      />
      <DetailRow
        label="Status"
        value={
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <StatusBadge tone={meetingStatusTone(meeting.status)}>{meeting.status}</StatusBadge>
            {isPastScheduled(meeting) ? (
              <StatusBadge tone="warning">Past scheduled</StatusBadge>
            ) : null}
          </span>
        }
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
        <DetailRow label="Completed" value={formatMeetingDateTime(meeting.completed_at)} />
      ) : null}
      {meeting.cancel_reason ? (
        <DetailRow label="Cancellation reason" value={meeting.cancel_reason} />
      ) : null}
      {meeting.cancelled_at ? (
        <DetailRow label="Cancelled" value={formatMeetingDateTime(meeting.cancelled_at)} />
      ) : null}
      <DetailRow
        label="Created"
        value={`${formatMeetingDateTime(meeting.created_at)} by ${meeting.created_profile?.full_name ?? meeting.created_profile?.email ?? "—"}`}
      />
      <DetailRow
        label="Last updated"
        value={`${formatMeetingDateTime(meeting.updated_at)}${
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
            This meeting is scheduled for {formatMeetingDateTime(meeting.scheduled_start)}. Confirm
            you want to mark it completed anyway.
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
        Cancel the meeting on {formatMeetingDateTime(meeting.scheduled_start)}? It stays visible in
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
