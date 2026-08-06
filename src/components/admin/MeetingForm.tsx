import { useMemo, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  MEETING_CLIENT_ISSUE_MAX,
  MEETING_INTERNAL_NOTES_MAX,
  MEETING_LINK_MAX,
  MEETING_MODES,
  MEETING_PURPOSE_MAX,
  MEETING_TITLE_MAX,
  MEETING_TYPES,
  normalizeClientIssue,
  normalizeInternalNotes,
  normalizeMeetingLink,
  normalizeMeetingTitle,
  normalizePurposeDetail,
  normalizeSchedule,
  type MeetingMode,
  type MeetingType,
} from "@/lib/meeting-status";
import type { AssignableUser } from "@/lib/leads.functions";

export const DURATION_OPTIONS = [15, 30, 45, 60, 90] as const;

const FIELD =
  "h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const AREA =
  "w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const LABEL = "text-xs font-medium text-muted-foreground";

export type MeetingFormSubmit = {
  meetingType: MeetingType;
  title: string;
  mode: MeetingMode;
  meetingLink: string | null;
  purposeDetail: string | null;
  hasClientIssue: boolean;
  clientIssueDetail: string | null;
  internalNotes: string | null;
  assignedTo: string;
  /** Present in create mode only — edit uses the dedicated Reschedule action. */
  scheduledStart?: string;
  scheduledEnd?: string;
};

export type MeetingFormInitial = {
  meetingType?: string;
  title?: string;
  mode?: string;
  meetingLink?: string | null;
  purposeDetail?: string | null;
  hasClientIssue?: boolean;
  clientIssueDetail?: string | null;
  internalNotes?: string | null;
  assignedTo?: string | null;
};

/** Local `YYYY-MM-DD` / `HH:mm` pair combined into an ISO instant. */
function toIso(date: string, time: string): string {
  const ms = Date.parse(`${date}T${time}`);
  if (!Number.isFinite(ms)) throw new Error("INVALID_SCHEDULED_START");
  return new Date(ms).toISOString();
}

