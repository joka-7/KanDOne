import { describe, it, expect } from 'vitest';
import { findVoice, toSpeechLocale, toSpokenChunks } from '../utils/speech';

describe('toSpeechLocale', () => {
  it.each([['en', 'en-US'], ['he', 'he-IL'], ['fr', 'fr-FR'], ['xx', 'en-US']])('%s → %s', (language, locale) => {
    expect(toSpeechLocale(language)).toBe(locale);
  });
});

describe('findVoice', () => {
  it.each([
    ['the exact locale over a sibling', ['fr-CA', 'fr-FR'], 'fr-FR', 'fr-FR'],
    ['a sibling when there is no exact match', ['en-US', 'fr-CA'], 'fr-FR', 'fr-CA'],
    ['Hebrew under its former code', ['en-US', 'iw_IL'], 'he-IL', 'iw_IL'],
    ['nothing when no voice speaks the language', ['en-US'], 'he-IL', undefined],
  ])('picks %s', (_case, langs, locale, expected) => {
    expect(findVoice(langs.map((lang) => ({ lang })), locale)?.lang).toBe(expected);
  });
});

describe('toSpokenChunks', () => {
  it.each([
    ['splits sentences and lines', 'Start now. Then rest!\nDone', ['Start now.', 'Then rest!', 'Done']],
    ['drops Markdown signs', '## Plan\n- **Call** `Dana`\n* [Docs](https://x.test/a)', ['Plan', 'Call Dana', 'Docs']],
    ['never reads the suggestion block', 'Sure.\n```kandone\n[{"action":"add_task","name":"A"}]\n```', ['Sure.']],
    ['has nothing to say for an empty reply', undefined, []],
  ])('%s', (_case, reply, expected) => {
    expect(toSpokenChunks(reply)).toEqual(expected);
  });

  it('cuts a long sentence between words without losing any', () => {
    const long = Array.from({ length: 100 }, (_, i) => `word${i}`).join(' ');

    const chunks = toSpokenChunks(long);

    expect([chunks.every((chunk) => chunk.length <= 180), chunks.join(' ')]).toEqual([true, long]);
  });
});
