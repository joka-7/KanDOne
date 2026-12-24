import { formatDateOnly } from './recurrence.js';

/**
 * Reads the date, time, priority and labels out of one typed line, so
 * "לשלם ארנונה מחר ב-17:00 !" becomes a dated, high-priority task without
 * opening the form. All three UI languages are understood at once: people mix
 * them, whatever language the interface is set to.
 *
 * Every pattern starts with `(^|\s)` rather than `\b`, which does not treat
 * Hebrew letters as word characters.
 */
export const QUICK_ADD_FIELDS = ['date', 'time', 'priority', 'labels'];

const END = '(?=$|[\\s,.;!?])';

const RELATIVE_DAYS = [
  { days: 2, words: 'מחרתיים|day after tomorrow|après-demain|apres-demain' },
  { days: 0, words: 'היום|today|aujourd[\'’]hui' },
  { days: 1, words: 'מחר|tomorrow|demain' },
  { days: 7, words: 'בעוד שבוע|שבוע הבא|next week|la semaine prochaine' },
];

/** Index = Date#getDay(). A bare Hebrew day name is ambiguous ("שני" is also "two"), so it needs "יום". */
const WEEKDAYS = [
  '(?:ב?יום )ראשון|(?:on )?sunday|dimanche',
  '(?:ב?יום )שני|(?:on )?monday|lundi',
  '(?:ב?יום )שלישי|(?:on )?tuesday|mardi',
  '(?:ב?יום )רביעי|(?:on )?wednesday|mercredi',
  '(?:ב?יום )חמישי|(?:on )?thursday|jeudi',
  '(?:ב?יום )שי?שי|(?:on )?friday|vendredi',
  '(?:ב?יום )?שבת הקרובה|בשבת|ב?יום שבת|(?:on )?saturday|samedi',
];

