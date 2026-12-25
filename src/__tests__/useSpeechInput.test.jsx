import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { Capacitor } from '@capacitor/core';
import { useSpeechInput } from '../hooks/useSpeechInput';

let recognition;
class FakeRecognition {
  constructor() { recognition = this; }
  start = vi.fn();
  stop = vi.fn();
  abort = vi.fn();
}

const hear = (...phrases) => act(() => recognition.onresult({ results: phrases.map((transcript) => [{ transcript }]) }));

function setup() {
  const onText = vi.fn();
  const view = renderHook(() => useSpeechInput({ language: 'he', onText }));
  return { onText, ...view };
}

describe('useSpeechInput', () => {
  beforeEach(() => vi.stubGlobal('webkitSpeechRecognition', FakeRecognition));
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('adds what it hears after the text already typed, in the app language', () => {
    const { result, onText } = setup();

    act(() => result.current.start('Buy '));
    hear('milk', ' and bread');

    expect([recognition.lang, onText.mock.lastCall, result.current.listening]).toEqual(['he-IL', ['Buy milk and bread'], true]);
  });

  it('keeps the last words after stop and ends when the browser does', () => {
    const { result, onText } = setup();
    act(() => result.current.start());

    act(() => result.current.stop());
    hear('last words');
    act(() => recognition.onend());

    expect([onText.mock.lastCall, result.current.listening]).toEqual([['last words'], false]);
  });

  it.each([
    ['cancel', ({ result }) => act(() => result.current.cancel())],
    ['closing the chat', ({ unmount }) => unmount()],
  ])('drops late words after %s', (_case, end) => {
    const view = setup();
    act(() => view.result.current.start());

    end(view);
    hear('too late');

    expect([recognition.abort.mock.calls.length, view.onText.mock.calls.length]).toEqual([1, 0]);
  });

  it.each([
    ['not-allowed', 'denied'], ['service-not-allowed', 'denied'], ['audio-capture', 'noMic'], ['no-speech', 'noSpeech'],
    ['language-not-supported', 'language'], ['network', 'network'], ['something-new', 'failed'], ['aborted', null],
  ])('reports %s as %s', (code, expected) => {
    const { result } = setup();
    act(() => result.current.start());

    act(() => { recognition.onerror({ error: code }); recognition.onend(); });

    expect([result.current.error, result.current.listening]).toEqual([expected, false]);
  });

  it.each([
    ['a browser without recognition', () => vi.stubGlobal('webkitSpeechRecognition', undefined)],
    ['the Android app', () => vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true)],
  ])('is not offered in %s', (_case, arrange) => {
    arrange();

    expect(setup().result.current.supported).toBe(false);
  });
});
