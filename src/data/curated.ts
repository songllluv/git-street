import type { SnapshotRow, StreetSide } from '../types'
import { hashString } from '../lib/random'

export interface CuratedEntry {
  login: string
  side: StreetSide
  slot: number
  landmark?: boolean
}

/**
 * The street roster. Order matters: it is the order buildings are numbered in
 * the index and in the info panel. West side is on the left when walking in
 * from the entrance; east side on the right; the landmark closes the vista.
 *
 * Selection = widely known, high-star developers with a spread of primary
 * languages, plus Git City's author at the end of the street. Every other
 * snapshot row becomes a dynamically generated tower around the boulevard.
 */
export const CURATED: CuratedEntry[] = [
  // ── West side ────────────────────────────────────────────────
  { login: 'karpathy', side: -1, slot: 0 },
  { login: 'donnemartin', side: -1, slot: 1 },
  { login: 'mattpocock', side: -1, slot: 2 },
  { login: 'ruanyf', side: -1, slot: 3 },
  { login: 'sindresorhus', side: -1, slot: 4 },
  { login: 'sharkdp', side: -1, slot: 5 },
  { login: 'snailclimb', side: -1, slot: 6 },
  { login: '2dust', side: -1, slot: 7 },
  // ── East side ────────────────────────────────────────────────
  { login: 'torvalds', side: 1, slot: 0 },
  { login: 'vinta', side: 1, slot: 1 },
  { login: 'trekhleb', side: 1, slot: 2 },
  { login: 'ruvnet', side: 1, slot: 3 },
  { login: 'getify', side: 1, slot: 4 },
  { login: 'yangshun', side: 1, slot: 5 },
  { login: 'rasbt', side: 1, slot: 6 },
  { login: 'tiangolo', side: 1, slot: 7 },
  // ── Landmark ─────────────────────────────────────────────────
  { login: 'srizzon', side: 0, slot: 0, landmark: true },
]

export const SNAPSHOT_URL =
  'https://kxuhnbmureteruqbiubi.supabase.co/storage/v1/object/public/city-data/city-v2.json'

export const LANDMARK_ACCENT = '#c8ff3d'

/** Neon-tuned accent per primary language (not GitHub's literal swatches). */
export const LANGUAGE_ACCENTS: Record<string, string> = {
  TypeScript: '#3f9dff',
  JavaScript: '#ffd23f',
  Python: '#2ee6c5',
  C: '#ff4fa3',
  Rust: '#ff8b3d',
  Java: '#ff5d5d',
  Kotlin: '#b388ff',
  MDX: '#8dffb5',
  'Jupyter Notebook': '#ff9f43',
  HTML: '#ff7043',
  Shell: '#9dff5c',
  Go: '#37e3ff',
  'C++': '#ff5ea8',
  Ruby: '#ff5f7a',
  Swift: '#ff9f5a',
  Vue: '#5ee6a8',
  CSS: '#5aa7ff',
  'C#': '#9b7bff',
  PHP: '#a78bfa',
  Dart: '#35d6ff',
  SCSS: '#ff6fb5',
  Svelte: '#ff5a3d',
  Astro: '#ff9a52',
  Lua: '#5c8dff',
  Scala: '#ff6b6b',
  Elixir: '#c084fc',
  Haskell: '#8f9bff',
  R: '#5b9dff',
  'Objective-C': '#4aa8ff',
  PowerShell: '#4f9dff',
  Perl: '#59c8ff',
  Clojure: '#6dd36d',
  Zig: '#ffb347',
  Nix: '#7fb8ff',
  Dockerfile: '#2ea8ff',
  Makefile: '#9eb86b',
  Assembly: '#c7a0ff',
  Groovy: '#7aa7ff',
  MATLAB: '#ff8a4c',
  Julia: '#a67cff',
  Solidity: '#a3aec4',
  TeX: '#6bd68a',
  HCL: '#b98cff',
  OCaml: '#ff9f43',
  Erlang: '#ff4f7a',
  'F#': '#4fc3ff',
  'Visual Basic .NET': '#8f7cff',
  CoffeeScript: '#c7a17a',
  Crystal: '#d8d8e8',
  WebAssembly: '#7b8cff',
  'Emacs Lisp': '#b48cff',
  'Jupyter Notebook ': '#ff9f43',
}

