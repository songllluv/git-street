import { hashString, mulberry32 } from '../lib/random'
import {
  CITY_BOUND_X,
  CITY_BOUND_Z,
  GRID_ROAD_HALF,
  PLAZA_HALF_X,
  PLAZA_MAX_Z,
  PLAZA_MIN_Z,
  ZEBRA_BAND_OUTER,
  avenueCenter,
  avenueDist,
  streetCenter,
  streetDist,
  type Box2D,
} from './grid'
import { ARCH_Z, FRONT_X, ROAD_HALF } from './snapshot'

// Zebra geometry lives in grid.ts so Street.tsx, CityGround.tsx and parking
// all consume the exact same numbers.
export {
  MAIN_ZEBRA_OFFSET,
  ZEBRA_BAND_INNER,
  ZEBRA_BAND_OUTER,
  ZEBRA_BAR_LENGTH,
  ZEBRA_BAR_STEP,
  ZEBRA_BAR_WIDTH,
} from './grid'

/**
 * Static parked neon cars (street dressing, no moving traffic).
 *
 * Every car is generated from the shared grid helpers so the layout follows
 * the 1.5× passages automatically. All cars park inside a carriageway with a
 * clear asphalt margin, and candidates are rejected when their full footprint
 * would touch a junction, a zebra crossing, the landmark plaza, the entrance
 * arch, another car, or the main-street furniture strip. The same deterministic
 * footprints are used by `resolveWalkCollision` so players bump into parked
 * cars instead of walking through them.
 */
export interface ParkedCar {
  x: number
  z: number
  yaw: number
  paint: string
  glow: string
  kind: 'main' | 'avenue' | 'street'
}

/** Body 1.82 × 4.2 m, wheels reach ±1.04 m, lights reach ±2.14 m. */
export const CAR_HALF_W = 1.06
export const CAR_HALF_L = 2.18

export const CAR_PAINTS = ['#2ee6ff', '#ff3d8f', '#dfe8ff', '#ffb347', '#c8ff3d', '#39a7ff', '#b388ff', '#ff5d5d', '#8a94b8', '#f2f4ff', '#56d6b0', '#ff8a5c']
export const CAR_GLOWS = ['#2ee6ff', '#ff2e88', '#c8ff3d', '#7fd4ff', '#ffb347', '#b388ff']

/** Axis-aligned ground footprint of a parked car (also its collision box). */
export function carBox(car: Pick<ParkedCar, 'x' | 'z' | 'yaw'>): Box2D {
  const c = Math.abs(Math.cos(car.yaw))
  const s = Math.abs(Math.sin(car.yaw))
  const hx = c * CAR_HALF_W + s * CAR_HALF_L
  const hz = s * CAR_HALF_W + c * CAR_HALF_L
  return { minX: car.x - hx, maxX: car.x + hx, minZ: car.z - hz, maxZ: car.z + hz }
}

// Clearances include the maximum parking jitter (0.55 m) plus a 0.2 m safety
// margin, so even a jittered bumper never reaches a zebra crossing.
// `MAIN_ZEBRA_OFFSET` is imported above and re-exported for the street renderer.
const JUNCTION_MARGIN = 0.55 + 0.2
/** Distance a car centre keeps from an avenue centre to clear junction + zebra. */
export const AVENUE_JUNCTION_CLEAR = ZEBRA_BAND_OUTER + CAR_HALF_L + JUNCTION_MARGIN
/** Distance a car centre keeps from a cross-street centre to clear junction + zebra. */
export const STREET_JUNCTION_CLEAR = ZEBRA_BAND_OUTER + CAR_HALF_L + JUNCTION_MARGIN
/** Main-street cars clear every 3D crossing plus the landmark forecourt. */
const MAIN_STREET_CLEAR = ZEBRA_BAND_OUTER + CAR_HALF_L + 0.45 + 0.2
const MAIN_ARCH_CLEAR = CAR_HALF_L + 1.02
const MAIN_MIN_Z = PLAZA_MAX_Z
const MAIN_MAX_Z = 126

const MAX_CARS = 180
const CAR_SPACING = 0.25

function overlaps(a: Box2D, b: Box2D, margin = 0): boolean {
  return (
    a.minX < b.maxX + margin &&
    a.maxX + margin > b.minX &&
    a.minZ < b.maxZ + margin &&
    a.maxZ + margin > b.minZ
  )
}

/** Curb parking offset from a carriageway centre: outer wheel sits ~0.3 m off the curb. */
const CURB_OFFSET = ROAD_HALF - 0.35 - CAR_HALF_W
const GRID_CURB_OFFSET = GRID_ROAD_HALF - 0.25 - CAR_HALF_W

