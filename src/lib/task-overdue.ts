/**
 * Single source of truth for the "overdue follow-up task" definition.
 *
 * A task is overdue when it is incomplete, has a due date, and that due date
 * is strictly earlier than the current time. The Dashboard KPI count (SQL),
 * the pending-task sorting (server) and the filtered display (client) all use
 * this one definition so they can never drift apart.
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

/** URL sentinel for the Dashboard overdue task filter. */
export const TASKS_FILTER_OVERDUE = "overdue";
/** Stable anchor id for the Follow-up tasks section. */
export const FOLLOW_UP_TASKS_ANCHOR = "follow-up-tasks";
