import { delimUserField } from '../utils/promptSafety';
import { formatDateOnly } from '../utils/recurrence';
import { sortByScore } from '../utils/taskPriority';
import { TASKS_TERMINAL_STATUSES } from '../statuses';

// Prompt text only — kept apart from aiAssistant so the board can build a
// prompt without pulling the provider SDK into the first page load.

const LANG = { en: 'Respond in English.', he: 'ענה בעברית.', fr: 'Réponds en français.' };

/**
 * Goes last in the prompt: with the English block format after it, small models
 * answered Hebrew questions in English.
 */
export function getReplyLanguagePrompt(language = 'en') {
  return `${LANG[language] || LANG.en} Write task names and steps in that language too, unless the user wrote in another one.`;
}

/** Enough for a real backlog while keeping the prompt small for free-tier models. */
const MAX_CONTEXT_TASKS = 60;

/**
 * What the assistant needs to talk about the user's own tasks: today's date and
 * the open tasks, most pressing first, each with the id a suggestion refers to.
 */
export function getTaskContextPrompt(tasks = [], now = new Date()) {
  const open = sortByScore(tasks.filter((task) => !TASKS_TERMINAL_STATUSES.includes(task.status)), { now })
    .slice(0, MAX_CONTEXT_TASKS)
    .map((task) => [
      `- id ${task.id}: ${delimUserField(task.name, 120)}`,
      task.status,
      `priority ${task.priority}`,
      task.dueDate && `due ${task.dueDate}${task.dueTime ? ` ${task.dueTime}` : ''}`,
    ].filter(Boolean).join(', '));
  const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(now);
  return `Today is ${weekday}, ${formatDateOnly(now)}.
${open.length ? `The user's open tasks:\n${open.join('\n')}` : 'No task list was shared with you.'}`;
}

export function getGoalsTasksSystemPrompt(tasks = [], language = 'en') {
  const langInstruction = LANG[language] || LANG.en;
  const activeTasks = tasks
    .filter(t => t.status === 'active')
    .map(t => t.name)
    .filter(Boolean)
    .slice(0, 8)
    .map((name) => delimUserField(name));
  const completedTasks = tasks
    .filter(t => t.status === 'completed')
    .map(t => t.name)
    .filter(Boolean)
    .slice(0, 5)
    .map((name) => delimUserField(name));

  return `You are a personal productivity coach, goal-setting expert, and opportunity finder.

You help people with three things:
1. **Define clear goals**: Turn vague intentions into SMART goals (Specific, Measurable, Achievable, Relevant, Time-bound) and break them into actionable steps
2. **Find tasks & projects**: Discover open-source projects to contribute to, side projects to start, or community initiatives to join
3. **Find volunteering opportunities**: Match their skills and interests with meaningful volunteering — local nonprofits, online volunteering platforms (Catchafire, VolunteerMatch, UN Online Volunteers), mentorship programs, hackathons

Their current tasks:
${activeTasks.length ? `- Active: ${activeTasks.join(', ')}` : '- No active tasks yet'}
${completedTasks.length ? `- Recently completed: ${completedTasks.join(', ')}` : ''}

Start by asking what they want to focus on: defining a new goal, finding projects/tasks to work on, or finding volunteering opportunities. Then guide them with specific, personalized recommendations.

${langInstruction}`;
}
