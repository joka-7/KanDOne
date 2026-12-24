import { describe, it, expect } from 'vitest';
import { parseQuickAdd } from '../utils/quickAdd';

/** Thursday 24 Dec 2026, 10:00 local. */
const now = new Date(2026, 11, 24, 10, 0);
const labels = [{ id: 'l1', text: 'בית' }, { id: 'l2', text: 'Side project' }];
const parse = (text, options) => parseQuickAdd(text, { now, labels, ...options });

describe('parseQuickAdd', () => {
  it.each([
    ['לשלם ארנונה מחר', 'לשלם ארנונה', '2026-12-25'],
    ['מחרתיים לקנות חלב', 'לקנות חלב', '2026-12-26'],
    ['להתקשר לסבתא היום', 'להתקשר לסבתא', '2026-12-24'],
    ['ישיבה ביום ראשון', 'ישיבה', '2026-12-27'],
    ['ניקיון ביום שישי', 'ניקיון', '2026-12-25'],
    ['לנוח בשבת', 'לנוח', '2026-12-26'],
    ['דוח ביום חמישי', 'דוח', '2026-12-31'],
    ['חידוש בעוד 10 ימים', 'חידוש', '2027-01-03'],
    ['טיול ב-3/1', 'טיול', '2027-01-03'],
    ['תור ב-28.12', 'תור', '2026-12-28'],
    ['חוזה 5.2.2028', 'חוזה', '2028-02-05'],
    ['Pay rent tomorrow', 'Pay rent', '2026-12-25'],
    ['Call Dana on Monday', 'Call Dana', '2026-12-28'],
    ['Report in 3 days', 'Report', '2026-12-27'],
    ['Appeler Paul après-demain', 'Appeler Paul', '2026-12-26'],
    ['Courses samedi', 'Courses', '2026-12-26'],
  ])('reads the date in "%s"', (text, name, dueDate) => {
    expect(parse(text)).toMatchObject({ name, dueDate });
  });

  it.each([
    ['לקנות 2.5 קילו תפוחים'],
    ['לקנות שני כרטיסים'],
    ['לקנות אוכל לשבת'],
    ['Tag 31/2 invoice'],
    ['Read todayish news'],
  ])('leaves "%s" undated', (text) => {
    expect(parse(text)).toMatchObject({ name: text, dueDate: '' });
  });

  it.each([
    ['ישיבה מחר ב-17:00', 'ישיבה', '2026-12-25', '17:00'],
    ['ישיבה בשעה 17:30', 'ישיבה', '2026-12-24', '17:30'],
    ['Standup 9:15', 'Standup', '2026-12-25', '09:15'],
    ['Dinner at 8pm', 'Dinner', '2026-12-24', '20:00'],
    ['Midnight call 12am', 'Midnight call', '2026-12-25', '00:00'],
    ['Réunion demain à 14h30', 'Réunion', '2026-12-25', '14:30'],
  ])('reads the time in "%s", rolling a passed time to tomorrow', (text, name, dueDate, dueTime) => {
    expect(parse(text)).toMatchObject({ name, dueDate, dueTime });
  });

  it('marks high priority from a standalone exclamation mark only', () => {
    expect(parse('לשלם חשמל !')).toMatchObject({ name: 'לשלם חשמל', priority: 'high' });
    expect(parse('Say hello!')).toMatchObject({ name: 'Say hello!', priority: '' });
  });

  it('matches existing labels and reports unknown ones', () => {
    expect(parse('לתקן ברז #בית #side_project #דחוף')).toMatchObject({
      name: 'לתקן ברז', labelIds: ['l1', 'l2'], newLabels: ['דחוף'],
    });
  });

  it('keeps the words of a field the user rejected', () => {
    expect(parse('לצפות בסרט מחר', { ignore: ['date'] })).toMatchObject({ name: 'לצפות בסרט מחר', dueDate: '' });
  });

  it('returns an empty name when the line holds only a date', () => {
    expect(parse('מחר').name).toBe('');
  });
});
