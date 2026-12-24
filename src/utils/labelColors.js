export const LABEL_COLOR_PALETTE = [
  '#ef4444', '#f97316', '#f59e0b', '#eab308', '#84cc16', '#22c55e',
  '#10b981', '#14b8a6', '#06b6d4', '#0ea5e9', '#3b82f6', '#6366f1',
  '#8b5cf6', '#a855f7', '#d946ef', '#ec4899', '#f43f5e', '#64748b',
];

/**
 * Background tints for board/list cards. The empty string means "none"
 * (the default white card). Colors are saturated enough to be clearly
 * visible on a white/slate background while keeping dark text readable.
 */
export const CARD_COLOR_PALETTE = [
  '',
  '#fca5a5', '#fdba74', '#fcd34d', '#fde047', '#bef264', '#86efac',
  '#6ee7b7', '#5eead4', '#67e8f9', '#7dd3fc', '#93c5fd', '#a5b4fc',
  '#c4b5fd', '#d8b4fe', '#f0abfc', '#f9a8d4', '#fda4af', '#cbd5e1',
];

/** WCAG relative luminance of a #rrggbb colour, or null when it is not one. */
function relativeLuminance(hex) {
  const channels = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex ?? ''));
  if (!channels) return null;
  const [r, g, b] = channels.slice(1).map((part) => {
    const value = parseInt(part, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Black or white, whichever contrasts more. One of the two always reaches AA (4.5:1). */
export function readableTextColor(hex) {
  const luminance = relativeLuminance(hex);
  if (luminance === null) return '#000000';
  const onWhite = 1.05 / (luminance + 0.05);
  const onBlack = (luminance + 0.05) / 0.05;
  return onWhite >= onBlack ? '#ffffff' : '#000000';
}
