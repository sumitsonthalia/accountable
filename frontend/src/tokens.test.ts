/**
 * F-TOKENS: every colour is a token in styles.css (spec §6.2), with a light and a dark value,
 * the values match the spec, nothing else in the app sets a colour or switches on the mode,
 * and text passes contrast in both modes.
 */

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// Read from disk: Vitest empties CSS imports, `?raw` included.
const css = readFileSync(path.join(__dirname, 'styles.css'), 'utf8')

// ---------------------------------------------------------------- reading the tokens

const DARK_SELECTOR = ":root[data-theme='dark'] {"
const FIXED_LABEL = '/* The same in both modes. */'

type Mode = 'light' | 'dark'

/** The text of the `{ … }` block that starts at `from`. */
function blockAt(from: number): string {
  const open = css.indexOf('{', from)
  return css.slice(open + 1, css.indexOf('}', open))
}

/** The custom properties declared in a block, name to value. */
function declarations(block: string): Map<string, string> {
  const found = new Map<string, string>()
  for (const m of block.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g))
    found.set(m[1], m[2].replace(/\s+/g, ' ').trim())
  return found
}

const starts = {
  light: css.indexOf(':root {'),
  dark: css.indexOf(DARK_SELECTOR),
  fixed: css.indexOf(':root {', css.indexOf(FIXED_LABEL)),
}
const tokens = {
  light: declarations(blockAt(starts.light)),
  dark: declarations(blockAt(starts.dark)),
  fixed: declarations(blockAt(starts.fixed)),
}

/** A token's value in a mode, following `var(--x)` to its colour. */
function value(name: string, mode: Mode): string {
  const found = tokens[mode].get(name) ?? tokens.fixed.get(name)
  if (found === undefined) throw new Error(`No token ${name}`)
  const alias = /^var\((--[\w-]+)\)$/.exec(found)
  return (alias ? value(alias[1], mode) : found).toLowerCase()
}

