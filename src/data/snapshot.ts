import fallbackFileJson from './fallback.json'
import {
  CURATED,
  FALLBACK_ACCENT,
  LANDMARK_ACCENT,
  SNAPSHOT_URL,
  accentFor,
  hexToInt,
  intToHex,
  parseCustomColor,
  shortForLanguage,
  type FallbackFile,
} from './curated'
import type {
  CityChunk,
  CityModel,
  Developer,
  LanguageStat,
  NativeLot,
  SnapshotMeta,
  SnapshotRow,
  StreetData,
  StreetSide,
} from '../types'
import { clamp, hashString, mulberry32 } from '../lib/random'
import { hexToRgba } from '../lib/format'

const fallbackFile = fallbackFileJson as unknown as FallbackFile

// ── Street geometry (world units ≈ metres) ────────────────────────────────
// Every passage (main road, sidewalks, grid avenues, cross streets, alleys) is
// built 1.5× larger than its real-world / player-scale proportion. The walking
// camera only reveals roughly 60–75° at a time, so wider passages keep the
// skyline and the sidewalks readable while exploring on foot.
export const PASSAGE_SCALE = 1.5
const REAL_ROAD_HALF = 7
const REAL_SIDEWALK_WIDTH = 6.2
export const ROAD_HALF = REAL_ROAD_HALF * PASSAGE_SCALE // 10.5
export const SIDEWALK_WIDTH = REAL_SIDEWALK_WIDTH * PASSAGE_SCALE // 9.3
export const SIDEWALK_OUTER = ROAD_HALF + SIDEWALK_WIDTH // 19.8
/** x of building fronts on both sides (0.2 m inside the sidewalk's outer edge) */
export const FRONT_X = SIDEWALK_OUTER - 0.2 // 19.6
/**
 * Z centres of the eight hero building pairs (entrance → north). E-W cross
 * streets run at z = (r + 0.5) * CITY_PITCH_Z (… 102, 61.2, 20.4, -20.4,
 * -61.2, -102 …) with a 10.5 m carriageway plus 0.75 m gutters, leaving 30.3 m
 * clear islands between the asphalt edges. Every pair sits inside one island
 * and every cross street passes the curated corridor without hitting a hero
 * tower. Slots 0/1 and 2/3 share the two northern islands, 4/5 share the
 * centre island and 6/7 share the southern one; slot 0 flanks the arch.
 */
export const SLOT_Z = [73.8, 89.4, 48.6, 33.0, 7.8, -7.8, -33.0, -48.6]
export const STREET_HALF_LENGTH = 128
/** entrance torii / gantry */
export const ARCH_Z = 78
/** landmark sits in the island between the -102 and -142.8 cross streets */
export const LANDMARK_Z = -123
/** Covers the 21 m boulevard (3.5 m reveal each side) like the original 20 m gate. */
export const LANDMARK_WIDTH = 28
export const LANDMARK_DEPTH = 14
export const LANDMARK_HEIGHT = 56
export const LANDMARK_FRONT_Z = LANDMARK_Z + LANDMARK_DEPTH / 2
/** where the intro lands and the default free-walk pose starts */
export const WALK_START_Z = 80
export const EYE_HEIGHT = 2.15

// ── Generated city grid ────────────────────────────────────────────────────
// Every non-curated snapshot row is placed on a dense block grid wrapped around
// the handcrafted street. The street + landmark corridor (|z| ≤ 128, widened
// further around the boulevard itself) stays clear; the nearest blocks flank
// it at x = ±PITCH_X. Each block is 6 columns × 3 rows split by a ~6.8 m
// facade-to-facade service alley, and the avenues / cross streets between
// blocks are 12 m wide (10.5 m carriageway + 0.75 m gutter on each side).
export const CITY_COLS = 6
export const CITY_ROWS = 3
export const CITY_AVENUE = 12
/** block-edge → centre of the outer building column */
export const CITY_COL_MARGIN = 5.0
/** spacing between building columns inside one half-block */
export const CITY_COL_PITCH = 9.2
/** centre-to-centre gap between the two inner columns (the service alley) */
export const CITY_ALLEY_GAP = 15.6
export const CITY_BLOCK_W = 2 * (CITY_COL_MARGIN + 2 * CITY_COL_PITCH) + CITY_ALLEY_GAP // 62.4
export const CITY_CELL_Z = 9.6
export const CITY_BLOCK_D = CITY_ROWS * CITY_CELL_Z // 28.8
export const CITY_CELL_X = CITY_BLOCK_W / CITY_COLS // 10.4
export const CITY_PITCH_X = CITY_BLOCK_W + CITY_AVENUE // 74.4
export const CITY_PITCH_Z = CITY_BLOCK_D + CITY_AVENUE // 40.8
export const CITY_SLOTS_PER_BLOCK = CITY_COLS * CITY_ROWS // 18
export const CITY_CORRIDOR_HALF_X = CITY_BLOCK_W / 2 // 31.2
export const CITY_CORRIDOR_HALF_Z = 128
/** number of centre-column blocks (18 towers each) reserved for the skyline */
export const CITY_SKY_BLOCKS = 3
export const CITY_CHUNK_SIZE = 128

export function slotZ(slot: number): number {
  return SLOT_Z[slot] ?? SLOT_Z[SLOT_Z.length - 1]
}

