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
