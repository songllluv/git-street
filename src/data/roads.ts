import {
  CITY_BLOCK_D,
  CITY_BLOCK_W,
  CITY_PITCH_X,
  CITY_PITCH_Z,
  ROAD_HALF,
  STREET_HALF_LENGTH,
} from './snapshot'
import type { CityModel, Developer } from '../types'

/**
 * Manhattan-style road grid shared by the ground shader, the wet puddle mask,
 * parked cars, the HUD and the walk-through collision system.
 *
 * Generated blocks are centred on (c * PITCH_X, r * PITCH_Z). The asphalt
 * avenues and cross streets run through the 8 m gaps between them:
 *   N-S avenue centres: x = (c + 0.5) * PITCH_X   (… -94.8, -31.6, 31.6, 94.8 …)
 *   E-W street centres: z = (r + 0.5) * PITCH_Z   (… -86.0, -51.6, -17.2, 17.2 …)
 * Every block is also split by a narrow N-S service alley.
 */
export const GRID_ROAD_HALF = 3.5
export const ALLEY_HALF = 1.7
export const MAIN_ROAD_NORTH_END = -124.4
/** Practical roaming boundary for the on-foot city explorer. */
export const CITY_BOUND_X = 640
export const CITY_BOUND_Z = 640
/** Height of the city ground plane used by collision / props. */
export const GROUND_Y = 0

export const CITY_PX = CITY_PITCH_X
export const CITY_PZ = CITY_PITCH_Z
export const BLOCK_W = CITY_BLOCK_W
export const BLOCK_D = CITY_BLOCK_D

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

/** Centre-column blocks only exist beyond the curated street corridor. */
export function blockExists(col: number, row: number): boolean {
  return col !== 0 || Math.abs(row) >= 5
}

export function inMainRoad(x: number, z: number): boolean {
  return Math.abs(x) <= ROAD_HALF && z >= MAIN_ROAD_NORTH_END && z <= STREET_HALF_LENGTH
}

export function inLandmarkPlaza(x: number, z: number): boolean {
  return Math.abs(x) <= 18 && z >= -116 && z <= -88
}

export function inGridAvenue(x: number, z: number): boolean {
  return avenueDist(x) <= GRID_ROAD_HALF && Math.abs(z) <= CITY_BOUND_Z && Math.abs(x) <= CITY_BOUND_X
}

export function inGridStreet(x: number, z: number): boolean {
  return streetDist(z) <= GRID_ROAD_HALF && Math.abs(x) <= CITY_BOUND_X && Math.abs(z) <= CITY_BOUND_Z
}

/** Narrow N-S service alley through the middle of every generated block. */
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

function pushOutOfBox(
  px: number,
  pz: number,
  radius: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  out: CircleHit,
): boolean {
  const nx = Math.max(minX, Math.min(px, maxX))
  const nz = Math.max(minZ, Math.min(pz, maxZ))
  let dx = px - nx
  let dz = pz - nz
  let d2 = dx * dx + dz * dz
  if (d2 >= radius * radius) return false
  if (d2 > 1e-8) {
    const d = Math.sqrt(d2)
    const push = radius - d
    out.x = px + (dx / d) * push
    out.z = pz + (dz / d) * push
    return true
  }
  // Centre is inside the box: exit through the nearest face.
  const left = px - minX
  const right = maxX - px
  const back = pz - minZ
  const front = maxZ - pz
  const m = Math.min(left, right, back, front)
  out.x = px
  out.z = pz
  if (m === left) out.x = minX - radius
  else if (m === right) out.x = maxX + radius
  else if (m === back) out.z = minZ - radius
  else out.z = maxZ + radius
  void dx
  void dz
  return true
}

/** Hero AABB footprint in world XZ, matching Building.tsx's rotated shell. */
export function heroFootprint(dev: Developer): { minX: number; maxX: number; minZ: number; maxZ: number } {
  const halfX = dev.landmark ? dev.width / 2 : dev.depth / 2
  const halfZ = dev.landmark ? dev.depth / 2 : dev.width / 2
  return { minX: dev.x - halfX, maxX: dev.x + halfX, minZ: dev.z - halfZ, maxZ: dev.z + halfZ }
}

/**
 * Resolve a walker's circle against hero towers and generated towers near the
 * candidate position. Buildings are solid; roads, sidewalks, alleys and gaps
 * between towers stay freely walkable. Runs two relaxation passes.
 */
export function resolveWalkCollision(
  city: CityModel | null,
  devs: Developer[],
  x: number,
  z: number,
  radius: number,
  out: CircleHit,
): void {
  let px = Math.max(-CITY_BOUND_X, Math.min(CITY_BOUND_X, x))
  let pz = Math.max(-CITY_BOUND_Z, Math.min(CITY_BOUND_Z, z))
  out.x = px
  out.z = pz

  for (let pass = 0; pass < 2; pass += 1) {
    let moved = false
    for (const dev of devs) {
      const f = heroFootprint(dev)
      if (px < f.minX - radius || px > f.maxX + radius || pz < f.minZ - radius || pz > f.maxZ + radius) continue
      if (pushOutOfBox(px, pz, radius, f.minX, f.maxX, f.minZ, f.maxZ, out)) {
        px = out.x
        pz = out.z
        moved = true
      }
    }
    if (city) {
      const cx = city.x
      const cz = city.z
      const cw = city.w
      const cd = city.d
      for (let ci = 0; ci < city.chunks.length; ci += 1) {
        const chunk = city.chunks[ci]
        if (px < chunk.minX - 6 || px > chunk.maxX + 6 || pz < chunk.minZ - 6 || pz > chunk.maxZ + 6) continue
        const indices = chunk.indices
        for (let k = 0; k < indices.length; k += 1) {
          const g = indices[k]
          const halfW = cw[g] * 0.5 + radius
          const halfD = cd[g] * 0.5 + radius
          const dx = px - cx[g]
          if (dx < -halfW || dx > halfW) continue
          const dz = pz - cz[g]
          if (dz < -halfD || dz > halfD) continue
          // Cheap separation inside a small tolerance is handled by the slab push.
          const minX = cx[g] - cw[g] * 0.5
          const maxX = cx[g] + cw[g] * 0.5
          const minZ = cz[g] - cd[g] * 0.5
          const maxZ = cz[g] + cd[g] * 0.5
          if (pushOutOfBox(px, pz, radius, minX, maxX, minZ, maxZ, out)) {
            px = out.x
            pz = out.z
            moved = true
          }
        }
      }
    }
    if (!moved) break
    px = Math.max(-CITY_BOUND_X, Math.min(CITY_BOUND_X, px))
    pz = Math.max(-CITY_BOUND_Z, Math.min(CITY_BOUND_Z, pz))
  }
  out.x = px
  out.z = pz
}