/** Local x of building column `c` (0…5) inside a block, measured from its west edge. */
export function cityColumnOffset(c: number): number {
  return c < 3
    ? CITY_COL_MARGIN + c * CITY_COL_PITCH
    : CITY_COL_MARGIN + 2 * CITY_COL_PITCH + CITY_ALLEY_GAP + (c - 3) * CITY_COL_PITCH
}

// ── Snapshot column shapes ─────────────────────────────────────────────────

interface SnapshotColumns {
  login: string[]
  name?: (string | null | undefined)[]
  total_stars?: (number | null | undefined)[]
  public_repos?: (number | null | undefined)[]
  contributions?: (number | null | undefined)[]
  followers?: (number | null | undefined)[]
  primary_language?: (string | null | undefined)[]
  active_days_last_year?: (number | null | undefined)[]
  language_diversity?: (number | null | undefined)[]
  achievements?: (string[] | 0 | null | undefined)[]
  contributions_total?: (number | null | undefined)[]
  total_prs?: (number | null | undefined)[]
  total_reviews?: (number | null | undefined)[]
  repos_contributed_to?: (number | null | undefined)[]
  account_created_at?: (number | null | undefined)[]
  created_at?: (number | null | undefined)[]
  current_streak?: (number | null | undefined)[]
  years?: (number | null | undefined)[]
  custom_color?: (string | null | undefined)[]
  lot_x?: (number | null | undefined)[]
  lot_z?: (number | null | undefined)[]
  lot_w?: (number | null | undefined)[]
  lot_d?: (number | null | undefined)[]
  lot_dt?: (number | null | undefined)[]
}

interface SnapshotNorms {
  maxStars?: number
  maxContrib?: number
  maxContribV2?: number
  maxComposite?: number
  devCount?: number
}

interface CuratedExtra {
  rank: number
  composite: number
  contributionsTotal: number
  nativeLot: NativeLot | null
  customColor: boolean
  accentHex: string
}

function num(value: unknown): number {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null
}

function achievementCount(value: unknown): number {
  return Array.isArray(value) ? value.length : 0
}

function srgbToLinear(v: number): number {
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
}

function accentToLinear(hex: string): [number, number, number] {
  const value = hexToInt(hex)
  return [
    srgbToLinear(((value >> 16) & 255) / 255),
    srgbToLinear(((value >> 8) & 255) / 255),
    srgbToLinear((value & 255) / 255),
  ]
}

function regionForBlock(col: number, row: number): { cn: string; en: string } {
  if (col === 0) {
    return row < 0 ? { cn: '北侧天际线', en: 'NORTH SKYLINE' } : { cn: '南侧街区', en: 'SOUTH BLOCK' }
  }
  return col < 0 ? { cn: '西侧街区', en: 'WEST BLOCK' } : { cn: '东侧街区', en: 'EAST BLOCK' }
}

// ── Bundled fallback rows (17 curated developers) ──────────────────────────

interface SnapshotRowLike {
  login: string
  name?: string | null
  stars?: number
  repos?: number
  contributions?: number
  followers?: number
  language?: string | null
  activeDays?: number
  languageDiversity?: number
  achievements?: number
}

function normaliseRow(raw: SnapshotRowLike): SnapshotRow {
  return {
    login: raw.login,
    name: raw.name ?? null,
    stars: Number(raw.stars) || 0,
    repos: Number(raw.repos) || 0,
    contributions: Number(raw.contributions) || 0,
    followers: Number(raw.followers) || 0,
    language: raw.language ?? null,
    activeDays: Number(raw.activeDays) || 0,
    languageDiversity: Number(raw.languageDiversity) || 0,
    achievements: Number(raw.achievements) || 0,
  }
}

const fallbackRows: Record<string, SnapshotRow> = Object.fromEntries(
  Object.entries(fallbackFile.rows ?? {}).map(([login, row]) => [
    login,
    normaliseRow({ ...(row as SnapshotRowLike), login }),
  ]),
)

function fallbackRowFor(login: string): SnapshotRow {
  return (
    fallbackRows[login] ?? {
      login,
      name: null,
      stars: 0,
      repos: 0,
      contributions: 0,
      followers: 0,
      language: null,
      activeDays: 0,
      languageDiversity: 0,
      achievements: 0,
    }
  )
}

function sideLabel(side: StreetSide, landmark: boolean): string {
  if (landmark) return '街尾地标'
  return side === -1 ? '西侧' : '东侧'
}

function curatedLanguageStats(devs: Developer[]): LanguageStat[] {
  const counts = new Map<string, { count: number; accent: string }>()
  for (const dev of devs) {
    if (dev.language === 'Unknown') continue
    const entry = counts.get(dev.language)
    if (entry) entry.count += 1
    else counts.set(dev.language, { count: 1, accent: accentFor(dev.language) })
  }
  return Array.from(counts.entries())
    .map(([language, info]) => ({ language, ...info }))
    .sort((a, b) => b.count - a.count || a.language.localeCompare(b.language))
}

