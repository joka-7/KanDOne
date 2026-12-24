import { describe, it, expect } from 'vitest';
import {
  VIEW_IDS, getVisibleViews, moveView, parseViewPrefsPayload, sanitizeViewPrefs, toggleId,
} from '../utils/viewPrefs';

describe('sanitizeViewPrefs', () => {
  it.each([[null], ['text'], [{ theme: 'neon', viewOrder: 'board', hiddenViews: 7 }]])('falls back to defaults for %j', (raw) => {
    expect(sanitizeViewPrefs(raw)).toMatchObject({ theme: 'system', viewOrder: VIEW_IDS, hiddenViews: [], startView: 'board' });
  });

  it('drops unknown and repeated views and appends the missing ones', () => {
    const { viewOrder } = sanitizeViewPrefs({ viewOrder: ['stats', 'gone', 'stats', 'board'] });
    expect(viewOrder.slice(0, 2)).toEqual(['stats', 'board']);
    expect([...viewOrder].sort()).toEqual([...VIEW_IDS].sort());
  });

  it('never hides the list, and starts on a visible view', () => {
    const prefs = sanitizeViewPrefs({ hiddenViews: ['list', 'board'], startView: 'board' });
    expect(prefs.hiddenViews).toEqual(['board']);
    expect(prefs.startView).toBe('today');
  });

  it('ignores a choice that would hide every board column', () => {
    expect(sanitizeViewPrefs({ hiddenColumns: ['active', 'on_hold', 'completed', 'cancelled'] }).hiddenColumns).toEqual([]);
    expect(sanitizeViewPrefs({ hiddenColumns: ['cancelled'] }).hiddenColumns).toEqual(['cancelled']);
  });
});

describe('parseViewPrefsPayload', () => {
  it.each([[null], ['{broken']])('returns defaults for %j', (raw) => {
    expect(parseViewPrefsPayload(raw).theme).toBe('system');
  });
});

describe('getVisibleViews', () => {
  it('lists the views in order without the hidden ones', () => {
    expect(getVisibleViews({ viewOrder: ['stats', 'board', 'list'], hiddenViews: ['board'] })).toEqual(['stats', 'list']);
  });
});

describe('toggleId', () => {
  it('adds a missing id and removes a present one', () => {
    expect(toggleId(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggleId(['a', 'b'], 'a')).toEqual(['b']);
  });
});

describe('moveView', () => {
  it('swaps with the neighbour and stays put at the ends', () => {
    expect(moveView(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c']);
    expect(moveView(['a', 'b', 'c'], 'a', -1)).toEqual(['a', 'b', 'c']);
    expect(moveView(['a', 'b', 'c'], 'c', 1)).toEqual(['a', 'b', 'c']);
  });
});
