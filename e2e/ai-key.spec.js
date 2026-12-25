import { test, expect } from '@playwright/test';
import { mockGeminiChatStream } from './helpers.js';

const API_KEY = 'e2e-readable-key';

/** Everything a copy of this browser's storage would give away. */
const dumpStorage = (page) => page.evaluate(async () => {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('kandone-keys');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const key = await new Promise((resolve) => {
    const request = db.transaction('keys').objectStore('keys').get('ai-config');
    request.onsuccess = () => resolve(request.result);
  });
  db.close();
  return { local: JSON.stringify({ ...localStorage }), keyCanBeExported: key.extractable };
});

test.describe('Saved AI key', () => {
  test('is encrypted on first use and still works after a reload', async ({ page }) => {
    await mockGeminiChatStream(page, 'Still here.');
    await page.goto('/');
    await page.evaluate((key) => {
      localStorage.setItem('hasCompletedOnboarding_tasks', '1');
      localStorage.setItem('aiConfig', JSON.stringify({
        providers: [{ provider: 'gemini', model: 'gemini-e2e', apiKeys: [key] }],
      }));
    }, API_KEY);
    await page.reload();

    await page.getByTitle(/Task Coach/i).click();
    await expect(page.getByTestId('chat-input')).toBeVisible();
    const { local, keyCanBeExported } = await dumpStorage(page);
    await page.reload();
    await page.getByTitle(/Task Coach/i).click();
    const request = page.waitForRequest(/generativelanguage/);
    await page.getByTestId('chat-input').fill('Hello');
    await page.getByTestId('chat-input').press('Enter');

    expect((await request).headers()['x-goog-api-key']).toBe(API_KEY);
    await expect(page.getByText('Still here.')).toBeVisible();
    expect([local.includes(API_KEY), keyCanBeExported]).toEqual([false, false]);
  });
});
