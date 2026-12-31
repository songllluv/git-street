import {
  ALLEY_HALF,
  BLOCK_D,
  CITY_PX,
  CITY_PZ,
  GRID_GUTTER,
  GRID_ROAD_HALF,
  avenueCenter,
  avenueDist,
  blockExists,
  streetCenter,
  streetDist,
} from './grid'
import { ARCH_Z, ROAD_HALF, SIDEWALK_OUTER } from './snapshot'

/**
 * Street-lamp layout for the whole passage network: the curated main
 * boulevard, every N-S avenue, every E-W cross street and both halves of
 * every service alley. Positions are expressed in a local lamp frame where
 * the pole stands at (x, z), the arm points along world (cos yaw, -sin yaw),
 * and `poleH` is the pole height above `baseY`.
 */
export interface LampSpec {
  x: number
  z: number
  yaw: number
  baseY: number
  poleH: number
  armLen: number
  /** Cross-section scale for pole, housing and glowing head. */
  size: number
  kind: 'main' | 'avenue' | 'street' | 'alley'
}

export const SIDEWALK_Y = 0.23

/** Main boulevard lamps line both sidewalks, clear of junctions and the arch. */
export const MAIN_LAMP_Z: number[] = []
for (let z = -112; z <= 124; z += 14) {
  if (streetDist(z) < GRID_ROAD_HALF + 2.6) continue
  if (Math.abs(z - ARCH_Z) < 3.2) continue
  MAIN_LAMP_Z.push(z)
}

const LAMP_EXTENT = 720
const GRID_LAMP_STEP = 32
/** Poles sit in the middle of the 0.75 m gutter strip between asphalt and block edge. */
const GRID_POLE_OFFSET = GRID_ROAD_HALF + GRID_GUTTER * 0.5
const AVENUE_LAMP = { poleH: 7.4, armLen: 2.3, size: 1.15 }
const STREET_LAMP = { poleH: 7.4, armLen: 2.3, size: 1.15 }
const ALLEY_LAMP = { poleH: 5.4, armLen: 1.5, size: 0.85 }
const MAIN_LAMP = { poleH: 9.1, armLen: 2.9, size: 1.4 }
const ALLEY_POLE_OFFSET = ALLEY_HALF + 0.34

export function buildPassageLamps(): LampSpec[] {
  const lamps: LampSpec[] = []

  // ── main boulevard ────────────────────────────────────────────────────────
  for (const z of MAIN_LAMP_Z) {
    for (const side of [-1, 1] as const) {
      lamps.push({
        x: side * (ROAD_HALF + 0.75),
        z,
        // Arm reaches over the carriageway.
        yaw: side > 0 ? Math.PI : 0,
        baseY: SIDEWALK_Y,
        ...MAIN_LAMP,
        kind: 'main',
      })
    }
  }

  // ── N-S avenues ───────────────────────────────────────────────────────────
  // Poles stand in the 0.75 m gutter strip outside the carriageway.
  for (let c = -11; c <= 11; c += 1) {
    const ax = avenueCenter(c)
    if (Math.abs(ax) > LAMP_EXTENT) continue
    for (const side of [-1, 1] as const) {
      const offset = side > 0 ? 0 : GRID_LAMP_STEP / 2
      for (let z = -LAMP_EXTENT + offset; z <= LAMP_EXTENT; z += GRID_LAMP_STEP) {
        if (streetDist(z) < GRID_ROAD_HALF + 1.8) continue
        lamps.push({
          x: ax + side * GRID_POLE_OFFSET,
          z,
          yaw: side > 0 ? Math.PI : 0,
          baseY: 0,
          ...AVENUE_LAMP,
          kind: 'avenue',
        })
      }
    }
  }

  // ── E-W cross streets ─────────────────────────────────────────────────────
  for (let r = -18; r <= 17; r += 1) {
    const sz = streetCenter(r)
    if (Math.abs(sz) > LAMP_EXTENT) continue
    for (const side of [-1, 1] as const) {
      const offset = side > 0 ? 0 : GRID_LAMP_STEP / 2
      for (let x = -LAMP_EXTENT + offset; x <= LAMP_EXTENT; x += GRID_LAMP_STEP) {
        if (avenueDist(x) < GRID_ROAD_HALF + 1.8) continue
        // The curated boulevard keeps its own, larger lamps on the raised
        // sidewalk; grid lamps use baseY = 0 so stay outside the sidewalk slab.
        if (Math.abs(x) < SIDEWALK_OUTER + 0.5) continue
        lamps.push({
          x,
          z: sz + side * GRID_POLE_OFFSET,
          yaw: side > 0 ? Math.PI / 2 : -Math.PI / 2,
          baseY: 0,
          ...STREET_LAMP,
          kind: 'street',
        })
      }
    }
  }

  // ── service alleys (two staggered lamps per alley, one per half) ──────────
  for (let c = -10; c <= 10; c += 1) {
    const alleyX = c * CITY_PX
    if (Math.abs(alleyX) > LAMP_EXTENT) continue
    for (let r = -17; r <= 17; r += 1) {
      if (!blockExists(c, r)) continue
      const rowZ = r * CITY_PZ
      if (Math.abs(rowZ) > LAMP_EXTENT) continue
      for (const half of [-1, 1] as const) {
        const side = ((r + (half > 0 ? 1 : 0)) & 1) === 0 ? 1 : -1
        lamps.push({
          x: alleyX + side * ALLEY_POLE_OFFSET,
          z: rowZ + half * BLOCK_D * 0.26,
          yaw: side > 0 ? Math.PI : 0,
          baseY: 0,
          ...ALLEY_LAMP,
          kind: 'alley',
        })
      }
    }
  }

  return lamps
}

export const PASSAGE_LAMPS: LampSpec[] = buildPassageLamps()