function emptyCity(devs: Developer[]): CityModel {
  let top = devs[0]
  for (const dev of devs) if (dev.stars > (top?.stars ?? -1)) top = dev
  return {
    total: devs.length,
    curatedCount: devs.length,
    generatedBase: devs.length,
    generatedCount: 0,
    x: new Float32Array(0),
    z: new Float32Array(0),
    w: new Float32Array(0),
    h: new Float32Array(0),
    d: new Float32Array(0),
    seed: new Uint32Array(0),
    lit: new Float32Array(0),
    style: new Uint8Array(0),
    flags: new Uint8Array(0),
    accentRGB: new Float32Array(0),
    accentHex: new Uint32Array(0),
    customColor: new Uint8Array(0),
    blockCol: new Int16Array(0),
    blockRow: new Int16Array(0),
    login: [],
    name: [],
    languages: [],
    langIdx: new Int16Array(0),
    stars: new Uint32Array(0),
    repos: new Uint32Array(0),
    contributions: new Uint32Array(0),
    contributionsTotal: new Uint32Array(0),
    followers: new Uint32Array(0),
    activeDays: new Uint16Array(0),
    languageDiversity: new Uint8Array(0),
    achievements: new Uint8Array(0),
    rank: new Uint32Array(0),
    composite: new Float32Array(0),
    nativeX: new Float32Array(0),
    nativeZ: new Float32Array(0),
    nativeW: new Float32Array(0),
    nativeD: new Float32Array(0),
    nativeDt: new Uint8Array(0),
    hasNativeLots: false,
    chunks: [],
    languageStats: curatedLanguageStats(devs),
    topLogin: top?.login ?? '',
    maxStars: top?.stars ?? 1,
    maxComposite: 0,
    resolved: new Map(),
  }
}

// ── Curated street heroes ──────────────────────────────────────────────────

export function buildDevelopers(
  rows: Record<string, SnapshotRow>,
  extras?: Map<string, CuratedExtra>,
): Developer[] {
  const maxLogStars = Math.log10(520_000)
  const minLogStars = Math.log10(6_000)
  const minLogRepos = Math.log10(12)
  const maxLogRepos = Math.log10(1_200)

  // Fallback ranking (live ranks arrive through `extras`).
  const fallbackOrder = CURATED.map((entry) => ({
    login: entry.login,
    stars: rows[entry.login]?.stars ?? fallbackRowFor(entry.login).stars,
  }))
    .sort((a, b) => b.stars - a.stars || a.login.localeCompare(b.login))
  const fallbackRank = new Map(fallbackOrder.map((entry, index) => [entry.login, index + 1]))

  return CURATED.map((entry, index) => {
    const row = rows[entry.login] ?? fallbackRowFor(entry.login)
    const extra = extras?.get(entry.login)
    const landmark = Boolean(entry.landmark)
    const seed = hashString(`${entry.login}:${index}`) || 1
    const accent = landmark ? LANDMARK_ACCENT : (extra?.accentHex ?? accentFor(row.language, landmark))

    const starNorm = clamp(
      (Math.log10(Math.max(row.stars, 1)) - minLogStars) / (maxLogStars - minLogStars),
      0,
      1,
    )
    const repoNorm = clamp(
      (Math.log10(Math.max(row.repos, 1)) - minLogRepos) / (maxLogRepos - minLogRepos),
      0,
      1,
    )

    const height = landmark
      ? LANDMARK_HEIGHT
      : 17 + 32 * starNorm + ((seed >>> 5) % 100) / 100 * 1.25
    const width = landmark ? LANDMARK_WIDTH : clamp(8.6 + 2.8 * repoNorm + ((seed >>> 9) % 10) / 10 * 0.45, 8.6, 11.9)
    const depth = landmark ? LANDMARK_DEPTH : 8.8 + (seed % 5) * 0.35

    const z = landmark ? LANDMARK_Z : slotZ(entry.slot)
    const x = landmark ? 0 : entry.side * (FRONT_X + depth / 2)

    return {
      id: index,
      number: index + 1,
      login: row.login,
      name: row.name?.trim() ? row.name.trim() : row.login,
      stars: row.stars,
      repos: row.repos,
      contributions: row.contributions,
      followers: row.followers,
      language: row.language ?? 'Unknown',
      activeDays: row.activeDays,
      languageDiversity: row.languageDiversity,
      achievements: row.achievements,
      side: entry.side,
      slot: entry.slot,
      landmark,
      x,
      z,
      width,
      height,
      depth,
      seed,
      accent,
      accentSoft: hexToRgba(accent, 0.16),
      shortLang: shortForLanguage(row.language),
      sideLabel: sideLabel(entry.side, landmark),
      kind: 'curated' as const,
      rank: extra?.rank ?? fallbackRank.get(entry.login) ?? index + 1,
      composite: extra?.composite ?? 0,
      contributionsTotal: extra?.contributionsTotal ?? row.contributions,
      nativeLot: extra?.nativeLot ?? null,
      regionEn: landmark ? 'LANDMARK' : entry.side === -1 ? 'WEST SIDE' : 'EAST SIDE',
      customColor: extra?.customColor ?? false,
    }
  })
}

// ── Block placement ────────────────────────────────────────────────────────

interface BlockSlot {
  c: number
  r: number
  x: number
  z: number
}

interface BlockCandidate extends BlockSlot {
  gap: number
  dist: number
  az: number
  ax: number
}

interface CellOffset {
  ox: number
  oz: number
}

