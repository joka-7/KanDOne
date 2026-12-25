import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import TodayView from '../components/TodayView';

const tt = (_key, fallback) => fallback;
const t = (_key, { count, defaultValue }) => defaultValue.replace('{{count}}', count);
const task = (id, dueDate) => ({ id, name: `Task ${id}`, dueDate, status: 'active', steps: [] });
const TASKS = [task('late', '2026-03-09'), task('now', '2026-03-10'), task('soon', '2026-03-12'), task('someday', '')];

function setup(tasks = TASKS) {
  const handlers = { onOpenTask: vi.fn(), onComplete: vi.fn(), onPostpone: vi.fn(), onPlanWithAI: vi.fn() };
  render(<TodayView tasks={tasks} labels={[]} lang="en" t={t} tt={tt} {...handlers} />);
  return handlers;
}
const section = (name) => within(screen.getByRole('region', { name }));

describe('TodayView', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 2, 10, 12));
  });
  afterEach(() => vi.useRealTimers());

  it.each([
    ['Overdue', 'Task late'], ['Today', 'Task now'], ['Next 7 days', 'Task soon'], ['No date', 'Task someday'],
  ])('lists under %s only %s', (name, expected) => {
    setup();

    expect(section(name).getAllByText(/^Task /).map((row) => row.textContent)).toEqual([expected]);
  });

  it.each([
    ['Overdue', 'Tomorrow', ['late', 1]], ['No date', 'Do today', ['someday', 0]],
  ])('moves a task from %s with "%s"', (name, button, expected) => {
    const { onPostpone } = setup();

    fireEvent.click(section(name).getByRole('button', { name: button }));

    expect(onPostpone.mock.calls).toEqual([expected]);
  });

  it('opens a task and asks the assistant to plan', () => {
    const { onOpenTask, onPlanWithAI } = setup();

    fireEvent.click(screen.getByText('Task now'));
    fireEvent.click(screen.getByRole('button', { name: 'Plan my day' }));

    expect([onOpenTask.mock.calls, onPlanWithAI.mock.calls.length]).toEqual([[['now']], 1]);
  });

  it('says so when there is nothing to do', () => {
    setup([]);

    expect(screen.getByText(/All clear/)).toBeTruthy();
  });
});
