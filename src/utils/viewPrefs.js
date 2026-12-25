import { STATUSES_TASKS } from '../statuses.js';

export const THEMES = ['system', 'light', 'dark'];

/** Every view, in the default order. The first four show in the phone's bottom bar. */
export const VIEW_IDS = ['board', 'today', 'list', 'calendar', 'priority', 'type', 'timeline', 'stats'];

/** Views the app cannot do without: opening or adding a task lands in the list. */
export const REQUIRED_VIEWS = ['list'];

const COLUMN_IDS = STATUSES_TASKS.map((status) => status.id);

export const DEFAULT_VIEW_PREFS = {
  theme: 'system',
  viewOrder: VIEW_IDS,
  hiddenViews: [],
  startView: 'board',
  hiddenColumns: [],
  compactCards: false,
  assistantSeesTasks: true,
  speakReplies: false,
};

const keepKnown = (value, known) => (
  Array.isArray(value) ? [...new Set(value)].filter((id) => known.includes(id)) : []
);

/** Whitelist stored preferences; views added in a later version appear at the end. */
export function sanitizeViewPrefs(raw) {
  const prefs = raw && typeof raw === 'object' ? raw : {};
  const order = keepKnown(prefs.viewOrder, VIEW_IDS);
  const viewOrder = [...order, ...VIEW_IDS.filter((id) => !order.includes(id))];
  const hiddenViews = keepKnown(prefs.hiddenViews, VIEW_IDS).filter((id) => !REQUIRED_VIEWS.includes(id));
  const visible = viewOrder.filter((id) => !hiddenViews.includes(id));
  const hiddenColumns = keepKnown(prefs.hiddenColumns, COLUMN_IDS);
  return {
    theme: THEMES.includes(prefs.theme) ? prefs.theme : DEFAULT_VIEW_PREFS.theme,
    viewOrder,
    hiddenViews,
    startView: visible.includes(prefs.startView) ? prefs.startView : visible[0],
    // A board with no columns would look like lost data.
    hiddenColumns: hiddenColumns.length < COLUMN_IDS.length ? hiddenColumns : [],
    compactCards: prefs.compactCards === true,
    assistantSeesTasks: prefs.assistantSeesTasks !== false,
    speakReplies: prefs.speakReplies === true,
  };
}

export function parseViewPrefsPayload(raw) {
  if (!raw) return sanitizeViewPrefs(DEFAULT_VIEW_PREFS);
  try {
    return sanitizeViewPrefs(JSON.parse(raw));
  } catch {
    return sanitizeViewPrefs(DEFAULT_VIEW_PREFS);
  }
}

export const getVisibleViews = (prefs) => prefs.viewOrder.filter((id) => !prefs.hiddenViews.includes(id));

/** Add `id` to a list, or take it out when it is already there. */
export const toggleId = (ids, id) => (ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id]);

/** Move one view a step earlier (-1) or later (+1). */
export function moveView(viewOrder, id, step) {
  const from = viewOrder.indexOf(id);
  const to = from + step;
  if (from === -1 || to < 0 || to >= viewOrder.length) return viewOrder;
  const next = [...viewOrder];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}
