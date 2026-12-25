import { test, expect } from '@playwright/test';
import { initTasksApp, initMockAI, mockGeminiChatStream } from './helpers.js';

/** The test browser has no speech service, so the page gets a scripted one. */
const fakeSpeech = () => {
  window.spoken = [];
  Object.defineProperty(window, 'speechSynthesis', {
    value: { getVoices: () => [{ lang: 'en-US' }], cancel: () => {}, speak: ({ text }) => window.spoken.push(text) },
  });
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  window.SpeechRecognition = class {
    start() { setTimeout(() => this.onresult({ results: [[{ transcript: 'plan my week' }]] })); }
    stop() { this.onend(); }
    abort() {}
  };
};

test('dictates a message, waits for Send, and reads the reply aloud', async ({ page }) => {
  await page.addInitScript(fakeSpeech);
  await mockGeminiChatStream(page, 'Start with **one** task.');
  await initTasksApp(page);
  await initMockAI(page);
  await page.goto('/');
  await page.getByTitle(/Task Coach/i).click();

  await page.getByRole('button', { name: 'Read replies aloud' }).click();
  await page.getByRole('button', { name: 'Speak instead of typing' }).click();
  await expect(page.getByTestId('chat-input')).toHaveValue('plan my week');
  await expect(page.getByText(/Listening…/)).toBeVisible();
  await page.getByRole('button', { name: 'Speak instead of typing' }).click();
  await expect(page.getByText(/Listening…/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Send' }).click();

  await expect.poll(() => page.evaluate(() => window.spoken.filter(Boolean))).toEqual(['Start with one task.']);
});
