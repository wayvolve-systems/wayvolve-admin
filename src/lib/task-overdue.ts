/**
 * Single source of truth for follow-up task state definitions.
 *
 * A task is overdue when it is incomplete, has a due date, and that due date
 * is strictly earlier than the reference time. The Dashboard KPI count (SQL),
 * the pending-task sorting (server), the Follow-up Tasks page (server) and
 * every filtered display (client) use this one definition so they can never
 * drift apart.
 */

export type OverdueTaskShape = {
  due_at: string | null;
  completed_at?: string | null;
};

export function isTaskOverdue(task: OverdueTaskShape, nowMs: number = Date.now()): boolean {
  if (task.completed_at) return false;
  if (!task.due_at) return false;
  const due = new Date(task.due_at).getTime();
  return Number.isFinite(due) && due < nowMs;
}

/* ------------------------------ Task views ------------------------------ */

/**
 * URL-addressable views of the Follow-up Tasks page.
 *
 * - pending   → completed_at IS NULL
 * - overdue   → incomplete, due_at IS NOT NULL and due_at < now
 * - upcoming  → incomplete, due_at IS NOT NULL and due_at >= now
 * - no-due    → incomplete and due_at IS NULL
 * - completed → completed_at IS NOT NULL
 */
export const TASK_VIEWS = ["pending", "overdue", "upcoming", "no-due", "completed"] as const;
export type TaskView = (typeof TASK_VIEWS)[number];

export const DEFAULT_TASK_VIEW: TaskView = "pending";

export function isTaskView(value: unknown): value is TaskView {
  return typeof value === "string" && (TASK_VIEWS as readonly string[]).includes(value);
}

export function normalizeTaskView(value: unknown): TaskView {
  return isTaskView(value) ? value : DEFAULT_TASK_VIEW;
}

/** The four incomplete-task views run against the active lead pipeline. */
export function isPendingTaskView(view: TaskView): boolean {
  return view !== "completed";
}

export const TASK_VIEW_LABELS: Record<TaskView, string> = {
  pending: "All pending",
  overdue: "Overdue",
  upcoming: "Upcoming",
  "no-due": "No due date",
  completed: "Completed",
};

/* ---------------------------- Upcoming windows ---------------------------- */

/**
 * Due-window filters for the Upcoming view only.
 *
 * - all   → no upper bound
 * - 7d    → due_at < now + 7 days
 * - 14d   → due_at < now + 14 days
 * - month → due_at < first moment of next month (Asia/Kolkata calendar)
 *
 * Upper bounds are always exclusive.
 */
export const TASK_WINDOWS = ["all", "7d", "14d", "month"] as const;
export type TaskWindow = (typeof TASK_WINDOWS)[number];

export const DEFAULT_TASK_WINDOW: TaskWindow = "all";

export function isTaskWindow(value: unknown): value is TaskWindow {
  return typeof value === "string" && (TASK_WINDOWS as readonly string[]).includes(value);
}

export function normalizeTaskWindow(value: unknown): TaskWindow {
  return isTaskWindow(value) ? value : DEFAULT_TASK_WINDOW;
}

/** The due-window filter only applies to the Upcoming view. */
export function supportsTaskWindow(view: TaskView): boolean {
  return view === "upcoming";
}

export const TASK_WINDOW_LABELS: Record<TaskWindow, string> = {
  all: "All upcoming",
  "7d": "Next 7 days",
  "14d": "Next 14 days",
  month: "This month",
};

/* --------------------- Upcoming window upper boundaries --------------------- */

/** Asia/Kolkata is a fixed +05:30 offset (no DST). */
const IST_OFFSET_MS = 330 * 60_000;
const DAY_MS = 86_400_000;

/**
 * Exclusive upper bound (ISO) for an Upcoming due window, or null for `all`.
 * `month` ends at the first moment of next month on the Asia/Kolkata calendar.
 */
export function upcomingWindowUpperBound(nowMs: number, window: TaskWindow): string | null {
  if (window === "all") return null;
  if (window === "7d") return new Date(nowMs + 7 * DAY_MS).toISOString();
  if (window === "14d") return new Date(nowMs + 14 * DAY_MS).toISOString();
  const ist = new Date(nowMs + IST_OFFSET_MS);
  const startOfNextMonthUtc =
    Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth() + 1, 1, 0, 0, 0, 0) - IST_OFFSET_MS;
  return new Date(startOfNextMonthUtc).toISOString();
}