/** Cells of one block, nearest to the street corridor first. */
function cellOrderFor(block: BlockSlot): CellOffset[] {
  const x0 = block.x - CITY_BLOCK_W / 2
  const z0 = block.z - CITY_BLOCK_D / 2
  const cells: Array<CellOffset & { d2: number; az: number; ax: number; r: number; c: number }> = []
  for (let r = 0; r < CITY_ROWS; r += 1) {
    for (let c = 0; c < CITY_COLS; c += 1) {
      // Split each block into two 3-column halves around the service alley.
      const x = x0 + cityColumnOffset(c)
      const z = z0 + CITY_CELL_Z * (r + 0.5)
      const dx = Math.max(0, Math.abs(x) - CITY_CORRIDOR_HALF_X)
      const dz = Math.max(0, Math.abs(z) - CITY_CORRIDOR_HALF_Z)
      cells.push({ ox: x, oz: z, d2: dx * dx + dz * dz, az: Math.abs(z), ax: Math.abs(x), r, c })
    }
  }
  cells.sort((a, b) => a.d2 - b.d2 || a.az - b.az || a.ax - b.ax || a.r - b.r || a.c - b.c)
  return cells.map((cell) => ({ ox: cell.ox, oz: cell.oz }))
}

/**
 * Returns `need` blocks in fill priority:
 *  1. centre-column skyline blocks directly north of the landmark (r = -5, -6, -7)
 *  2. flank / north / south blocks ordered by proximity to the street corridor
 */
function buildBlockOrder(need: number): BlockSlot[] {
  if (need <= 0) return []
  const sky: BlockSlot[] = []
  for (let i = 0; i < CITY_SKY_BLOCKS && sky.length < need; i += 1) {
    const r = -5 - i
    sky.push({ c: 0, r, x: 0, z: r * CITY_PITCH_Z })
  }

  let spanC = 30
  let spanR = 40
  for (;;) {
    const candidates: BlockCandidate[] = []
    for (let c = -spanC; c <= spanC; c += 1) {
      for (let r = -spanR; r <= spanR; r += 1) {
        if (c === 0) {
          const z = r * CITY_PITCH_Z
          if (Math.abs(z) < CITY_CORRIDOR_HALF_Z + CITY_BLOCK_D / 2) continue
          if (r <= -5 && r > -5 - CITY_SKY_BLOCKS) continue
        }
        const x = c * CITY_PITCH_X
        const z = r * CITY_PITCH_Z
        const gx = Math.max(0, Math.abs(x) - CITY_BLOCK_W / 2 - CITY_CORRIDOR_HALF_X)
        const gz = Math.max(0, Math.abs(z) - CITY_BLOCK_D / 2 - CITY_CORRIDOR_HALF_Z)
        candidates.push({
          c,
          r,
          x,
          z,
          gap: gx > 0 || gz > 0 ? 1 : 0,
          dist: Math.hypot(gx, gz),
          az: Math.abs(z),
          ax: Math.abs(x),
        })
      }
    }
    if (sky.length + candidates.length >= need) {
      candidates.sort(
        (a, b) =>
          a.gap - b.gap ||
          a.dist - b.dist ||
          a.az - b.az ||
          a.ax - b.ax ||
          a.c - b.c ||
          a.r - b.r,
      )
      const result = sky.slice(0, need)
      for (const b of candidates) {
        if (result.length >= need) break
        result.push({ c: b.c, r: b.r, x: b.x, z: b.z })
      }
      return result
    }
    spanC = Math.ceil(spanC * 1.4)
    spanR = Math.ceil(spanR * 1.4)
  }
}

// ── Full-city model ────────────────────────────────────────────────────────

function buildChunks(
  x: Float32Array,
  z: Float32Array,
  count: number,
): CityChunk[] {
  const buckets = new Map<string, { ix: number; iz: number; list: number[] }>()
  for (let k = 0; k < count; k += 1) {
    const ix = Math.floor(x[k] / CITY_CHUNK_SIZE)
    const iz = Math.floor(z[k] / CITY_CHUNK_SIZE)
    const key = `${ix}|${iz}`
    let bucket = buckets.get(key)
    if (!bucket) {
      bucket = { ix, iz, list: [] }
      buckets.set(key, bucket)
    }
    bucket.list.push(k)
  }
  const chunks: CityChunk[] = []
  for (const [key, bucket] of buckets) {
    const indices = Int32Array.from(bucket.list)
    let minX = Infinity
    let maxX = -Infinity
    let minZ = Infinity
    let maxZ = -Infinity
    for (let i = 0; i < indices.length; i += 1) {
      const k = indices[i]
      if (x[k] < minX) minX = x[k]
      if (x[k] > maxX) maxX = x[k]
      if (z[k] < minZ) minZ = z[k]
      if (z[k] > maxZ) maxZ = z[k]
    }
    chunks.push({ key, ix: bucket.ix, iz: bucket.iz, minX, maxX, minZ, maxZ, indices })
  }
  // Near-origin chunks first keeps early streaming deterministic and stable.
  chunks.sort((a, b) => {
    const da = a.minX * a.minX + a.minZ * a.minZ
    const db = b.minX * b.minX + b.minZ * b.minZ
    return da - db || a.ix - b.ix || a.iz - b.iz
  })
  return chunks
}

