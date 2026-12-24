import { test, expect } from '@playwright/test';
import { initTasksApp, goToCalendarTab } from './helpers.js';

// The app follows the device theme, but the calendar stays light in both: its
// `.calendar-force-light` surface is pinned to white, so any text colour that
// swaps with the theme would vanish on it. These tests emulate
// `prefers-color-scheme: dark` and assert the calendar stays legible.
test.describe('Dark Mode', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await initTasksApp(page);
    await page.goto('/');
    await page.getByRole('heading', { name: 'KanDOne', exact: true }).waitFor();
  });

  test('keeps the calendar grid light and legible when the OS prefers dark mode', async ({ page }) => {
    await goToCalendarTab(page);

    const monthTitle = page.locator('.calendar-month-title');
    await expect(monthTitle).toBeVisible();

    const colors = await monthTitle.evaluate((el) => {
      const wrapper = el.closest('.calendar-force-light');
      return {
        wrapperBg: getComputedStyle(wrapper).backgroundColor,
        titleColor: getComputedStyle(el).color,
      };
    });

    expect(colors.wrapperBg).toBe('rgb(255, 255, 255)');
    expect(colors.titleColor).toBe('rgb(17, 24, 39)');
  });

  test('keeps the day detail panel text dark (not white-on-white) when a day is selected', async ({ page }) => {
    await goToCalendarTab(page);
    await page.getByRole('button', { name: 'Today' }).click();

    // This heading previously carried `dark:text-white`, which under a real
    // OS dark-mode preference rendered white text on the still-forced-white
    // panel background — effectively invisible.
    const dayHeading = page.locator('.calendar-force-light span.font-medium.text-sm');
    await expect(dayHeading).toBeVisible();
    const color = await dayHeading.evaluate((el) => getComputedStyle(el).color);
    expect(color).not.toBe('rgb(255, 255, 255)');
  });
});
