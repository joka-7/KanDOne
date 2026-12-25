import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DisplaySettings from '../components/DisplaySettings';
import { DEFAULT_VIEW_PREFS, VIEW_IDS } from '../utils/viewPrefs';

const translate = (_key, fallback) => fallback;
const viewLabels = Object.fromEntries(VIEW_IDS.map((id) => [id, `view-${id}`]));

function setup(props = {}) {
  const handlers = { onChange: vi.fn(), onClose: vi.fn(), onSignOut: vi.fn(), onDeleteSyncedData: vi.fn() };
  render(<DisplaySettings prefs={DEFAULT_VIEW_PREFS} viewLabels={viewLabels} t={translate} tt={translate} {...handlers} {...props} />);
  return { ...handlers, user: userEvent.setup() };
}

describe('DisplaySettings', () => {
  it.each([
    ['theme', () => screen.getByRole('button', { name: 'dark' }), { theme: 'dark' }],
    ['hidden screens', () => screen.getByRole('checkbox', { name: 'view-calendar' }), { hiddenViews: ['calendar'] }],
    ['screen order', () => screen.getByRole('button', { name: 'Move down: view-board' }), { viewOrder: ['today', 'board', ...VIEW_IDS.slice(2)] }],
    ['hidden columns', () => screen.getByRole('checkbox', { name: 'Show column: on_hold' }), { hiddenColumns: ['on_hold'] }],
    ['card size', () => screen.getByRole('checkbox', { name: /Small cards/ }), { compactCards: true }],
    ['what the assistant sees', () => screen.getByRole('checkbox', { name: /Let the assistant see/ }), { assistantSeesTasks: false }],
  ])('changes only the %s', async (_name, control, patch) => {
    const { user, onChange } = setup();

    await user.click(control());

    expect(onChange.mock.calls).toEqual([[patch]]);
  });

  it('offers only visible screens to start on', async () => {
    const { user, onChange } = setup({ prefs: { ...DEFAULT_VIEW_PREFS, hiddenViews: ['stats'] } });

    await user.selectOptions(screen.getByRole('combobox'), 'today');

    expect(onChange).toHaveBeenCalledWith({ startView: 'today' });
    expect(screen.queryByRole('option', { name: 'view-stats' })).toBeNull();
  });

  it('does not let the list, or the last visible column, be hidden', () => {
    setup({ prefs: { ...DEFAULT_VIEW_PREFS, hiddenColumns: ['on_hold', 'completed', 'cancelled'] } });

    expect(['view-list', 'Show column: active'].map((name) => screen.getByRole('checkbox', { name }).disabled)).toEqual([true, true]);
  });

  it('shows the Drive account actions only when connected', async () => {
    const { user, onSignOut, onDeleteSyncedData } = setup({ user: { email: 'user@example.com' } });

    await user.click(screen.getByRole('button', { name: 'Disconnect this device' }));
    await user.click(screen.getByRole('button', { name: /Delete synced data/ }));

    expect([onSignOut.mock.calls.length, onDeleteSyncedData.mock.calls.length]).toEqual([1, 1]);
  });
});