interface LiveModelResult {
  city: CityModel
  curatedRows: Record<string, SnapshotRow>
  extras: Map<string, CuratedExtra>
  totalDevelopers: number
}

function buildLiveModel(
  c: SnapshotColumns,
  generatedAt: string | null,
  norms: SnapshotNorms | undefined,
): LiveModelResult {
  const n = c.login.length
  const wanted = new Set(CURATED.map((entry) => entry.login))
  const curatedFound = new Map<string, number>()
  for (let i = 0; i < n; i += 1) {
    const login = c.login[i]
    if (wanted.has(login) && !curatedFound.has(login)) curatedFound.set(login, i)
  }

  // ── pass 1: composite score + global star rank for every snapshot row ────
  const refDays = generatedAt ? Date.parse(generatedAt) / 86_400_000 : Date.now() / 86_400_000
  const maxContribV2 = Math.max(1, Math.min(norms?.maxContribV2 ?? 50_000, 50_000))
  const maxStarsKnown = Math.max(1, norms?.maxStars ?? 1)
  const maxStarsNorm = Math.max(1, Math.min(maxStarsKnown, 200_000))
  const logFollowers = Math.log10(50_000)
  const compositeAll = new Float32Array(n)
  let observedMaxComposite = 0

  const starsAt = (i: number) => num(c.total_stars?.[i])
  const contribsTotalAt = (i: number) => num(c.contributions_total?.[i])
  const contribsAt = (i: number) => num(c.contributions?.[i])

  for (let i = 0; i < n; i += 1) {
    const contribs = contribsTotalAt(i) > 0 ? contribsTotalAt(i) : contribsAt(i)
    const cNorm = contribs / maxContribV2
    const sNorm = starsAt(i) / maxStarsNorm
    const prNorm = (num(c.total_prs?.[i]) + num(c.total_reviews?.[i])) / 5_000
    const extNorm = num(c.repos_contributed_to?.[i]) / 100
    const fNorm = Math.log10(Math.max(1, num(c.followers?.[i]))) / logFollowers
    const ageDays = c.account_created_at?.[i] ?? c.created_at?.[i] ?? refDays
    const accountAgeYears = Math.max(1, (refDays - num(ageDays)) / 365.25)
    const yearsActive = Math.max(1, num(c.years?.[i]))
    const consistencyNorm = Math.min(
      1,
      (yearsActive / accountAgeYears) * Math.min(1, contribs / (accountAgeYears * 200)),
    )
    const composite =
      Math.pow(Math.min(cNorm, 3), 0.55) * 0.35 +
      Math.pow(Math.min(sNorm, 3), 0.45) * 0.2 +
      Math.pow(Math.min(prNorm, 2), 0.5) * 0.15 +
      Math.pow(Math.min(extNorm, 2), 0.5) * 0.1 +
      Math.pow(consistencyNorm, 0.6) * 0.1 +
      Math.pow(Math.min(fNorm, 2), 0.5) * 0.1
    compositeAll[i] = composite
    if (composite > observedMaxComposite) observedMaxComposite = composite
  }

  const order = new Int32Array(n)
  for (let i = 0; i < n; i += 1) order[i] = i
  order.sort((a, b) => {
    const diff = starsAt(b) - starsAt(a)
    if (diff !== 0) return diff
    const la = c.login[a]
    const lb = c.login[b]
    return la < lb ? -1 : la > lb ? 1 : a - b
  })
  const rankAll = new Uint32Array(n)
  for (let pos = 0; pos < n; pos += 1) rankAll[order[pos]] = pos + 1

  const topIndex = order[0] ?? 0
  const topLogin = n > 0 ? c.login[topIndex] : ''
  const maxStarsValue = n > 0 ? Math.max(1, starsAt(topIndex)) : 1
  const maxComposite = Math.max(observedMaxComposite, norms?.maxComposite ?? 0, 0.0001)
  const logStarsMax = Math.log10(maxStarsValue + 1)
  const hasNativeLots = Array.isArray(c.lot_x) && c.lot_x.length > 0

  // ── curated rows + extras ─────────────────────────────────────────────────
  const curatedRows: Record<string, SnapshotRow> = {}
  const extras = new Map<string, CuratedExtra>()
  for (const entry of CURATED) {
    const i = curatedFound.get(entry.login)
    if (i === undefined) {
      const row = fallbackRowFor(entry.login)
      curatedRows[entry.login] = row
      const baseAccent = entry.landmark ? LANDMARK_ACCENT : accentFor(row.language, Boolean(entry.landmark))
      extras.set(entry.login, {
        rank: 0,
        composite: 0,
        contributionsTotal: row.contributions,
        nativeLot: null,
        customColor: false,
        accentHex: baseAccent,
      })
      continue
    }
    const language = text(c.primary_language?.[i])
    const row = normaliseRow({
      login: entry.login,
      name: text(c.name?.[i]),
      stars: starsAt(i),
      repos: num(c.public_repos?.[i]),
      contributions: contribsAt(i),
      followers: num(c.followers?.[i]),
      language,
      activeDays: num(c.active_days_last_year?.[i]),
      languageDiversity: num(c.language_diversity?.[i]),
      achievements: achievementCount(c.achievements?.[i]),
    })
    curatedRows[entry.login] = row
    const baseAccent = entry.landmark ? LANDMARK_ACCENT : accentFor(language, false)
    const custom = entry.landmark ? null : parseCustomColor(c.custom_color?.[i], baseAccent)
    const nativeLot: NativeLot | null = hasNativeLots
      ? {
          x: num(c.lot_x?.[i]),
          z: num(c.lot_z?.[i]),
          w: num(c.lot_w?.[i]),
          d: num(c.lot_d?.[i]),
          downtown: num(c.lot_dt?.[i]) === 1,
        }
      : null
    extras.set(entry.login, {
      rank: rankAll[i],
      composite: compositeAll[i],
      contributionsTotal: contribsTotalAt(i) || row.contributions,
      nativeLot,
      customColor: Boolean(custom),
      accentHex: custom ?? baseAccent,
    })
  }

  // ── generated rows: every snapshot row not on the curated street ──────────
  const generatedIndices: number[] = []
  for (let i = 0; i < n; i += 1) {
    if (!wanted.has(c.login[i])) generatedIndices.push(i)
  }
  generatedIndices.sort((a, b) => {
    const sd = starsAt(b) - starsAt(a)
    if (sd !== 0) return sd
    const cd = contribsTotalAt(b) - contribsTotalAt(a)
    if (cd !== 0) return cd
    const la = c.login[a]
    const lb = c.login[b]
    return la < lb ? -1 : la > lb ? 1 : a - b
  })
  const m = generatedIndices.length
  const blocksNeeded = Math.ceil(m / CITY_SLOTS_PER_BLOCK)
  const blocks = buildBlockOrder(blocksNeeded)
  const cellOrders: CellOffset[][] = blocks.map((block) => cellOrderFor(block))

  const x = new Float32Array(m)
  const z = new Float32Array(m)
  const w = new Float32Array(m)
  const h = new Float32Array(m)
  const d = new Float32Array(m)
  const seed = new Uint32Array(m)
  const lit = new Float32Array(m)
  const style = new Uint8Array(m)
  const flags = new Uint8Array(m)
  const accentRGB = new Float32Array(m * 3)
  const accentHex = new Uint32Array(m)
  const customColor = new Uint8Array(m)
  const blockCol = new Int16Array(m)
  const blockRow = new Int16Array(m)

  const login = new Array<string>(m)
  const name = new Array<string | null>(m)
  const languages: string[] = []
  const langMap = new Map<string, number>()
  const langIdx = new Int16Array(m)
  const stars = new Uint32Array(m)
  const repos = new Uint32Array(m)
  const contributions = new Uint32Array(m)
  const contributionsTotal = new Uint32Array(m)
  const followers = new Uint32Array(m)
  const activeDays = new Uint16Array(m)
  const languageDiversity = new Uint8Array(m)
  const achievements = new Uint8Array(m)
  const rank = new Uint32Array(m)
  const composite = new Float32Array(m)
  const nativeX = new Float32Array(m)
  const nativeZ = new Float32Array(m)
  const nativeW = new Float32Array(m)
  const nativeD = new Float32Array(m)
  const nativeDt = new Uint8Array(m)

  for (let k = 0; k < m; k += 1) {
    const i = generatedIndices[k]
    const handle = c.login[i]
    const s = hashString(handle) || 1
    seed[k] = s
    const rng = mulberry32((s ^ 0x9e3779b9) >>> 0)
    const r1 = rng()
    const r2 = rng()
    const r3 = rng()
    const r4 = rng()
    const r5 = rng()
    const r6 = rng()
    const r7 = rng()
    const r8 = rng()
    const r9 = rng()
    const r10 = rng()

    // slot inside block
    const blockIndex = Math.floor(k / CITY_SLOTS_PER_BLOCK)
    const cell = cellOrders[blockIndex][k % CITY_SLOTS_PER_BLOCK]
    const block = blocks[blockIndex]
    x[k] = cell.ox + (r5 - 0.5) * 0.28
    z[k] = cell.oz + (r6 - 0.5) * 0.2
    blockCol[k] = block.c
    blockRow[k] = block.r

    // stats
    const starCount = starsAt(i)
    const repoCount = num(c.public_repos?.[i])
    const contribCount = contribsAt(i)
    const contribTotal = contribsTotalAt(i)
    const followerCount = num(c.followers?.[i])
    const active = num(c.active_days_last_year?.[i])
    const ld = num(c.language_diversity?.[i])
    const ach = achievementCount(c.achievements?.[i])
    const streak = num(c.current_streak?.[i])
    const years = Math.max(1, num(c.years?.[i]))
    const comp = compositeAll[i]

    login[k] = handle
    name[k] = text(c.name?.[i])
    const rawLanguage = text(c.primary_language?.[i])
    let lIdx = -1
    if (rawLanguage) {
      const existing = langMap.get(rawLanguage)
      if (existing !== undefined) lIdx = existing
      else {
        lIdx = languages.length
        langMap.set(rawLanguage, lIdx)
        languages.push(rawLanguage)
      }
    }
    langIdx[k] = lIdx
    stars[k] = starCount
    repos[k] = repoCount
    contributions[k] = contribCount
    contributionsTotal[k] = contribTotal
    followers[k] = followerCount
    activeDays[k] = Math.min(65_535, active)
    languageDiversity[k] = Math.min(255, ld)
    achievements[k] = Math.min(255, ach)
    rank[k] = rankAll[i]
    composite[k] = comp

    if (hasNativeLots) {
      nativeX[k] = num(c.lot_x?.[i])
      nativeZ[k] = num(c.lot_z?.[i])
      nativeW[k] = num(c.lot_w?.[i])
      nativeD[k] = num(c.lot_d?.[i])
      nativeDt[k] = num(c.lot_dt?.[i]) === 1 ? 1 : 0
    }

    // height: composite merit + star reach (tallest towers are the most-starred repos)
    const tComp = clamp(comp / maxComposite, 0, 1)
    const tStar = clamp(Math.log10(Math.max(0, starCount) + 1) / logStarsMax, 0, 1)
    const rawHeight = 11 + 54 * Math.pow(tComp, 1.05) + 76 * Math.pow(tStar, 1.8) + r1 * 2.0
    const height = Math.round(rawHeight * 10) / 10

    // footprint: public repos + language breadth, kept inside the 9.2 × 9.6 m cell
    const repoNorm = clamp(Math.log10(repoCount + 1) / Math.log10(501), 0, 1)
    const langNorm = clamp(ld / 12, 0, 1)
    const width = Math.round((6.25 + 1.55 * repoNorm + 0.45 * langNorm + r2 * 0.25) * 10) / 10
    const depth = Math.round(
      (5.95 + 1.65 * repoNorm * (0.4 + 0.6 * r3) + 0.35 * clamp(ld / 10, 0, 1) + r4 * 0.2) * 10,
    ) / 10

    // lit windows: recent activity, current streak and this year's trend
    const activeNorm = clamp(active / 300, 0, 1)
    const streakNorm = clamp(streak / 100, 0, 1)
    const avgPerYear = contribTotal / years
    const trendNorm = avgPerYear > 0 ? clamp(contribCount / avgPerYear, 0, 2) / 2 : 0.5
    const litFraction = clamp(0.18 + (0.6 * activeNorm + 0.25 * streakNorm + 0.15 * trendNorm) * 0.76, 0.08, 0.95)

    // architectural style 0–3 + crown / corner-strip flags
    const styleId = Math.min(3, Math.floor(r7 * 4))
    let flagBits = 0
    if (height >= 22 || r8 < 0.12) flagBits |= 1 // corner neon strips
    if (height >= 30 || r9 > 0.66) flagBits |= 2 // extra crown bands
    if (height >= 54 || r10 < 0.16) flagBits |= 4 // glowing roof core

    // accent: custom_color wins, then language neon
    const baseAccent = accentFor(rawLanguage, false)
    const custom = parseCustomColor(c.custom_color?.[i], baseAccent)
    const hex = custom ?? baseAccent
    const [lr, lg, lb] = accentToLinear(hex)

    h[k] = height
    w[k] = width
    d[k] = depth
    lit[k] = litFraction
    style[k] = styleId
    flags[k] = flagBits
    accentRGB[k * 3] = lr
    accentRGB[k * 3 + 1] = lg
    accentRGB[k * 3 + 2] = lb
    accentHex[k] = hexToInt(hex)
    customColor[k] = custom ? 1 : 0
  }

  // ── language totals across the entire snapshot (including curated rows) ───
  const langCounts = new Map<string, number>()
  for (let i = 0; i < n; i += 1) {
    const lang = text(c.primary_language?.[i])
    if (!lang) continue
    langCounts.set(lang, (langCounts.get(lang) ?? 0) + 1)
  }
  const languageStats: LanguageStat[] = Array.from(langCounts.entries())
    .map(([language, count]) => ({ language, count, accent: accentFor(language) }))
    .sort((a, b) => b.count - a.count || a.language.localeCompare(b.language))

  const chunks = buildChunks(x, z, m)

  const city: CityModel = {
    total: CURATED.length + m,
    curatedCount: CURATED.length,
    generatedBase: CURATED.length,
    generatedCount: m,
    x,
    z,
    w,
    h,
    d,
    seed,
    lit,
    style,
    flags,
    accentRGB,
    accentHex,
    customColor,
    blockCol,
    blockRow,
    login,
    name,
    languages,
    langIdx,
    stars,
    repos,
    contributions,
    contributionsTotal,
    followers,
    activeDays,
    languageDiversity,
    achievements,
    rank,
    composite,
    nativeX,
    nativeZ,
    nativeW,
    nativeD,
    nativeDt,
    hasNativeLots,
    chunks,
    languageStats,
    topLogin,
    maxStars: maxStarsValue,
    maxComposite,
    resolved: new Map(),
  }

  return { city, curatedRows, extras, totalDevelopers: n }
}

