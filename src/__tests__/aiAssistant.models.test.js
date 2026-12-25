// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { streamComplete } from 'modeldispatcher-browser-agent';

vi.mock('modeldispatcher-browser-agent', async (importOriginal) => ({
  ...(await importOriginal()),
  streamComplete: vi.fn(),
}));

const REPLACED = { provider: 'gemini', from: 'gemini-old', to: 'gemini-new' };

describe('streamChat when the saved model was retired', () => {
  beforeEach(() => {
    vi.resetModules();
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
      ({ loadSavedAIConfig }) => loadSavedAIConfig().providers[0].model,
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
    const assistant = await import('../services/aiAssistant');
    assistant.loadAIConfigFromStorage();
    const onModelReplaced = vi.fn();

    await assistant.streamChat([{ role: 'user', content: 'hi' }], '', () => {}, { onModelReplaced });

    expect(savedModel(assistant)).toBe('gemini-new');
    expect(onModelReplaced).toHaveBeenCalledWith(REPLACED);
  });
});

describe('unlockAIConfig', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    localStorage.clear();
  });
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['moves the older separate fields into the saved settings', { aiProvider: 'groq', aiApiKey: 'k', aiModel: 'm' }, [{ provider: 'groq', model: 'm', apiKeys: ['k'] }]],
    ['prefers the saved settings over leftover older fields', {
      aiApiKey: 'old', aiConfig: JSON.stringify({ providers: [{ provider: 'openai', model: 'o', apiKeys: ['new'] }] }),
    }, [{ provider: 'openai', model: 'o', apiKeys: ['new'] }]],
    ['reports nothing set up when nothing is saved', {}, []],
  ])('%s', async (_name, stored, providers) => {
    Object.entries(stored).forEach(([name, value]) => localStorage.setItem(name, value));
    const { unlockAIConfig, loadSavedAIConfig, isAIReady } = await import('../services/aiAssistant');

    await unlockAIConfig();

    expect([loadSavedAIConfig().providers, isAIReady(), localStorage.getItem('aiApiKey')])
      .toEqual([providers, providers.length > 0, null]);
  });
});
