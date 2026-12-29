import type { CityModel, Developer } from '../types'

export interface PickResult {
  kind: 'generated' | 'hero'
  /** generated index for `generated`, curated id for `hero` */
  index: number
}

interface Aabb {
  minX: number
  maxX: number
  minY: number
  maxY: number
  minZ: number
  maxZ: number
}

const PICK_RADIUS = 385

/**
 * Ray–AABB intersection. Returns the entry distance along the ray, or -1 when
 * the box is missed. Rays starting inside a box return 0.
 */
function rayBox(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
): number {
  let tmin = 0
  let tmax = Number.POSITIVE_INFINITY

  if (Math.abs(dx) < 1e-9) {
    if (ox < minX || ox > maxX) return -1
  } else {
    let t1 = (minX - ox) / dx
    let t2 = (maxX - ox) / dx
    if (t1 > t2) {
      const tmp = t1
      t1 = t2
      t2 = tmp
    }
    if (t1 > tmin) tmin = t1
    if (t2 < tmax) tmax = t2
    if (tmin > tmax) return -1
  }

  if (Math.abs(dy) < 1e-9) {
    if (oy < minY || oy > maxY) return -1
  } else {
    let t1 = (minY - oy) / dy
    let t2 = (maxY - oy) / dy
    if (t1 > t2) {
      const tmp = t1
      t1 = t2
      t2 = tmp
    }
    if (t1 > tmin) tmin = t1
    if (t2 < tmax) tmax = t2
    if (tmin > tmax) return -1
  }

  if (Math.abs(dz) < 1e-9) {
    if (oz < minZ || oz > maxZ) return -1
  } else {
    let t1 = (minZ - oz) / dz
    let t2 = (maxZ - oz) / dz
    if (t1 > t2) {
      const tmp = t1
      t1 = t2
      t2 = tmp
    }
    if (t1 > tmin) tmin = t1
    if (t2 < tmax) tmax = t2
    if (tmin > tmax) return -1
  }

  return tmin
}

/**
 * Fast CPU picking for the instanced city. R3F only raycasts the 17 hero hit
 * boxes, so generated towers are picked here with a slab test against their
 * AABBs. Hero boxes are tested too: when a hero is in front of a generated
 * tower, generated picking yields so R3F's own hover / click wins.
 */
export class CityPicker {
  private readonly city: CityModel
  private readonly heroes: Aabb[] = []

  constructor(city: CityModel, curated: Developer[]) {
    this.city = city
    for (const dev of curated) {
      // Matches Building.tsx's R3F hit box: (w + 0.5) × (h + 0.6) × (d + 0.5),
      // rotated ±90° on the street sides and unrotated for the landmark.
      const halfX = dev.landmark ? dev.width / 2 + 0.25 : dev.depth / 2 + 0.25
      const halfZ = dev.landmark ? dev.depth / 2 + 0.25 : dev.width / 2 + 0.25
      this.heroes.push({
        minX: dev.x - halfX,
        maxX: dev.x + halfX,
        minY: 0,
        maxY: dev.height + 0.6,
        minZ: dev.z - halfZ,
        maxZ: dev.z + halfZ,
      })
    }
  }

  pick(
    origin: { x: number; y: number; z: number },
    dir: { x: number; y: number; z: number },
    camX: number,
    camZ: number,
  ): PickResult | null {
    const ox = origin.x
    const oy = origin.y
    const oz = origin.z
    const dx = dir.x
    const dy = dir.y
    const dz = dir.z

    let bestHeroT = Number.POSITIVE_INFINITY
    let bestHero = -1
    for (let i = 0; i < this.heroes.length; i += 1) {
      const b = this.heroes[i]
      const t = rayBox(ox, oy, oz, dx, dy, dz, b.minX, b.minY, b.minZ, b.maxX, b.maxY, b.maxZ)
      if (t >= 0 && t < bestHeroT) {
        bestHeroT = t
        bestHero = i
      }
    }

    const city = this.city
    const x = city.x
    const z = city.z
    const h = city.h
    const w = city.w
    const d = city.d
    let bestGenT = Number.POSITIVE_INFINITY
    let bestGen = -1
    const radiusSq = PICK_RADIUS * PICK_RADIUS

    for (let ci = 0; ci < city.chunks.length; ci += 1) {
      const chunk = city.chunks[ci]
      const cdx = Math.max(chunk.minX - camX, 0, camX - chunk.maxX)
      const cdz = Math.max(chunk.minZ - camZ, 0, camZ - chunk.maxZ)
      if (cdx * cdx + cdz * cdz > radiusSq) continue

      const ct = rayBox(
        ox,
        oy,
        oz,
        dx,
        dy,
        dz,
        chunk.minX - 6,
        0,
        chunk.minZ - 6,
        chunk.maxX + 6,
        140,
        chunk.maxZ + 6,
      )
      if (ct < 0) continue
      if (bestHero >= 0 && ct > bestHeroT && bestHeroT < bestGenT) continue

      const indices = chunk.indices
      for (let k = 0; k < indices.length; k += 1) {
        const g = indices[k]
        const gx = x[g]
        const gz = z[g]
        const halfW = w[g] * 0.5
        const halfD = d[g] * 0.5
        const t = rayBox(
          ox,
          oy,
          oz,
          dx,
          dy,
          dz,
          gx - halfW,
          0,
          gz - halfD,
          gx + halfW,
          h[g],
          gz + halfD,
        )
        if (t >= 0 && t < bestGenT) {
          // A hero in front wins even if a tiny AABB sliver is closer.
          if (bestHero >= 0 && bestHeroT <= t + 0.35) continue
          bestGenT = t
          bestGen = g
        }
      }
    }

    if (bestHero >= 0 && (bestGen < 0 || bestHeroT <= bestGenT + 0.35)) {
      return { kind: 'hero', index: bestHero }
    }
    if (bestGen >= 0) return { kind: 'generated', index: bestGen }
    return null
  }
}
