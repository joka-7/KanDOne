import { parseAssistantReply } from './assistantActions';

const SPEECH_LOCALES = { en: 'en-US', he: 'he-IL', fr: 'fr-FR' };

/** Chrome silently stops long utterances after about 15 seconds, so replies are read in pieces. */
const MAX_CHUNK_LENGTH = 180;

export const toSpeechLocale = (language) => SPEECH_LOCALES[language] ?? SPEECH_LOCALES.en;

/** Older Android voices still report Hebrew by its former code, `iw`. */
const baseLanguage = (locale) => locale.toLowerCase().split(/[-_]/)[0].replace(/^iw$/, 'he');

export function findVoice(voices, locale) {
  const matching = voices.filter((voice) => baseLanguage(voice.lang) === baseLanguage(locale));
  return matching.find((voice) => voice.lang.replace('_', '-') === locale) ?? matching[0] ?? null;
}

function splitLongText(text) {
  return text.split(/\s+/).reduce((chunks, word) => {
    const last = chunks.at(-1);
    if (last !== undefined && last.length + word.length < MAX_CHUNK_LENGTH) {
      return [...chunks.slice(0, -1), `${last} ${word}`];
    }
    return [...chunks, word];
  }, []);
}

/** An assistant reply as sentences to read aloud: no suggestion block, no Markdown signs. */
export function toSpokenChunks(reply) {
  return parseAssistantReply(reply).text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^\s*(#{1,6}|[-*+])\s+/gm, '')
    .replace(/[*`]+/g, '')
    .split(/\n+|(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean)
    .flatMap((sentence) => (sentence.length > MAX_CHUNK_LENGTH ? splitLongText(sentence) : [sentence]));
}