export function buildParkedCars(): ParkedCar[] {
  const rng = mulberry32(hashString('git-street-parked-cars-v3'))
  const cars: ParkedCar[] = []
  const boxes: Box2D[] = []
  const acceptedAt = new Map<ParkedCar, number>()

  const push = (x: number, z: number, yaw: number, kind: ParkedCar['kind'], weight: number): void => {
    const paint = CAR_PAINTS[Math.floor(rng() * CAR_PAINTS.length)]
    const glow = CAR_GLOWS[Math.floor(rng() * CAR_GLOWS.length)]
    const car: ParkedCar = { x, z, yaw, paint, glow, kind }
    const box = carBox(car)

    // Every footprint stays fully inside its carriageway with an asphalt margin.
    if (kind === 'main' && Math.abs(x) + CAR_HALF_W > ROAD_HALF - 0.1) return
    if (kind === 'avenue' && avenueDist(x) + CAR_HALF_W > GRID_ROAD_HALF - 0.1) return
    if (kind === 'street' && streetDist(z) + CAR_HALF_W > GRID_ROAD_HALF - 0.1) return

    // Keep clear of the landmark plaza and the roaming bounds.
    if (
      box.maxX > -PLAZA_HALF_X - 1 &&
      box.minX < PLAZA_HALF_X + 1 &&
      box.maxZ > PLAZA_MIN_Z - 1 &&
      box.minZ < PLAZA_MAX_Z + 1
    ) {
      return
    }
    if (Math.abs(x) > CITY_BOUND_X - 8 || Math.abs(z) > CITY_BOUND_Z - 8) return
    for (let i = 0; i < boxes.length; i += 1) {
      if (overlaps(box, boxes[i], CAR_SPACING)) return
    }
    boxes.push(box)
    cars.push(car)
    acceptedAt.set(car, Math.hypot(x, z + 10) + weight + rng() * 120)
  }

  // 1. Main boulevard: parallel parking along both curbs, clear of junctions,
  //    zebra crossings, the entrance arch approach and the landmark forecourt.
  for (const side of [-1, 1] as const) {
    for (let z = MAIN_MIN_Z + 2.2; z <= MAIN_MAX_Z; z += 5.8) {
      if (streetDist(z) < MAIN_STREET_CLEAR) continue
      if (Math.abs(z - ARCH_Z) < MAIN_ARCH_CLEAR) continue
      if (rng() > 0.72) continue
      push(
        side * CURB_OFFSET + (rng() - 0.5) * 0.06,
        z + (rng() - 0.5) * 0.9,
        side > 0 ? 0 : Math.PI,
        'main',
        0,
      )
    }
  }

  // 2. N-S avenues: curb parking either side, strictly inside the block stretches.
  for (let c = -8; c <= 7; c += 1) {
    const ax = avenueCenter(c)
    for (const side of [-1, 1] as const) {
      for (let z = -330; z <= 330; z += 11.0) {
        if (streetDist(z) < STREET_JUNCTION_CLEAR) continue
        if (rng() > 0.3) continue
        push(
          ax + side * GRID_CURB_OFFSET + (rng() - 0.5) * 0.06,
          z + (rng() - 0.5) * 1.1,
          side > 0 ? 0 : Math.PI,
          'avenue',
          28,
        )
      }
    }
  }

  // 3. E-W cross streets: parking either side between avenues, kept off the
  //    main boulevard junction, its crossings and the hero frontage strip.
  for (let r = -9; r <= 8; r += 1) {
    const sz = streetCenter(r)
    for (const side of [-1, 1] as const) {
      for (let x = -330; x <= 330; x += 11.4) {
        if (Math.abs(x) < FRONT_X + CAR_HALF_L + 0.6) continue
        if (avenueDist(x) < AVENUE_JUNCTION_CLEAR) continue
        if (rng() > 0.24) continue
        push(
          x + (rng() - 0.5) * 1.1,
          sz + side * GRID_CURB_OFFSET + (rng() - 0.5) * 0.06,
          side < 0 ? -Math.PI / 2 : Math.PI / 2,
          'street',
          18,
        )
      }
    }
  }

  cars.sort((a, b) => (acceptedAt.get(a) ?? 0) - (acceptedAt.get(b) ?? 0))
  return cars.slice(0, MAX_CARS)
}

/** Deterministic list shared by the renderer and the walk-through collision. */
export const PARKED_CARS: ParkedCar[] = buildParkedCars()
