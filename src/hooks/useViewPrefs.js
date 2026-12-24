import { useCallback, useEffect, useState } from 'react';
import { VIEW_PREFS_KEY } from '../storageKeys';
import { parseViewPrefsPayload, sanitizeViewPrefs } from '../utils/viewPrefs';

const DARK_QUERY = '(prefers-color-scheme: dark)';

/** Put the chosen theme on <html>; "system" follows the device, live. */
function useTheme(theme) {
  useEffect(() => {
    const media = window.matchMedia?.(DARK_QUERY);
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && Boolean(media?.matches));
      document.documentElement.classList.toggle('dark', dark);
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#064e3b' : '#059669');
    };
    apply();
    if (theme !== 'system') return undefined;
    media?.addEventListener('change', apply);
    return () => media?.removeEventListener('change', apply);
  }, [theme]);
}

/** This device's display preferences, saved on every change. */
export function useViewPrefs() {
  const [prefs, setPrefs] = useState(() => parseViewPrefsPayload(localStorage.getItem(VIEW_PREFS_KEY)));
  useTheme(prefs.theme);

  useEffect(() => {
    try {
      localStorage.setItem(VIEW_PREFS_KEY, JSON.stringify(prefs));
    } catch (e) {
      console.error('Failed to save display preferences', e);
    }
  }, [prefs]);

  const updatePrefs = useCallback((patch) => {
    setPrefs((current) => sanitizeViewPrefs({ ...current, ...patch }));
  }, []);

  return [prefs, updatePrefs];
}
