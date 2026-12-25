import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { toSpeechLocale } from '../utils/speech';

const ERROR_KINDS = {
  'not-allowed': 'denied',
  'service-not-allowed': 'denied',
  'audio-capture': 'noMic',
  'no-speech': 'noSpeech',
  'language-not-supported': 'language',
  network: 'network',
};

function getRecognition() {
  // Android's WebView exposes the class, but nothing answers it.
  if (Capacitor.isNativePlatform()) return null;
  return window.SpeechRecognition ?? window.webkitSpeechRecognition ?? null;
}

/**
 * Dictation through the browser's own speech recognition.
 *
 * @param {object} options
 * @param {string} options.language app language: en, he or fr
 * @param {(text: string) => void} options.onText the whole text so far, on every update
 * @returns {{ supported: boolean, listening: boolean, error: string|null,
 *   start: (existingText?: string) => void, stop: () => void, cancel: () => void }}
 *   `stop` keeps the last words still being recognised; `cancel` drops them.
 */
export function useSpeechInput({ language, onText }) {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState(null);
  const recognitionRef = useRef(null);
  const onTextRef = useRef(onText);
  useEffect(() => { onTextRef.current = onText; }, [onText]);

  const cancel = useCallback(() => {
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    setListening(false);
    recognition?.abort();
  }, []);

  const stop = useCallback(() => recognitionRef.current?.stop(), []);

  const start = useCallback((existingText = '') => {
    const Recognition = getRecognition();
    if (!Recognition || recognitionRef.current) return;
    const recognition = new Recognition();
    const isCurrent = () => recognitionRef.current === recognition;
    recognition.lang = toSpeechLocale(language);
    recognition.interimResults = true;
    // Chrome on Android repeats earlier words in continuous mode.
    recognition.continuous = !/Android/i.test(navigator.userAgent);
    recognition.onresult = ({ results }) => {
      if (!isCurrent()) return;
      const spoken = [...results].map(([best]) => best.transcript.trim()).filter(Boolean).join(' ');
      onTextRef.current([existingText.trim(), spoken].filter(Boolean).join(' '));
    };
    recognition.onerror = ({ error: code }) => {
      if (isCurrent() && code !== 'aborted') setError(ERROR_KINDS[code] ?? 'failed');
    };
    recognition.onend = () => {
      if (!isCurrent()) return;
      recognitionRef.current = null;
      setListening(false);
    };
    recognitionRef.current = recognition;
    setError(null);
    setListening(true);
    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      setListening(false);
      setError('failed');
    }
  }, [language]);

  useEffect(() => cancel, [cancel]);

  return { supported: getRecognition() !== null, listening, error, start, stop, cancel };
}