// ── Public loader ──────────────────────────────────────────────────────────

function fallbackStreetData(): StreetData {
  const devs = buildDevelopers(fallbackRows)
  const meta: SnapshotMeta = {
    generatedAt: fallbackFile.snapshotGeneratedAt,
    totalDevelopers: fallbackFile.snapshotTotalDevelopers ?? devs.length,
    source: 'fallback',
    syncedAt: fallbackFile.syncedAt,
  }
  return { devs, city: emptyCity(devs), meta }
}

function isGzip(bytes: Uint8Array): boolean {
  return bytes.length > 2 && bytes[0] === 0x1f && bytes[1] === 0x8b
}

async function decodeSnapshot(buf: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buf)
  if (!isGzip(bytes)) return new TextDecoder().decode(bytes)
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('This browser cannot inflate gzip streams (DecompressionStream unavailable)')
  }
  const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(stream).text()
}

export interface LoadCallbacks {
  onStep?: (label: string, progress: number) => void
}

const nextFrame = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, 0)
  })

/**
 * Reads Git City's public `city-v2.json` straight from its public storage
 * bucket. No key, no account, no GitHub API calls. Every row becomes a
 * building: 17 curated heroes on the street, all remaining rows generated as
 * instanced city blocks. If anything goes wrong we fall back to the 17 rows
 * bundled in `fallback.json`.
 */