/** Extra neon hues picked deterministically for niche languages. */
const NICHE_ACCENTS = [
  '#ff7eb6',
  '#7ee0ff',
  '#b79bff',
  '#ffb86b',
  '#6ff2c1',
  '#ff8f8f',
  '#8fb4ff',
  '#e58cff',
  '#ffe07a',
  '#7cf5e8',
  '#ff9cd8',
  '#a6e26b',
]

export const LANGUAGE_SHORT: Record<string, string> = {
  TypeScript: 'TS',
  JavaScript: 'JS',
  Python: 'PY',
  C: 'C',
  Rust: 'RS',
  Java: 'JAVA',
  Kotlin: 'KT',
  MDX: 'MDX',
  'Jupyter Notebook': 'JUP',
  HTML: 'WEB',
  Shell: 'SH',
  'C++': 'C++',
  'C#': 'C#',
  Go: 'GO',
}

export const FALLBACK_ACCENT = '#93a4d9'

export function accentFor(language: string | null | undefined, landmark = false): string {
  if (landmark) return LANDMARK_ACCENT
  if (!language) return FALLBACK_ACCENT
  const known = LANGUAGE_ACCENTS[language]
  if (known) return known
  return NICHE_ACCENTS[hashString(language) % NICHE_ACCENTS.length]
}

export function shortForLanguage(language: string | null | undefined): string {
  if (!language) return 'DEV'
  return LANGUAGE_SHORT[language] ?? (language.replace(/[^A-Za-z+#]/g, '').slice(0, 3).toUpperCase() || 'DEV')
}

export const ACCENT_HEXES = [
  ...new Set([...Object.values(LANGUAGE_ACCENTS), ...NICHE_ACCENTS, LANDMARK_ACCENT, FALLBACK_ACCENT]),
]

export function hexToInt(hex: string): number {
  return Number.parseInt(hex.replace('#', ''), 16) >>> 0
}

export function intToHex(value: number): string {
  return `#${(value & 0xffffff).toString(16).padStart(6, '0')}`
}

/**
 * Normalises a developer's `custom_color` from the snapshot. Only true
 * `#rgb` / `#rrggbb` values are accepted; near-black swatches (e.g. #000000)
 * are nudged toward the language accent so the building stays visible.
 */
export function parseCustomColor(raw: string | null | undefined, fallback: string): string | null {
  if (!raw) return null
  let clean = raw.trim().replace(/^#/, '')
  if (clean.length === 3) clean = clean.split('').map((ch) => ch + ch).join('')
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null
  let r = Number.parseInt(clean.slice(0, 2), 16) / 255
  let g = Number.parseInt(clean.slice(2, 4), 16) / 255
  let b = Number.parseInt(clean.slice(4, 6), 16) / 255
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
  if (lum < 0.16) {
    // Keep a hint of the custom hue, but make sure it can glow and read in the UI.
    const fb = fallback.replace('#', '')
    const fr = Number.parseInt(fb.slice(0, 2), 16) / 255
    const fg = Number.parseInt(fb.slice(2, 4), 16) / 255
    const fbb = Number.parseInt(fb.slice(4, 6), 16) / 255
    r = r * 0.35 + fr * 0.65
    g = g * 0.35 + fg * 0.65
    b = b * 0.35 + fbb * 0.65
  }
  const toHex = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`
}

/** Snapshot rows we keep bundled; generated by `npm run sync`. */
export interface FallbackFile {
  source: string
  snapshotGeneratedAt: string | null
  snapshotTotalDevelopers: number | null
  syncedAt: string
  rows: Record<string, SnapshotRow>
}
