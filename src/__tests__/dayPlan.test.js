import { describe, it, expect } from 'vitest';
import { buildDayPlan } from '../utils/dayPlan';

const now = new Date(2026, 11, 24, 10, 0);
const task = (id, extra) => ({ id, status: 'active', dueDate: '', dueTime: '', ...extra });
const ids = (list) => list.map((t) => t.id);

describe('buildDayPlan', () => {
  it('puts each open task in the section its due date calls for', () => {
    const plan = buildDayPlan([
      task('late', { dueDate: '2026-12-20' }),
      task('missed', { dueDate: '2026-12-24', dueTime: '08:00' }),
      task('evening', { dueDate: '2026-12-24', dueTime: '20:00' }),
      task('allDay', { dueDate: '2026-12-24' }),
      task('soon', { dueDate: '2026-12-31' }),
      task('far', { dueDate: '2027-01-01' }),
      task('whenever'),
    ], { now });
    expect(Object.fromEntries(Object.entries(plan).map(([key, list]) => [key, ids(list)]))).toEqual({
      overdue: ['late', 'missed'], today: ['evening', 'allDay'], week: ['soon'], undated: ['whenever'],
    });
  });

  it('leaves out finished tasks, and on-hold ones until they have a date', () => {
    const plan = buildDayPlan([
      task('done', { status: 'completed', dueDate: '2026-12-24' }),
      task('dropped', { status: 'cancelled' }),
      task('parked', { status: 'on_hold' }),
      task('parkedDue', { status: 'on_hold', dueDate: '2026-12-24' }),
    ], { now });
    expect(ids(plan.today)).toEqual(['parkedDue']);
    expect(plan.undated).toEqual([]);
  });
});
