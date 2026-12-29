import { clamp } from './random'

export interface GeneratedInspectMetrics {
  /** horizontal camera distance from the tower, along the outward radial */
  radius: number
  /** camera height */
  cameraY: number
  /** look-at height */
  lookY: number
  /** field of view while inspecting a generated tower */
  fov: number
  /** neighbours within this XZ radius dissolve to give the tower a clear pocket */
  focusRadius: number
}

/**
 * Drone-style dossier shot for a generated tower. The camera stands outside
 * the cleared pocket along the radial from the street origin and looks back
 * inward, so the lit city forms the backdrop behind the tower.
 *
 * The camera stays at least 20 m inside `focusRadius` for every tower (and
 * for every orbit angle), so orbiting can never push it inside a neighbouring
 * tower that is still solid. The vertical framing fits roofs up to ~106 m:
 * `radius` and `fov` leave headroom above the tallest generated towers while
 * `lookY` follows the tower's midpoint.
 */
export function generatedInspectMetrics(height: number): GeneratedInspectMetrics {
  const radius = clamp(12 + height, 22, 100)
  const cameraY = clamp(8 + height * 0.34, 10, 44)
  const lookY = clamp(height * 0.5, 4.5, 52)
  return {
    radius,
    cameraY,
    lookY,
    fov: 62,
    focusRadius: radius + 22,
  }
}
