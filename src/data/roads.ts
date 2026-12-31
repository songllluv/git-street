import type { CityModel, Developer } from '../types'
import type { Box2D } from './grid'
import { CITY_BOUND_X, CITY_BOUND_Z } from './grid'
import { PARKED_CARS, carBox } from './parking'

export * from './grid'

/** Axis-aligned footprints of every parked car, shared with walk collision. */
export const CAR_BOXES: readonly Box2D[] = PARKED_CARS.map((car) => carBox(car))

/** Radius of the walker's collision circle (shared by camera, teleports and picking). */
export const WALKER_RADIUS = 0.46

function pushOutOfBox(
  px: number,
  pz: number,
  radius: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  out: { x: number; z: number },
): boolean {
  const nx = Math.max(minX, Math.min(px, maxX))
  const nz = Math.max(minZ, Math.min(pz, maxZ))
  const dx = px - nx
  const dz = pz - nz
  const d2 = dx * dx + dz * dz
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
  return true
}

/** Hero AABB footprint in world XZ, matching Building.tsx's rotated shell. */
export function heroFootprint(dev: Developer): { minX: number; maxX: number; minZ: number; maxZ: number } {
  const halfX = dev.landmark ? dev.width / 2 : dev.depth / 2
  const halfZ = dev.landmark ? dev.depth / 2 : dev.width / 2
  return { minX: dev.x - halfX, maxX: dev.x + halfX, minZ: dev.z - halfZ, maxZ: dev.z + halfZ }
}

/**
 * Resolve a walker's circle against hero towers, generated towers near the
 * candidate position and parked cars (solid, with the same footprint as the
 * rendered body / wheels / lights). Buildings are solid; roads, sidewalks,
 * alleys and gaps between towers stay freely walkable. Runs two relaxation
 * passes.
 */
export function resolveWalkCollision(
  city: CityModel | null,
  devs: Developer[],
  x: number,
  z: number,
  radius: number,
  out: { x: number; z: number },
): void {
  let px = Math.max(-CITY_BOUND_X, Math.min(CITY_BOUND_X, x))
  let pz = Math.max(-CITY_BOUND_Z, Math.min(CITY_BOUND_Z, z))
  out.x = px
  out.z = pz

  for (let pass = 0; pass < 2; pass += 1) {
    let moved = false

    // Parked cars: static AABB list; cheap bounding reject before the slab push.
    for (let i = 0; i < CAR_BOXES.length; i += 1) {
      const b = CAR_BOXES[i]
      if (px < b.minX - radius || px > b.maxX + radius || pz < b.minZ - radius || pz > b.maxZ + radius) continue
      if (pushOutOfBox(px, pz, radius, b.minX, b.maxX, b.minZ, b.maxZ, out)) {
        px = out.x
        pz = out.z
        moved = true
      }
    }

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