const IN_DAYS_RE = /(^|\s)(?:בעוד (\d{1,3}) ימים|in (\d{1,3}) days|dans (\d{1,3}) jours)(?=$|[\s,.;!?])/i;
// Day first. A dotted date needs a prefix or a year, or "2.5 kg" would be the 2nd of May.
const SLASH_DATE_RE = /(^|\s)(?:ב-?|on |le )?(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?(?=$|[\s,.;!?])/i;
const DOTTED_DATE_RE = /(^|\s)(?:(?:ב-?|on |le )(\d{1,2})\.(\d{1,2})(?:\.(\d{4}))?|(\d{1,2})\.(\d{1,2})\.(\d{4}))(?=$|[\s,;!?])/i;
const CLOCK_RE = /(^|\s)(?:בשעה |ב-?|at |à )?([01]?\d|2[0-3]):([0-5]\d)(?=$|[\s,.;!?])/i;
const AM_PM_RE = /(^|\s)(?:at )?(1[0-2]|[1-9])(?::([0-5]\d))? ?(am|pm)(?=$|[\s,.;!?])/i;
const FRENCH_HOUR_RE = /(^|\s)(?:à )?([01]?\d|2[0-3])h([0-5]\d)?(?=$|[\s,.;!?])/i;
const PRIORITY_RE = /(^|\s)!+(?=$|\s)/;
const LABEL_RE = /(^|\s)#([^\s#]+)/g;

const addDays = (now, days) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
const pad = (n) => String(n).padStart(2, '0');

/** A real calendar date, rolled to next year when it has already passed and no year was typed. */
function resolveDayMonth(day, month, year, now) {
  const build = (y) => {
    const date = new Date(y, month - 1, day);
    return date.getMonth() === month - 1 && date.getDate() === day ? date : null;
  };
  if (year) return build(year);
  const thisYear = build(now.getFullYear());
  return thisYear && thisYear < addDays(now, 0) ? build(now.getFullYear() + 1) : thisYear;
}

function matchDate(text, now) {
  const inDays = IN_DAYS_RE.exec(text);
  if (inDays) return { match: inDays, date: addDays(now, Number(inDays[2] ?? inDays[3] ?? inDays[4])) };

  for (const { days, words } of RELATIVE_DAYS) {
    const match = new RegExp(`(^|\\s)(?:${words})${END}`, 'i').exec(text);
    if (match) return { match, date: addDays(now, days) };
  }
  for (const [weekday, words] of WEEKDAYS.entries()) {
    const match = new RegExp(`(^|\\s)(?:${words})${END}`, 'i').exec(text);
    if (match) return { match, date: addDays(now, ((weekday - now.getDay() + 6) % 7) + 1) };
  }

  const slash = SLASH_DATE_RE.exec(text);
  const dotted = slash ? null : DOTTED_DATE_RE.exec(text);
  const match = slash ?? dotted;
  if (!match) return null;
  const date = resolveDayMonth(
    Number(match[2] ?? match[5]), Number(match[3] ?? match[6]), Number(match[4] ?? match[7]) || 0, now,
  );
  return date && { match, date };
}

function matchTime(text) {
  const clock = CLOCK_RE.exec(text);
  if (clock) return { match: clock, time: `${pad(clock[2])}:${clock[3]}` };
  const amPm = AM_PM_RE.exec(text);
  if (amPm) {
    const hour = (Number(amPm[2]) % 12) + (amPm[4].toLowerCase() === 'pm' ? 12 : 0);
    return { match: amPm, time: `${pad(hour)}:${amPm[3] ?? '00'}` };
  }
  const french = FRENCH_HOUR_RE.exec(text);
  return french && { match: french, time: `${pad(french[2])}:${french[3] ?? '00'}` };
}

const normalizeLabel = (value) => value.replace(/_/g, ' ').trim().toLowerCase();

function takeLabels(text, labels) {
  const labelIds = [];
  const newLabels = [];
  const rest = text.replace(LABEL_RE, (whole, before, word) => {
    const known = labels.find((label) => normalizeLabel(label.text) === normalizeLabel(word));
    if (known) labelIds.push(known.id);
    else newLabels.push(word.replace(/_/g, ' '));
    return before;
  });
  return { rest, labelIds: [...new Set(labelIds)], newLabels: [...new Set(newLabels)] };
}

const cut = (text, match) => `${text.slice(0, match.index)}${match[1]}${text.slice(match.index + match[0].length)}`;

/**
 * @param {string} input the typed line
 * @param {{ labels?: {id: string, text: string}[], now?: Date, ignore?: string[] }} [options]
 *   `ignore` lists QUICK_ADD_FIELDS the user rejected: their words stay in the name.
 * @returns {{ name: string, dueDate: string, dueTime: string, priority: string,
 *   labelIds: string[], newLabels: string[] }} empty strings/arrays mean "not mentioned"
 */
export function parseQuickAdd(input, { labels = [], now = new Date(), ignore = [] } = {}) {
  const result = { name: '', dueDate: '', dueTime: '', priority: '', labelIds: [], newLabels: [] };
  let text = input;

  if (!ignore.includes('labels')) {
    const { rest, labelIds, newLabels } = takeLabels(text, labels);
    text = rest;
    Object.assign(result, { labelIds, newLabels });
  }
  const priority = ignore.includes('priority') ? null : PRIORITY_RE.exec(text);
  if (priority) {
    text = cut(text, priority);
    result.priority = 'high';
  }
  const found = ignore.includes('date') ? null : matchDate(text, now);
  if (found) {
    text = cut(text, found.match);
    result.dueDate = formatDateOnly(found.date);
  }
  const time = ignore.includes('time') ? null : matchTime(text);
  if (time) {
    text = cut(text, time.match);
    result.dueTime = time.time;
    // A time alone means the next time the clock shows it.
    if (!result.dueDate) {
      const passed = time.time <= `${pad(now.getHours())}:${pad(now.getMinutes())}`;
      result.dueDate = formatDateOnly(addDays(now, passed ? 1 : 0));
    }
  }

  result.name = text.replace(/\s+/g, ' ').trim();
  return result;
}
