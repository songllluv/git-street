export type StreetSide = -1 | 0 | 1

export type DeveloperKind = 'curated' | 'generated'

/** The fixed address a developer owns in Git City's native city layout. */
export interface NativeLot {
  x: number
  z: number
  w: number
  d: number
  downtown: boolean
}

export interface Developer {
  id: number
  /** 1-based building number across the whole city (curated 1–17, generated 18+) */
  number: number
  login: string
  name: string
  stars: number
  repos: number
  contributions: number
  followers: number
  language: string
  activeDays: number
  languageDiversity: number
  achievements: number
  side: StreetSide
  slot: number
  landmark: boolean
  /** world position */
  x: number
  z: number
  width: number
  height: number
  depth: number
  seed: number
  accent: string
  accentSoft: string
  shortLang: string
  sideLabel: string
  /** curated = handcrafted street frontage, generated = derived from the full snapshot */
  kind: DeveloperKind
  /** global star rank across every developer in the city */
  rank: number
  composite: number
  contributionsTotal: number
  nativeLot: NativeLot | null
  regionEn: string
  customColor: boolean
}

export interface SnapshotMeta {
  generatedAt: string | null
  totalDevelopers: number
  totalContributions?: number
  source: 'live' | 'fallback'
  syncedAt: string
}

export interface LanguageStat {
  language: string
  count: number
  accent: string
}

/** One 128 m × 128 m spatial bucket of generated buildings. */
export interface CityChunk {
  key: string
  ix: number
  iz: number
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  /** generated indices (0 … generatedCount-1) inside this bucket */
  indices: Int32Array
}

/**
 * Compact, render-ready model of every non-curated snapshot row. The rows are
 * ordered by stars desc → contributions_total desc → login asc and placed on a
 * dense block grid around the street. Typed arrays keep 95k buildings cheap;
 * `Developer` objects are materialised lazily by `resolveDeveloper`.
 */
export interface CityModel {
  /** curated buildings in front (17) + generated buildings */
  total: number
  curatedCount: number
  /** global id of generated index 0 (same as curatedCount) */
  generatedBase: number
  generatedCount: number

  // ── placement & render attributes (length = generatedCount) ───────────────
  x: Float32Array
  z: Float32Array
  w: Float32Array
  h: Float32Array
  d: Float32Array
  seed: Uint32Array
  lit: Float32Array
  style: Uint8Array
  flags: Uint8Array
  /** linear RGB accent per building, 3 floats each */
  accentRGB: Float32Array
  /** 0xRRGGBB accent for DOM labels */
  accentHex: Uint32Array
  customColor: Uint8Array
  blockCol: Int16Array
  blockRow: Int16Array

  // ── developer metadata (length = generatedCount) ──────────────────────────
  login: string[]
  name: (string | null)[]
  languages: string[]
  langIdx: Int16Array
  stars: Uint32Array
  repos: Uint32Array
  contributions: Uint32Array
  contributionsTotal: Uint32Array
  followers: Uint32Array
  activeDays: Uint16Array
  languageDiversity: Uint8Array
  achievements: Uint8Array
  rank: Uint32Array
  composite: Float32Array
  nativeX: Float32Array
  nativeZ: Float32Array
  nativeW: Float32Array
  nativeD: Float32Array
  nativeDt: Uint8Array
  hasNativeLots: boolean

  // ── spatial + aggregate info ──────────────────────────────────────────────
  chunks: CityChunk[]
  languageStats: LanguageStat[]
  topLogin: string
  maxStars: number
  maxComposite: number
  /** lazily materialised `Developer` records, keyed by global id */
  resolved: Map<number, Developer>
}

export interface StreetData {
  devs: Developer[]
  city: CityModel
  meta: SnapshotMeta
}

export interface SnapshotRow {
  login: string
  name: string | null
  stars: number
  repos: number
  contributions: number
  followers: number
  language: string | null
  activeDays: number
  languageDiversity: number
  achievements: number
}

export type Phase = 'landing' | 'intro' | 'free' | 'tour' | 'inspect'