function todayLocal(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const ERROR_MESSAGES: Record<string, string> = {
  INVALID_TITLE: "Enter a short purpose or title.",
  TITLE_TOO_LONG: `Keep the title under ${MEETING_TITLE_MAX} characters.`,
  INVALID_PURPOSE_DETAIL_TOO_LONG: `Keep the full purpose under ${MEETING_PURPOSE_MAX} characters.`,
  INVALID_CLIENT_ISSUE_DETAIL_TOO_LONG: `Keep the issue description under ${MEETING_CLIENT_ISSUE_MAX} characters.`,
  INVALID_INTERNAL_NOTES_TOO_LONG: `Keep internal notes under ${MEETING_INTERNAL_NOTES_MAX} characters.`,
  INVALID_MEETING_LINK: "Enter a valid https:// meeting link.",
  INVALID_MEETING_LINK_TOO_LONG: `Keep the link under ${MEETING_LINK_MAX} characters.`,
  INVALID_SCHEDULED_START: "Choose a valid date and start time.",
  INVALID_SCHEDULED_END: "Choose a valid duration.",
  INVALID_SCHEDULE_RANGE: "The end time must be later than the start time.",
  INVALID_MEETING_TYPE: "Choose a meeting type.",
  INVALID_MEETING_MODE: "Choose a meeting mode.",
};

export function MeetingForm({
  mode,
  initial,
  currentUserId,
  currentUserLabel,
  assignees,
  canAssignOthers,
  submitting,
  submitLabel,
  errorMessage,
  extra,
  onSubmit,
  onCancel,
}: {
  mode: "create" | "edit";
  initial?: MeetingFormInitial;
  currentUserId: string;
  currentUserLabel: string;
  assignees: AssignableUser[];
  canAssignOthers: boolean;
  submitting?: boolean;
  submitLabel?: string;
  errorMessage?: string | null;
  /** Optional slot rendered above the actions (e.g. the Lead-status checkbox). */
  extra?: ReactNode;
  onSubmit: (values: MeetingFormSubmit) => void;
  onCancel?: () => void;
}) {
  const [meetingType, setMeetingType] = useState<string>(initial?.meetingType ?? "First Call");
  const [title, setTitle] = useState(initial?.title ?? "");
  const [date, setDate] = useState(todayLocal());
  const [startTime, setStartTime] = useState("10:00");
  const [duration, setDuration] = useState<string>("30");
  const [customDuration, setCustomDuration] = useState("30");
  const [purposeDetail, setPurposeDetail] = useState(initial?.purposeDetail ?? "");
  const [hasClientIssue, setHasClientIssue] = useState(initial?.hasClientIssue ?? false);
  const [clientIssueDetail, setClientIssueDetail] = useState(initial?.clientIssueDetail ?? "");
  const [internalNotes, setInternalNotes] = useState(initial?.internalNotes ?? "");
  const [meetingMode, setMeetingMode] = useState<string>(initial?.mode ?? "Google Meet");
  const [meetingLink, setMeetingLink] = useState(initial?.meetingLink ?? "");
  const [assignedTo, setAssignedTo] = useState<string>(initial?.assignedTo ?? currentUserId);
  const [localError, setLocalError] = useState<string | null>(null);

  const durationMinutes = useMemo(() => {
    const raw = duration === "custom" ? customDuration : duration;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  }, [duration, customDuration]);

  const previewEnd = useMemo(() => {
    if (mode !== "create" || durationMinutes <= 0) return null;
    const ms = Date.parse(`${date}T${startTime}`);
    if (!Number.isFinite(ms)) return null;
    return new Date(ms + durationMinutes * 60_000);
  }, [mode, date, startTime, durationMinutes]);

  // Sales stay assigned to themselves; the server + RLS enforce the same rule.
  const assignableOptions = canAssignOthers
    ? assignees
    : assignees.filter((a) => a.user_id === currentUserId);

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setLocalError(null);
    try {
      const issue = normalizeClientIssue(hasClientIssue, clientIssueDetail);
      const base: MeetingFormSubmit = {
        meetingType: (MEETING_TYPES as readonly string[]).includes(meetingType)
          ? (meetingType as MeetingType)
          : (() => {
              throw new Error("INVALID_MEETING_TYPE");
            })(),
        title: normalizeMeetingTitle(title),
        mode: (MEETING_MODES as readonly string[]).includes(meetingMode)
          ? (meetingMode as MeetingMode)
          : (() => {
              throw new Error("INVALID_MEETING_MODE");
            })(),
        meetingLink: normalizeMeetingLink(meetingLink),
        purposeDetail: normalizePurposeDetail(purposeDetail),
        hasClientIssue: issue.hasClientIssue,
        clientIssueDetail: issue.clientIssueDetail,
        internalNotes: normalizeInternalNotes(internalNotes),
        assignedTo: canAssignOthers ? assignedTo : currentUserId,
      };

      if (mode === "create") {
        if (durationMinutes <= 0) throw new Error("INVALID_SCHEDULED_END");
        const start = toIso(date, startTime);
        const end = new Date(Date.parse(start) + durationMinutes * 60_000).toISOString();
        const schedule = normalizeSchedule(start, end);
        base.scheduledStart = schedule.scheduledStart;
        base.scheduledEnd = schedule.scheduledEnd;
      }

      onSubmit(base);
    } catch (err) {
      const code = err instanceof Error ? err.message : "";
      setLocalError(ERROR_MESSAGES[code] ?? "Please check the form and try again.");
    }
  }

  const shown = localError ?? errorMessage ?? null;
  const uid = mode === "create" ? "meeting-new" : "meeting-edit";

  return (
    <form onSubmit={handleSubmit} className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <label className={LABEL} htmlFor={`${uid}-type`}>
            Meeting type
          </label>
          <select
            id={`${uid}-type`}
            className={FIELD}
            value={meetingType}
            onChange={(e) => setMeetingType(e.target.value)}
          >
            {MEETING_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>

        <div className="grid gap-1.5">
          <label className={LABEL} htmlFor={`${uid}-mode`}>
            Mode
          </label>
          <select
            id={`${uid}-mode`}
            className={FIELD}
            value={meetingMode}
            onChange={(e) => setMeetingMode(e.target.value)}
          >
            {MEETING_MODES.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
      </div>

      {mode === "create" ? (
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="grid gap-1.5">
            <label className={LABEL} htmlFor={`${uid}-date`}>
              Date
            </label>
            <input
              id={`${uid}-date`}
              type="date"
              className={FIELD}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </div>
          <div className="grid gap-1.5">
            <label className={LABEL} htmlFor={`${uid}-start`}>
              Start time
            </label>
            <input
              id={`${uid}-start`}
              type="time"
              className={FIELD}
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              required
            />
          </div>
          <div className="grid gap-1.5">
            <label className={LABEL} htmlFor={`${uid}-duration`}>
              Duration
            </label>
            <select
              id={`${uid}-duration`}
              className={FIELD}
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
            >
              {DURATION_OPTIONS.map((d) => (
                <option key={d} value={String(d)}>
                  {d} minutes
                </option>
              ))}
              <option value="custom">Custom</option>
            </select>
            {duration === "custom" ? (
              <>
                <label className="sr-only" htmlFor={`${uid}-duration-custom`}>
                  Custom duration in minutes
                </label>
                <input
                  id={`${uid}-duration-custom`}
                  type="number"
                  min={1}
                  max={1440}
                  className={FIELD}
                  value={customDuration}
                  onChange={(e) => setCustomDuration(e.target.value)}
                />
              </>
            ) : null}
          </div>
        </div>
      ) : null}

      {previewEnd ? (
        <p className="text-xs text-muted-foreground">
          Ends at{" "}
          {previewEnd.toLocaleString(undefined, {
            year: "numeric",
            month: "short",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
          })}
          .
        </p>
      ) : null}

      <div className="grid gap-1.5">
        <label className={LABEL} htmlFor={`${uid}-title`}>
          Short purpose / title
        </label>
        <input
          id={`${uid}-title`}
          className={FIELD}
          value={title}
          maxLength={MEETING_TITLE_MAX}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Intro call about automation needs"
          required
        />
      </div>

      <div className="grid gap-1.5">
        <label className={LABEL} htmlFor={`${uid}-purpose`}>
          Full purpose (optional)
        </label>
        <textarea
          id={`${uid}-purpose`}
          rows={3}
          className={AREA}
          value={purposeDetail}
          maxLength={MEETING_PURPOSE_MAX}
          onChange={(e) => setPurposeDetail(e.target.value)}
        />
      </div>

      <div className="grid gap-2">
        <label className="flex items-center gap-2 text-sm text-foreground">
          <input
            type="checkbox"
            className="h-4 w-4 rounded border-border bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            checked={hasClientIssue}
            onChange={(e) => setHasClientIssue(e.target.checked)}
          />
          Client issue noted
        </label>
        {hasClientIssue ? (
          <div className="grid gap-1.5">
            <label className={LABEL} htmlFor={`${uid}-issue`}>
              Private client issue description
            </label>
            <textarea
              id={`${uid}-issue`}
              rows={3}
              className={AREA}
              value={clientIssueDetail}
              maxLength={MEETING_CLIENT_ISSUE_MAX}
              onChange={(e) => setClientIssueDetail(e.target.value)}
            />
          </div>
        ) : null}
      </div>

      <div className="grid gap-1.5">
        <label className={LABEL} htmlFor={`${uid}-notes`}>
          Internal notes (optional)
        </label>
        <textarea
          id={`${uid}-notes`}
          rows={3}
          className={AREA}
          value={internalNotes}
          maxLength={MEETING_INTERNAL_NOTES_MAX}
          onChange={(e) => setInternalNotes(e.target.value)}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <label className={LABEL} htmlFor={`${uid}-link`}>
            Meeting link (https, optional)
          </label>
          <input
            id={`${uid}-link`}
            type="url"
            inputMode="url"
            className={FIELD}
            value={meetingLink}
            maxLength={MEETING_LINK_MAX}
            onChange={(e) => setMeetingLink(e.target.value)}
            placeholder="https://meet.google.com/…"
          />
        </div>

        <div className="grid gap-1.5">
          <label className={LABEL} htmlFor={`${uid}-assignee`}>
            Assigned to
          </label>
          {canAssignOthers && assignableOptions.length > 0 ? (
            <select
              id={`${uid}-assignee`}
              className={FIELD}
              value={assignedTo}
              onChange={(e) => setAssignedTo(e.target.value)}
            >
              {assignableOptions.some((a) => a.user_id === assignedTo) ? null : (
                <option value={assignedTo}>{currentUserLabel}</option>
              )}
              {assignableOptions.map((a) => (
                <option key={a.user_id} value={a.user_id}>
                  {a.full_name ?? a.email}
                </option>
              ))}
            </select>
          ) : (
            <input
              id={`${uid}-assignee`}
              className={FIELD}
              value={currentUserLabel}
              readOnly
              aria-describedby={`${uid}-assignee-help`}
            />
          )}
          {!canAssignOthers ? (
            <p id={`${uid}-assignee-help`} className="text-xs text-muted-foreground">
              Meetings you schedule stay assigned to you.
            </p>
          ) : null}
        </div>
      </div>

      {extra}

      {shown ? (
        <p className="text-xs text-destructive" role="alert">
          {shown}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-end gap-2">
        {onCancel ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="rounded-full"
            onClick={onCancel}
            disabled={submitting}
          >
            Cancel
          </Button>
        ) : null}
        <Button type="submit" size="sm" className="rounded-full" disabled={submitting}>
          {submitting ? "Saving…" : (submitLabel ?? (mode === "create" ? "Schedule" : "Save"))}
        </Button>
      </div>
    </form>
  );
}
