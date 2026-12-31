import {
  CITY_AVENUE,
  CITY_BLOCK_D,
  CITY_BLOCK_W,
  CITY_PITCH_X,
  CITY_PITCH_Z,
  LANDMARK_DEPTH,
  LANDMARK_Z,
  PASSAGE_SCALE,
  ROAD_HALF,
  STREET_HALF_LENGTH,
} from './snapshot'

/**
 * Manhattan-style road grid shared by the ground shader, the wet puddle mask,
 * parked cars, street lamps, the HUD and the walk-through collision system.
 *
 * Generated blocks are centred on (c * PITCH_X, r * PITCH_Z). The asphalt
 * avenues and cross streets run through the 12 m gaps between them:
 *   N-S avenue centres: x = (c + 0.5) * PITCH_X   (… -111.6, -37.2, 37.2, 111.6 …)
 *   E-W street centres: z = (r + 0.5) * PITCH_Z   (… -102.0, -61.2, -20.4, 20.4 …)
 * Every block is also split by a N-S service alley (5.1 m painted asphalt
 * inside a ~6.8 m facade-to-facade gap between the inner building columns).
 *
 * All passage widths are 1.5× the real-world / player-scale proportion; the
 * numbers below are the single source of truth for every consumer.
 */
export const GRID_ROAD_HALF = 3.5 * 1.5 // 5.25 m carriageway half-width
export const ALLEY_HALF = 1.7 * 1.5 // 2.55 m painted alley half-width
/** Gutter strip between a grid carriageway and the block edge. */
export const GRID_GUTTER = CITY_AVENUE / 2 - GRID_ROAD_HALF // 0.75 m
/**
 * The main boulevard runs 0.5 m past the north edge of the northernmost cross
 * street inside the corridor (street r = -4 at z = -3.5 * CITY_PITCH_Z).
 */
export const MAIN_ROAD_NORTH_END = -3.5 * CITY_PITCH_Z - GRID_ROAD_HALF - 0.5
/** Practical roaming boundary for the on-foot city explorer. */
export const CITY_BOUND_X = 640
export const CITY_BOUND_Z = 640
/** Height of the city ground plane used by collision / props. */
export const GROUND_Y = 0

export const CITY_PX = CITY_PITCH_X
export const CITY_PZ = CITY_PITCH_Z
export const BLOCK_W = CITY_BLOCK_W
export const BLOCK_D = CITY_BLOCK_D

/** Landmark plaza: from just behind the landmark up to the cross-street curb. */
export const PLAZA_HALF_X = 27
export const PLAZA_MIN_Z = LANDMARK_Z - LANDMARK_DEPTH / 2 - 4
export const PLAZA_MAX_Z = -107

/**
 * Zebra crossings shared by the 3D main-street bars, the ground shader and
 * parked-car clearances. The band sits just outside the junction box on every
 * approach: [ZEBRA_BAND_INNER, ZEBRA_BAND_OUTER] metres from the junction
 * centre. Bars are 1.5× the original 0.56 × 2.5 m stripe, spaced 1.1 × 1.5 m.
 */
export const ZEBRA_BAR_LENGTH = 2.5 * PASSAGE_SCALE // 3.75 m
export const ZEBRA_BAR_WIDTH = 0.56 * PASSAGE_SCALE // 0.84 m
export const ZEBRA_BAR_STEP = 1.1 * PASSAGE_SCALE // 1.65 m
export const ZEBRA_BAND_INNER = GRID_ROAD_HALF + 0.3 * PASSAGE_SCALE // 5.70 m
export const ZEBRA_BAND_OUTER = ZEBRA_BAND_INNER + ZEBRA_BAR_LENGTH // 9.45 m
/** Centre of each main-street zebra band either side of a cross street. */
export const MAIN_ZEBRA_OFFSET = (ZEBRA_BAND_INNER + ZEBRA_BAND_OUTER) / 2 // 7.575 m

function mod(value: number, period: number): number {
  return ((value % period) + period) % period
}

/** Distance from x to the nearest N-S avenue centre line. */
export function avenueDist(x: number): number {
  return Math.abs(mod(x, CITY_PX) - CITY_PX * 0.5)
}

/** Distance from z to the nearest E-W street centre line. */
export function streetDist(z: number): number {
  return Math.abs(mod(z, CITY_PZ) - CITY_PZ * 0.5)
}

export function nearestAvenueIndex(x: number): number {
  return Math.round(x / CITY_PX - 0.5)
}

export function nearestStreetIndex(z: number): number {
  return Math.round(z / CITY_PZ - 0.5)
}

export function avenueCenter(c: number): number {
  return (c + 0.5) * CITY_PX
}

export function streetCenter(r: number): number {
  return (r + 0.5) * CITY_PZ
}

/**
 * Centre-column blocks only exist beyond the curated street corridor:
 * |row| * PITCH_Z - BLOCK_D / 2 >= STREET_HALF_LENGTH ⇒ |row| ≥ 4.
 */
export function blockExists(col: number, row: number): boolean {
  return col !== 0 || Math.abs(row) >= 4
}

export function inMainRoad(x: number, z: number): boolean {
  return Math.abs(x) <= ROAD_HALF && z >= MAIN_ROAD_NORTH_END && z <= STREET_HALF_LENGTH
}

export function inLandmarkPlaza(x: number, z: number): boolean {
  return Math.abs(x) <= PLAZA_HALF_X && z >= PLAZA_MIN_Z && z <= PLAZA_MAX_Z
}

export function inGridAvenue(x: number, z: number): boolean {
  return avenueDist(x) <= GRID_ROAD_HALF && Math.abs(z) <= CITY_BOUND_Z && Math.abs(x) <= CITY_BOUND_X
}

export function inGridStreet(x: number, z: number): boolean {
  return streetDist(z) <= GRID_ROAD_HALF && Math.abs(x) <= CITY_BOUND_X && Math.abs(z) <= CITY_BOUND_Z
}

/** N-S service alley through the middle of every generated block. */
export function inAlley(x: number, z: number): boolean {
  const col = Math.round(x / CITY_PX)
  const row = Math.round(z / CITY_PZ)
  if (!blockExists(col, row)) return false
  const dx = Math.abs(x - col * CITY_PX)
  const dz = Math.abs(z - row * CITY_PZ)
  return dx <= ALLEY_HALF && dz <= BLOCK_D * 0.5
}

export function onRoad(x: number, z: number): boolean {
  return inMainRoad(x, z) || inGridAvenue(x, z) || inGridStreet(x, z) || inAlley(x, z)
}

export interface CircleHit {
  x: number
  z: number
}

export interface Box2D {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}
