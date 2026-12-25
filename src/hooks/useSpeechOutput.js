import { useCallback, useEffect } from 'react';
import { findVoice, toSpeechLocale, toSpokenChunks } from '../utils/speech';

/** Reads assistant replies aloud with the device's own voices. */
export function useSpeechOutput(language) {
  const supported = Boolean(window.speechSynthesis && window.SpeechSynthesisUtterance);
  const locale = toSpeechLocale(language);

  const stop = useCallback(() => window.speechSynthesis?.cancel(), []);

  /** False when the device lists its voices and none of them speaks this language. */
  const hasVoice = useCallback(() => {
    const voices = window.speechSynthesis.getVoices();
    return voices.length === 0 || findVoice(voices, locale) !== null;
  }, [locale]);

  /** iOS allows speech only after a press, so the press that asks a question opens the way for its reply. */
  const prime = useCallback(() => {
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(''));
  }, []);

  const speak = useCallback((reply) => {
    if (!hasVoice()) return;
    const voice = findVoice(window.speechSynthesis.getVoices(), locale);
    window.speechSynthesis.cancel();
    toSpokenChunks(reply).forEach((chunk) => {
      const utterance = new SpeechSynthesisUtterance(chunk);
      utterance.lang = locale;
      if (voice) utterance.voice = voice;
      window.speechSynthesis.speak(utterance);
    });
  }, [hasVoice, locale]);

  useEffect(() => stop, [stop]);

  return { supported, hasVoice, prime, speak, stop };
}
