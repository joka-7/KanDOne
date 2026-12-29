import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import LinkedTasksDialog from '../components/LinkedTasksDialog';

const TASKS = [
  { name: 'Pay for the trip', dueDate: '2027-01-03', dueTime: '10:00', notes: '' },
  { name: 'Water', dueDate: '', dueTime: '', notes: '' },
];

function setup() {
  const onAdd = vi.fn();
  const onClose = vi.fn();
  render(<LinkedTasksDialog tasks={TASKS} lang="en" tt={(_key, fallback) => fallback} onAdd={onAdd} onClose={onClose} />);
  return { onAdd, onClose, user: userEvent.setup() };
}

describe('LinkedTasksDialog', () => {
  it('adds only what stayed ticked', async () => {
    const { onAdd, user } = setup();
    await user.click(screen.getByRole('checkbox', { name: /Water/ }));
    await user.click(screen.getByRole('button', { name: 'Add (1)' }));
    expect(onAdd).toHaveBeenCalledExactlyOnceWith([TASKS[0]]);
  });

  it('has nothing to add when nothing is ticked', async () => {
    const { user } = setup();
    for (const box of screen.getAllByRole('checkbox')) await user.click(box);
    expect(screen.getByRole('button', { name: 'Add (0)' }).disabled).toBe(true);
  });

  it('closes without adding', async () => {
    const { onAdd, onClose, user } = setup();
    await user.click(screen.getByRole('button', { name: 'Not now' }));
    expect(onClose).toHaveBeenCalled();
    expect(onAdd).not.toHaveBeenCalled();
  });
});
