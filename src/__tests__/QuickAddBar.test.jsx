import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import QuickAddBar from '../components/QuickAddBar';

const tt = (_key, fallback) => fallback;

function setup() {
  const onAdd = vi.fn();
  render(<QuickAddBar labels={[{ id: 'l1', text: 'Home' }]} lang="en" tt={tt} onAdd={onAdd} />);
  return { onAdd, user: userEvent.setup(), input: screen.getByRole('textbox', { name: 'Quick add' }) };
}

describe('QuickAddBar', () => {
  it('adds the task with the details it understood and clears the line', async () => {
    const { onAdd, user, input } = setup();

    await user.type(input, 'Pay rent 17:00 #Home{Enter}');

    expect(onAdd.mock.lastCall[0]).toMatchObject({ name: 'Pay rent', dueTime: '17:00', labelIds: ['l1'] });
    expect(input.value).toBe('');
  });

  it('puts a detail back into the name when its chip is pressed', async () => {
    const { onAdd, user, input } = setup();
    await user.type(input, 'Call at 17:00');

    await user.click(screen.getByRole('button', { name: '17:00 — Keep as text' }));
    await user.click(screen.getByRole('button', { name: 'Save quick task' }));

    expect(onAdd.mock.lastCall[0]).toMatchObject({ name: 'Call at 17:00' });
    expect(onAdd.mock.lastCall[0].dueTime).toBeFalsy();
  });

  it.each([['an empty line', '{Enter}'], ['Escape', 'Half a thought{Escape}']])('adds nothing on %s', async (_case, keys) => {
    const { onAdd, user, input } = setup();

    await user.type(input, keys);

    expect([onAdd.mock.calls.length, input.value]).toEqual([0, '']);
  });
});
