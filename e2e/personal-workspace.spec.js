import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { initTasksApp, initMockAI, mockGeminiChatStream, goToBoardTab } from './helpers.js';

const TASKS_KEY = 'jobTrackerAppV2Data_tasks';

async function openApp(page) {
  await page.goto('/');
  await page.getByRole('heading', { name: 'KanDOne', exact: true }).waitFor();
}

const localDay = (offset = 0) => {
  const day = new Date();
  day.setDate(day.getDate() + offset);
  return [day.getFullYear(), day.getMonth() + 1, day.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
};

/** Seed once, so a reload inside the test keeps what the app saved. */
async function seedTasks(page, tasks) {
  await page.addInitScript(([key, rows]) => {
    if (localStorage.getItem(key)) return;
    localStorage.setItem('hasCompletedOnboarding_tasks', '1');
    localStorage.setItem(key, JSON.stringify(rows));
  }, [TASKS_KEY, tasks]);
}

const storedTasks = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '[]'), TASKS_KEY);
const task = (id, name, extra = {}) => ({ id, name, status: 'active', steps: [], ...extra });

async function expectNoSeriousA11yViolations(page) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const serious = violations.filter(({ impact }) => impact === 'critical' || impact === 'serious');
  expect(serious.map(({ id, nodes }) => ({ id, nodes: nodes.map((n) => [n.html, n.failureSummary]) }))).toEqual([]);
}

test.describe('Quick add and My Day', () => {
  test('a typed line becomes a task with its date and time', async ({ page }) => {
    await seedTasks(page, []);
    await openApp(page);

    await page.getByLabel('Quick add', { exact: true }).fill('Pay rent tomorrow 17:00');
    await page.keyboard.press('Enter');

    await expect(page.getByTestId('board-task-card').filter({ hasText: 'Pay rent' })).toBeVisible();
    await expect.poll(() => storedTasks(page)).toMatchObject([{ name: 'Pay rent', dueDate: localDay(1), dueTime: '17:00' }]);
  });

  test('completing and postponing from My Day updates the tasks', async ({ page }) => {
    await seedTasks(page, [
      task('a', 'Late thing', { dueDate: localDay(-1) }),
      task('b', 'Due now', { dueDate: localDay(0) }),
    ]);
    await openApp(page);
    await page.getByRole('button', { name: 'My Day' }).click();
    await expect(page.getByText('To do today: 2')).toBeVisible();

    await page.getByRole('button', { name: /Mark done.*Late thing/ }).click();
    await page.getByRole('button', { name: /Tomorrow/ }).click();

    await expect(page.getByText('Nothing due today.')).toBeVisible();
    await expect.poll(() => storedTasks(page)).toMatchObject([{ status: 'completed' }, { dueDate: localDay(1) }]);
  });
});

test.describe('Display settings', () => {
  test('hidden screens, theme and start screen survive a reload', async ({ page }) => {
    await seedTasks(page, [task('a', 'Anything')]);
    await openApp(page);

    await page.getByRole('button', { name: 'Make it yours' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByText('Dark', { exact: true }).click();
    await dialog.getByRole('checkbox', { name: 'Timeline' }).uncheck();
    await dialog.getByLabel('Open the app on').selectOption('today');
    await page.keyboard.press('Escape');
    await page.reload();

    await expect(page.locator('html')).toHaveClass(/dark/);
    await expect(page.getByRole('button', { name: 'My Day', exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('button', { name: 'Timeline' })).toHaveCount(0);
  });

  for (const colorScheme of ['light', 'dark']) {
    test(`every main surface passes axe in the ${colorScheme} theme`, async ({ page }) => {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await seedTasks(page, [
        task('a', 'Late thing', { dueDate: localDay(-1), priority: 'high' }),
        task('b', 'Due now', { dueDate: localDay(0), steps: [{ id: 's', title: 'Step', status: 'done' }] }),
        task('c', 'Finished', { status: 'completed' }),
        task('d', 'Waiting', { status: 'on_hold', priority: 'low' }),
      ]);
      await openApp(page);

      for (const name of ['Status Board', 'My Day', 'List & Edit', 'Priority', 'By Type', 'Timeline', 'Statistics']) {
        await page.getByRole('button', { name, exact: true }).click();
        await page.waitForTimeout(250);
        await test.step(name, () => expectNoSeriousA11yViolations(page));
      }
      await page.getByRole('button', { name: 'Make it yours' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await test.step('settings', () => expectNoSeriousA11yViolations(page));
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: /Add Task/i }).click();
      await page.getByRole('button', { name: /^More options/ }).click();
      await page.waitForTimeout(250);
      await test.step('form', () => expectNoSeriousA11yViolations(page));
    });
  }
});

test.describe('Phone layout', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('the bottom bar switches screens and its menu opens the rest', async ({ page }) => {
    await seedTasks(page, [task('a', 'Anything')]);
    await openApp(page);
    const nav = page.getByRole('navigation', { name: 'Screens' });

    await nav.getByRole('button', { name: 'My Day' }).click();
    await expect(nav.getByRole('button', { name: 'My Day' })).toHaveAttribute('aria-current', 'page');

    await nav.getByRole('button', { name: /More/ }).click();
    await page.getByTestId('mobile-menu').getByRole('button', { name: 'Make it yours' }).click();
    await expect(page.getByRole('dialog', { name: 'Make it yours' })).toBeVisible();

    await page.goBack();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(nav.getByRole('button', { name: 'My Day' })).toHaveAttribute('aria-current', 'page');

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test.describe('Assistant proposals', () => {
  test('nothing changes until the user applies a proposal, and undo takes it back', async ({ page }) => {
    const reply = 'Here is a start.\n```kandone\n[{"action":"add_task","name":"Book dentist","dueDate":"2030-01-05"}]\n```';
    await mockGeminiChatStream(page, reply);
    await initTasksApp(page);
    await initMockAI(page);
    await openApp(page);

    await page.getByRole('button', { name: 'Task Coach' }).click();
    await page.getByTestId('chat-input').fill('I need a dentist');
    await page.getByTestId('chat-input').press('Enter');

    const apply = page.getByRole('button', { name: 'Apply to my tasks' });
    await expect(apply).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('add_task')).toHaveCount(0);
    expect(await storedTasks(page)).toEqual([]);

    await apply.click();
    await expect.poll(async () => (await storedTasks(page)).map(({ name }) => name)).toEqual(['Book dentist']);

    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => storedTasks(page)).toEqual([]);
    await page.keyboard.press('Escape');
    await goToBoardTab(page);
    await expect(page.getByText('Book dentist')).toHaveCount(0);
  });
});