/** Everything in styles.css apart from the token blocks and the comments. */
function outsideTokens(): string {
  let rest = css
  for (const start of Object.values(starts).sort((a, b) => b - a))
    rest = rest.slice(0, start) + rest.slice(css.indexOf('}', start) + 1)
  return rest.replace(/\/\*[\s\S]*?\*\//g, '')
}

// ---------------------------------------------------------------- contrast

function luminance(hex: string): number {
  const n = hex.replace('#', '')
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(n.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

// ---------------------------------------------------------------- the spec's table (§6.2)

const SPEC: Record<string, [light: string, dark: string]> = {
  '--page': ['#f0f4f5', '#04232e'],
  '--panel': ['#ffffff', '#000000'],
  '--ink': ['#073b4c', '#cdd8db'],
  '--ink-muted': ['#4e6872', '#8fa3a9'],
  '--line': ['#e1e8ea', '#1f3d47'],
  '--primary': ['#06d6a0', '#06d6a0'],
  '--primary-ink': ['#057a5b', '#06d6a0'],
  '--secondary': ['#ffc145', '#ffc145'],
  '--secondary-ink': ['#8a5a00', '#ffc145'],
  '--tertiary': ['#f78c6b', '#f78c6b'],
  '--tertiary-ink': ['#b4471f', '#f78c6b'],
  '--info': ['#118ab2', '#118ab2'],
  '--info-ink': ['#0b6a8a', '#4cb5d9'],
  '--alert': ['#ef476f', '#ef476f'],
  '--alert-ink': ['#c2234a', '#ff7a99'],
  '--neutral': ['#8fa3a9', '#8fa3a9'],
  '--neutral-ink': ['#4e6872', '#8fa3a9'],
  '--negotiation': ['#073b4c', '#cdd8db'],
  '--inverse': ['#073b4c', '#cdd8db'],
  '--inverse-ink': ['#ffffff', '#000000'],
  '--danger-fill': ['#c2234a', '#c2234a'],
  '--overlay': ['rgba(7, 59, 76, 0.32)', 'rgba(0, 0, 0, 0.6)'],
}

/** Text on a background that must pass 4.5:1: [text, background]. */
const TEXT_PAIRS: [string, string][] = [
  ...['--ink', '--ink-muted'].flatMap((ink): [string, string][] => [
    [ink, '--panel'],
    [ink, '--page'],
  ]),
  ...['primary', 'secondary', 'tertiary', 'info', 'alert', 'neutral'].flatMap(
    (c): [string, string][] => [
      [`--${c}-ink`, '--panel'],
      [`--${c}-ink`, '--page'],
      [`--${c}-ink`, `--${c}-tint`], // badges
    ],
  ),
  ['--alert-ink', '--alert-wash'], // a field with an error, an overdue follow-up
  ['--alert-ink', '--late-row'], // a late deal's close date
  ['--ink', '--negotiation-tint'], // the Negotiation badge
  ['--ink', '--row-hover'],
  ['--ink', '--hover'],
  ['--inverse-ink', '--inverse'], // current tab, tooltips, messages
  ['--inverse-muted', '--inverse'], // a message's second line
  ['--on-bright', '--primary'], // primary buttons, the current stage
  ['--on-bright', '--secondary'],
  ['--on-bright', '--tertiary'],
  ['--on-strong', '--danger-fill'], // the Delete button
  ['--on-strong', '--step-new'],
  ['--on-strong', '--step-lost'],
  ['--ink', '--info-tint'], // the search result chosen
  ['--ink-muted', '--info-tint'], // its second line
  ['--ink-muted', '--hover'], // the user menu's item under the pointer
]

/** Icons and marks that must pass 3:1 (WCAG 1.4.11): [mark, background]. */
const MARK_PAIRS: [string, string][] = [
  ['--inverse-success', '--inverse'], // a message's tick
  ['--inverse-alert', '--inverse'], // an error message's icon
  ['--check-ink', '--primary-ink'], // a ticked checkbox
  ['--focus', '--panel'], // the focus ring
  ['--focus', '--page'],
  ['--primary-ink', '--panel'], // the user menu's check on the current theme
  ['--primary-ink', '--hover'],
  ['--ink-muted', '--hover'], // the user menu's icons
]

const MODES: Mode[] = ['light', 'dark']

// ---------------------------------------------------------------- the tests

describe('colour tokens', () => {
  it('gives every colour token a dark value, and the dark block nothing else', () => {
    expect([...tokens.dark.keys()].sort()).toEqual([...tokens.light.keys()].sort())
    expect(tokens.light.size).toBeGreaterThan(40)
    for (const name of tokens.fixed.keys()) expect(tokens.light.has(name), name).toBe(false)
  })

  it('tells the browser which mode it is in, for the date picker and scrollbars', () => {
    expect(blockAt(starts.light)).toMatch(/color-scheme: light;/)
    expect(blockAt(starts.dark)).toMatch(/color-scheme: dark;/)
  })

  it.each(MODES)('has the %s values in the spec', (mode) => {
    for (const [name, [light, dark]] of Object.entries(SPEC))
      expect(value(name, mode), name).toBe(mode === 'light' ? light : dark)
  })

  it('works out each dark tint as 20% of the fill on black', () => {
    const tint = (fill: string) =>
      '#' +
      [1, 3, 5]
        .map((i) => Math.round(parseInt(fill.slice(i, i + 2), 16) * 0.2))
        .map((c) => c.toString(16).padStart(2, '0'))
        .join('')
    for (const c of ['primary', 'secondary', 'tertiary', 'info', 'alert', 'neutral', 'negotiation'])
      expect(value(`--${c}-tint`, 'dark'), c).toBe(tint(value(`--${c}`, 'dark')))
  })

  it('keeps the wordmark the same in both modes', () => {
    expect(tokens.fixed.get('--brand-mark')).toBe('#073b4c')
  })

  it('gives every stage a token, pointing at its colour', () => {
    expect(tokens.fixed.get('--stage-new')).toBe('var(--info)')
    expect(tokens.fixed.get('--stage-qualified')).toBe('var(--secondary)')
    expect(tokens.fixed.get('--stage-proposal')).toBe('var(--tertiary)')
    expect(tokens.fixed.get('--stage-negotiation')).toBe('var(--negotiation)')
    expect(tokens.fixed.get('--stage-won')).toBe('var(--primary)')
    expect(tokens.fixed.get('--stage-lost')).toBe('var(--neutral)')
  })

  it('sets no colour outside the token blocks', () => {
    const rest = outsideTokens()
    expect(rest.match(/#[0-9a-f]{3,8}\b/gi) ?? []).toEqual([])
    expect(rest.match(/\b(rgba?|hsla?)\(/gi) ?? []).toEqual([])
    expect(rest.match(/:\s*(white|black)\b/gi) ?? []).toEqual([])
  })

  it('switches modes only in the dark block', () => {
    expect(css.split(DARK_SELECTOR)).toHaveLength(2)
    expect(outsideTokens()).not.toMatch(/data-theme|prefers-color-scheme/)
  })

  it('has no colour in a component', () => {
    const files = import.meta.glob(['./**/*.{ts,tsx}', '!./**/*.test.{ts,tsx}'], {
      query: '?raw',
      import: 'default',
      eager: true,
    }) as Record<string, string>
    expect(Object.keys(files).length).toBeGreaterThan(5)
    for (const [file, text] of Object.entries(files)) {
      expect(text.match(/['"`]#[0-9a-f]{3,8}\b/gi) ?? [], file).toEqual([])
      expect(text.match(/\brgba?\(/gi) ?? [], file).toEqual([])
    }
  })
})

describe.each(MODES)('contrast in %s mode', (mode) => {
  it.each(TEXT_PAIRS)('text: %s on %s is at least 4.5:1', (text, background) => {
    expect(contrast(value(text, mode), value(background, mode))).toBeGreaterThanOrEqual(4.5)
  })

  it.each(MARK_PAIRS)('icon: %s on %s is at least 3:1', (mark, background) => {
    expect(contrast(value(mark, mode), value(background, mode))).toBeGreaterThanOrEqual(3)
  })
})
