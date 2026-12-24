// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { loadConfig, streamComplete } from 'modeldispatcher-browser-agent';
import { loadAIConfigFromStorage, streamChat } from '../services/aiAssistant';

vi.mock('modeldispatcher-browser-agent', async (importOriginal) => ({
  ...(await importOriginal()),
  streamComplete: vi.fn(),
}));

const REPLACED = { provider: 'gemini', from: 'gemini-old', to: 'gemini-new' };

describe('streamChat when the saved model was retired', () => {
  beforeEach(() => {
    localStorage.clear();
    streamComplete.mockImplementation(async (_config, _messages, { onModelReplaced }) => {
      onModelReplaced(REPLACED);
      return 'ok';
    });
  });

  it.each([
    [
      'the shared settings',
      () => localStorage.setItem('aiConfig', JSON.stringify({
        providers: [{ provider: 'gemini', model: 'gemini-old', apiKeys: ['k'] }],
      })),
      () => loadConfig().providers[0].model,
    ],
    [
      'the older per-field settings',
      () => {
        localStorage.setItem('aiApiKey', 'k');
        localStorage.setItem('aiModel', 'gemini-old');
      },
      () => localStorage.getItem('aiModel'),
    ],
  ])('saves the new model in %s and tells the caller', async (_name, seed, savedModel) => {
    seed();
    loadAIConfigFromStorage();
    const onModelReplaced = vi.fn();

    await streamChat([{ role: 'user', content: 'hi' }], '', () => {}, { onModelReplaced });

    expect(savedModel()).toBe('gemini-new');
    expect(onModelReplaced).toHaveBeenCalledWith(REPLACED);
  });
});
