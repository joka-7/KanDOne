import { formatDateOnly } from './recurrence.js';
import { isTaskOverdue } from './taskHelpers.js';
import { sortByScore } from './taskPriority.js';
import { TASKS_TERMINAL_STATUSES } from '../statuses.js';

/** Sections of the My Day view, in the order they should be handled. */
export const DAY_SECTIONS = ['overdue', 'today', 'week', 'undated'];

function sectionOf(task, now) {
  if (!task.dueDate) return 'undated';
  const today = formatDateOnly(now);
  if (task.dueDate < today) return 'overdue';
  if (task.dueDate === today) return isTaskOverdue(task, now) ? 'overdue' : 'today';
  const weekEnd = formatDateOnly(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7));
  return task.dueDate <= weekEnd ? 'week' : null;
}

const byDue = (a, b) => `${a.dueDate}T${a.dueTime || '99'}`.localeCompare(`${b.dueDate}T${b.dueTime || '99'}`);

/**
 * Open tasks bucketed into DAY_SECTIONS; anything due later than a week is left
 * out. Dated sections run in date order, undated ones by priority score.
 */
export function buildDayPlan(tasks, { now = new Date(), tiers } = {}) {
  const plan = Object.fromEntries(DAY_SECTIONS.map((id) => [id, []]));
  tasks
    // On hold means "not now": it only belongs in the day once its date arrives.
    .filter((task) => !TASKS_TERMINAL_STATUSES.includes(task.status))
    .filter((task) => task.dueDate || task.status === 'active')
    .forEach((task) => {
      const section = sectionOf(task, now);
      if (section) plan[section].push(task);
    });
  ['overdue', 'today', 'week'].forEach((id) => plan[id].sort(byDue));
  plan.undated = sortByScore(plan.undated, { tiers, now });
  return plan;
}