export async function fetchStreetData(callbacks: LoadCallbacks = {}): Promise<StreetData> {
  const step = (label: string, progress: number) => callbacks.onStep?.(label, progress)

  try {
    step('连接 Git City 城市快照', 0.14)
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 25_000)
    let buf: ArrayBuffer
    try {
      const res = await fetch(SNAPSHOT_URL, {
        signal: controller.signal,
        headers: { Accept: 'application/json, */*' },
      })
      if (!res.ok) throw new Error(`Snapshot request failed: HTTP ${res.status}`)
      step('接收整城快照数据', 0.36)
      buf = await res.arrayBuffer()
    } finally {
      clearTimeout(timeout)
    }

    step('解压城市快照', 0.5)
    const textBody = await decodeSnapshot(buf)
    step('解析 95,000+ 位开发者', 0.62)
    const json = JSON.parse(textBody) as {
      v?: number
      n?: number
      generated_at?: string
      c?: SnapshotColumns
      norms?: SnapshotNorms
      stats?: { total_developers?: number; total_contributions?: number }
    }
    if (json.v !== 2 || !json.c || !Array.isArray(json.c.login)) {
      throw new Error('Unexpected Git City snapshot format')
    }

    const n = json.c.login.length
    step(`按星标与贡献生成 ${n.toLocaleString('en-US')} 栋楼宇`, 0.72)
    await nextFrame()

    const generatedAt = json.generated_at ?? null
    const live = buildLiveModel(json.c, generatedAt, json.norms)
    const devs = buildDevelopers(live.curatedRows, live.extras)

    step('布置街区与霓虹灯牌', 0.92)
    await nextFrame()

    const meta: SnapshotMeta = {
      generatedAt,
      totalDevelopers: json.n ?? json.stats?.total_developers ?? live.totalDevelopers,
      totalContributions: json.stats?.total_contributions,
      source: 'live',
      syncedAt: new Date().toISOString(),
    }

    return { devs, city: live.city, meta }
  } catch (error) {
    console.warn('[Git Street] Live Git City snapshot unavailable, using bundled fallback.', error)
    step('快照不可用，启用离线楼栋', 0.9)
    return fallbackStreetData()
  }
}

