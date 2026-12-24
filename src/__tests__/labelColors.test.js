import { describe, it, expect } from 'vitest';
import { LABEL_COLOR_PALETTE, readableTextColor } from '../utils/labelColors';

describe('readableTextColor', () => {
  it.each([
    ['#000000', '#ffffff'],
    ['#ffffff', '#000000'],
    ['#64748b', '#ffffff'],
    ['#0ea5e9', '#000000'],
    ['not a colour', '#000000'],
    [undefined, '#000000'],
  ])('on %s picks %s', (background, expected) => {
    expect(readableTextColor(background)).toBe(expected);
  });

  it('avoids white text on every bright label colour', () => {
    const whiteOn = LABEL_COLOR_PALETTE.filter((color) => readableTextColor(color) === '#ffffff');
    expect(whiteOn).toEqual(['#64748b']);
  });
});
