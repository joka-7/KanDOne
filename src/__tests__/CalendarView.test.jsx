import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import CalendarView from '../components/CalendarView';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key) => key, i18n: { language: 'en' } }) }));

const event = (title, date) => ({ title, date, type: 'task' });
const month = () => screen.getByRole('heading', { level: 2 }).textContent;

describe('CalendarView', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 15, 12));
  });
  afterEach(() => vi.useRealTimers());

  it.each([
    [false, 'Previous month', 'December 2025'], [false, 'Next month', 'February 2026'],
    [true, 'Previous month', 'February 2026'], [true, 'Next month', 'December 2025'],
  ])('turns the page (right-to-left: %s, %s) to %s', (isRTL, button, expected) => {
    render(<CalendarView isRTL={isRTL} />);

    fireEvent.click(screen.getByRole('button', { name: button }));

    expect(month()).toBe(expected);
  });

  it('comes back to today and shows its empty day', () => {
    render(<CalendarView />);
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }));

    fireEvent.click(screen.getByRole('button', { name: 'calendar.today' }));

    expect([month(), Boolean(screen.queryByText('Thursday, January 15')), Boolean(screen.queryByText('calendar.noEvents'))])
      .toEqual(['January 2026', true, true]);
  });

  it('counts what does not fit in a day and opens a pressed event', () => {
    const events = ['A', 'B', 'C', 'D'].map((title) => event(title, '2026-01-20'));
    const onEventClick = vi.fn();
    render(<CalendarView events={[...events, event('No date', '')]} onEventClick={onEventClick} />);

    fireEvent.click(screen.getByText('B'));

    expect(onEventClick.mock.calls).toEqual([[events[1]]]);
    expect([Boolean(screen.queryByText('+1 more')), screen.queryByText('D'), screen.queryByText('No date')]).toEqual([true, null, null]);
  });
});
