import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useSpeechOutput } from '../hooks/useSpeechOutput';

const HEBREW = { lang: 'he-IL' };
let synth;

const setup = (voices) => {
  synth.getVoices = () => voices;
  return renderHook(() => useSpeechOutput('he'));
};

describe('useSpeechOutput', () => {
  beforeEach(() => {
    synth = { speak: vi.fn(), cancel: vi.fn() };
    vi.stubGlobal('speechSynthesis', synth);
    vi.stubGlobal('SpeechSynthesisUtterance', class { constructor(text) { this.text = text; } });
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ['with a matching voice', [{ lang: 'en-US' }, HEBREW], true, [{ text: 'א.', lang: 'he-IL', voice: HEBREW }, { text: 'ב.', lang: 'he-IL', voice: HEBREW }]],
    ['before the device has listed its voices', [], true, [{ text: 'א.', lang: 'he-IL' }, { text: 'ב.', lang: 'he-IL' }]],
    ['not at all without a voice for the language', [{ lang: 'en-US' }], false, []],
  ])('reads a reply %s', (_case, voices, hasVoice, spoken) => {
    const { result } = setup(voices);

    result.current.speak('א. ב.');

    expect([result.current.hasVoice(), synth.speak.mock.calls.map(([utterance]) => ({ ...utterance }))]).toEqual([hasVoice, spoken]);
  });

  it('goes quiet when the chat closes', () => {
    const { unmount } = setup([HEBREW]);

    unmount();

    expect(synth.cancel).toHaveBeenCalled();
  });

  it('is not offered where the browser cannot speak', () => {
    vi.stubGlobal('speechSynthesis', undefined);

    expect(renderHook(() => useSpeechOutput('he')).result.current.supported).toBe(false);
  });
});