// ── Developer resolver (curated found in store, generated materialised lazily) ──

export function resolveDeveloper(
  id: number | null | undefined,
  city: CityModel | null | undefined,
  curated: Developer[],
): Developer | null {
  if (id === null || id === undefined || !Number.isInteger(id) || id < 0) return null
  if (id < curated.length) return curated[id] ?? null
  if (!city) return null
  if (id >= city.total) return null

  const cached = city.resolved.get(id)
  if (cached) return cached

  const g = id - city.generatedBase
  if (g < 0 || g >= city.generatedCount) return null

  const langIndex = city.langIdx[g]
  const language = langIndex >= 0 ? (city.languages[langIndex] ?? 'Unknown') : 'Unknown'
  const accent = intToHex(city.accentHex[g])
  const region = regionForBlock(city.blockCol[g], city.blockRow[g])
  const handle = city.login[g]
  const rawName = city.name[g]
  const displayName = rawName && rawName.trim() ? rawName.trim() : handle
  const nativeLot: NativeLot | null = city.hasNativeLots
    ? {
        x: city.nativeX[g],
        z: city.nativeZ[g],
        w: city.nativeW[g],
        d: city.nativeD[g],
        downtown: city.nativeDt[g] === 1,
      }
    : null

  const dev: Developer = {
    id,
    number: id + 1,
    login: handle,
    name: displayName,
    stars: city.stars[g],
    repos: city.repos[g],
    contributions: city.contributions[g],
    followers: city.followers[g],
    language,
    activeDays: city.activeDays[g],
    languageDiversity: city.languageDiversity[g],
    achievements: city.achievements[g],
    side: 0,
    slot: 0,
    landmark: false,
    x: city.x[g],
    z: city.z[g],
    width: city.w[g],
    height: city.h[g],
    depth: city.d[g],
    seed: city.seed[g],
    accent,
    accentSoft: hexToRgba(accent, 0.16),
    shortLang: shortForLanguage(langIndex >= 0 ? language : null),
    sideLabel: region.cn,
    kind: 'generated',
    rank: city.rank[g],
    composite: city.composite[g],
    contributionsTotal: city.contributionsTotal[g],
    nativeLot,
    regionEn: region.en,
    customColor: city.customColor[g] === 1,
  }
  city.resolved.set(id, dev)
  return dev
}

export { emptyCity, curatedLanguageStats, FALLBACK_ACCENT }
