import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AssistantSuggestions from '../components/AssistantSuggestions';

const ADD = { action: 'add_task', name: 'Buy milk', fields: { dueTime: '17:00', priority: 'high' }, steps: ['Find bag'] };
const UPDATE = { action: 'update_task', id: '1', name: 'Pay rent', fields: { status: 'completed' } };

function setup(props = {}) {
  const onApply = vi.fn();
  render(<AssistantSuggestions actions={[ADD, UPDATE]} applied={false} onApply={onApply} lang="en" t={(_key, fallback) => fallback} {...props} />);
  return { onApply, user: userEvent.setup() };
}

describe('AssistantSuggestions', () => {
  it('spells out everything a suggestion would write', () => {
    setup();

    expect(['17:00', 'Priority: high', '• Find bag', 'Status: completed'].map((text) => Boolean(screen.queryByText(text))))
      .toEqual([true, true, true, true]);
  });

  it('applies only what is still ticked', async () => {
    const { onApply, user } = setup();

    await user.click(screen.getByRole('checkbox', { name: /Pay rent/ }));
    await user.click(screen.getByRole('button', { name: 'Apply to my tasks' }));

    expect(onApply.mock.calls).toEqual([[[ADD]]]);
  });

  it('cannot be applied twice', async () => {
    const { onApply, user } = setup({ applied: true });

    await user.click(screen.getByRole('button', { name: 'Added to your tasks' }));

    expect(onApply).not.toHaveBeenCalled();
  });
});
