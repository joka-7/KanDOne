import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useViewPrefs } from '../hooks/useViewPrefs';

const isDark = () => document.documentElement.classList.contains('dark');

describe('useViewPrefs', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  it('keeps a change for the next visit', () => {
    const first = renderHook(() => useViewPrefs());
    act(() => first.result.current[1]({ speakReplies: true, compactCards: true }));
    first.unmount();

    const [prefs] = renderHook(() => useViewPrefs()).result.current;

    expect([prefs.speakReplies, prefs.compactCards]).toEqual([true, true]);
  });

  it('follows the chosen theme, and the device while set to system', () => {
    let deviceChanged;
    const media = { matches: false, addEventListener: (_type, listener) => { deviceChanged = listener; }, removeEventListener: vi.fn() };
    vi.stubGlobal('matchMedia', () => media);
    const { result } = renderHook(() => useViewPrefs());
    const start = isDark();

    media.matches = true;
    act(() => deviceChanged());
    const afterDeviceChange = isDark();
    act(() => result.current[1]({ theme: 'light' }));

    expect([start, afterDeviceChange, isDark()]).toEqual([false, true, false]);
    expect(media.removeEventListener).toHaveBeenCalled();
  });
});
