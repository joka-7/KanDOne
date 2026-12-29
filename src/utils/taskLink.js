import { MAX_LONG_TEXT_LEN, MAX_TITLE_LEN, sanitizeTaskRecords } from '../sanitize.js';

/** A fragment is text anyone can write; this is room for a full list in Hebrew, which takes six characters a letter. */
const MAX_HASH_LENGTH = 30_000;
export const MAX_LINKED_TASKS = 50;

const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/** Invisible characters that can make a name read as something else, and line breaks in a one-line field. */
const UNSAFE_CHARS_RE = /[\p{Cc}\u200B\u202A-\u202E\u2060\u2066-\u2069\uFEFF]+/gu;
const oneLine = (value) => (typeof value === 'string' ? value.replace(UNSAFE_CHARS_RE, ' ').trim() : '');

/**
 * Tasks sent by another app of the user's, as
 * `…/#tasks=1&items=[{"name":"…","due":"YYYY-MM-DD","time":"HH:MM","notes":"…"}]`.
 * Only `name` is required. The link adds nothing by itself: the user picks from
 * the list first. Null for anything that is not a valid version-1 link.
 *
 * @param {string} hash `location.hash`
 * @returns {{ name: string, dueDate: string, dueTime: string, notes: string }[] | null}
 */
export function parseTaskLink(hash) {
  if (!hash.startsWith('#') || hash.length > MAX_HASH_LENGTH) return null;
  const params = new URLSearchParams(hash.slice(1));
  if (params.get('tasks') !== '1') return null;
  let items;
  try {
    items = JSON.parse(params.get('items') ?? '');
  } catch {
    return null;
  }
  if (!Array.isArray(items)) return null;
  const rows = items
    .filter(isRecord)
    .slice(0, MAX_LINKED_TASKS)
    .map(({ name, due, time, notes }) => ({
      name: oneLine(name).slice(0, MAX_TITLE_LEN),
      dueDate: due,
      dueTime: time,
      notes: typeof notes === 'string' ? notes.slice(0, MAX_LONG_TEXT_LEN) : '',
    }))
    .filter(({ name }) => name);
  if (rows.length === 0) return null;
  return sanitizeTaskRecords(rows)
    .map(({ name, dueDate, dueTime, notes }) => ({ name, dueDate, dueTime: dueDate && dueTime, notes }));
}
