import colors from 'tailwindcss/colors'
import plugin from 'tailwindcss/plugin'

/**
 * Dark theme by swapping palette values, not by adding `dark:` twins to every
 * class: neutrals and pale tints resolve to CSS variables that `.dark` redefines.
 * `.theme-light` puts the light values back inside surfaces that keep their own
 * colour in both themes (the green header, cards with a picked colour, the calendar).
 *
 * Only the ends of the scale swap. Saturated backgrounds (500+), `text-white` and
 * the 950 ink used on coloured effort chips read the same in both themes.
 */
const NEUTRALS = ['gray', 'slate', 'stone']
const HUES = [
  'red', 'orange', 'amber', 'yellow', 'green', 'emerald', 'teal', 'cyan',
  'sky', 'blue', 'indigo', 'violet', 'purple', 'pink',
]

const DARK_SURFACE = '#111827'

/** light shade → dark shade, per CSS property */
const NEUTRAL_SWAPS = {
  bg: { 50: 900, 100: 800, 200: 700, 300: 600 },
  text: { 300: 600, 400: 400, 500: 400, 600: 300, 700: 200, 800: 100, 900: 50 },
  border: { 50: 800, 100: 800, 200: 700, 300: 600, 400: 500 },
}
const HUE_SWAPS = {
  bg: { 50: 950, 100: 900, 200: 800 },
  text: { 500: 400, 600: 400, 700: 300, 800: 200, 900: 100 },
  border: { 50: 900, 100: 900, 200: 800, 300: 700 },
}

/** Tailwind's lighter inks fall under 4.5:1 on white, so in light they map one or two steps darker. */
const LIGHT_INK = { neutral: { 400: 500, 500: 600 }, hue: { 500: 700, 600: 700 } }

const toRgb = (hex) => hex.slice(1).match(/../g).map((part) => parseInt(part, 16)).join(' ')

const light = { '--bg-white': toRgb('#ffffff') }
const dark = { '--bg-white': toRgb(DARK_SURFACE) }
const themed = { bg: { white: 'rgb(var(--bg-white) / <alpha-value>)' }, text: {}, border: {} }

for (const [names, swaps, inks] of [[NEUTRALS, NEUTRAL_SWAPS, LIGHT_INK.neutral], [HUES, HUE_SWAPS, LIGHT_INK.hue]]) {
  for (const name of names) {
    for (const [property, shades] of Object.entries(swaps)) {
      themed[property][name] = {}
      for (const [from, to] of Object.entries(shades)) {
        const variable = `--${property}-${name}-${from}`
        const lightShade = property === 'text' ? inks[from] ?? from : from
        light[variable] = toRgb(colors[name][lightShade])
        dark[variable] = toRgb(colors[name][to])
        themed[property][name][from] = `rgb(var(${variable}) / <alpha-value>)`
      }
    }
  }
}
// The page itself sits a step below the cards.
dark['--bg-slate-50'] = toRgb('#030712')

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      backgroundColor: themed.bg,
      textColor: themed.text,
      borderColor: themed.border,
      ringOffsetColor: { DEFAULT: 'rgb(var(--bg-white))' },
    },
  },
  plugins: [
    plugin(({ addBase }) => {
      addBase({ ':root, .theme-light': light, '.dark': dark, '.dark .theme-light': light })
    }),
  ],
}
