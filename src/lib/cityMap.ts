import type { CityModel, Developer } from '../types'
import {
  CITY_BOUND_X,
  CITY_BOUND_Z,
  MAIN_ROAD_NORTH_END,
  PLAZA_HALF_X,
  PLAZA_MAX_Z,
  PLAZA_MIN_Z,
  avenueCenter,
  blockExists,
  streetCenter,
} from '../data/grid'
import {
  CITY_BLOCK_D,
  CITY_BLOCK_W,
  CITY_PITCH_X,
  CITY_PITCH_Z,
  LANDMARK_FRONT_Z,
  LANDMARK_Z,
  ROAD_HALF,
  SIDEWALK_OUTER,
  STREET_HALF_LENGTH,
  WALK_START_Z,
} from '../data/snapshot'
import { PARKED_CARS, carBox } from '../data/parking'
import { heroFootprint } from '../data/roads'
import { intToHex } from '../data/curated'
import { playerPose } from './controls'

/** Half-extent of the square map view in metres (the roam boundary is ±640 m). */
export const MAP_HALF = 660

export interface TeleportPose {
  x: number
  z: number
  yaw: number
  pitch: number
}

export interface MapPoi extends TeleportPose {
  id: string
  label: string
  sub: string
}

/** Curated quick-travel landmarks (world XZ + the view they should land with). */
export const MAP_POIS: MapPoi[] = [
  { id: 'entrance', label: '夜街入口', sub: '霓虹牌楼', x: 0, z: WALK_START_Z + 8, yaw: 0, pitch: 0.05 },
  { id: 'heart', label: '街心', sub: '主街中段', x: 2, z: 40, yaw: 0, pitch: 0.06 },
  { id: 'junction', label: '十字路口', sub: '大道 × 横街', x: avenueCenter(0), z: streetCenter(0), yaw: Math.PI / 2, pitch: 0.05 },
  { id: 'landmark', label: '总店前', sub: 'Git City 总店', x: 0, z: LANDMARK_FRONT_Z + 32, yaw: 0, pitch: 0.36 },
]

/** Where to stand and where to look when teleporting in front of a street-front building. */
export function heroTeleportPose(dev: Developer): TeleportPose {
  if (dev.landmark) {
    return { x: 0, z: LANDMARK_FRONT_Z + 32, yaw: 0, pitch: 0.36 }
  }
  const side = dev.side === 1 ? 1 : -1
  return {
    // Inside the parked-car lane (cars occupy |x| 8.03…10.15), facing the sign.
    x: side * (ROAD_HALF - 3.9),
    z: dev.z,
    yaw: -side * Math.PI * 0.5,
    pitch: 0.14,
  }
}

/** Heading for a free map click: look back toward the boulevard / landmark axis. */
export function poseForMapClick(x: number, z: number): { yaw: number; pitch: number } {
  const d = Math.hypot(x, z)
  if (d < 46) return { yaw: 0, pitch: 0.04 }
  // forward = (-sin yaw, -cos yaw); wanting forward = (-x, -z) / d gives atan2(x, z).
  return { yaw: Math.atan2(x, z), pitch: 0.03 }
}

export interface MapHover {
  /** world coordinates under the pointer */
  worldX: number
  worldZ: number
  /** CSS pixel position inside the map square */
  px: number
  py: number
  heroId: number | null
  poiId: string | null
}

export function worldToMapPx(worldX: number, worldZ: number, size: number): [number, number] {
  return [(worldX / MAP_HALF) * size * 0.5 + size * 0.5, (worldZ / MAP_HALF) * size * 0.5 + size * 0.5]
}

export function mapPxToWorld(px: number, py: number, size: number): [number, number] {
  return [(px / size - 0.5) * 2 * MAP_HALF, (py / size - 0.5) * 2 * MAP_HALF]
}

const HERO_HIT_PX = 9
const POI_HIT_PX = 11

/** Hit-test the pointer (CSS px inside the square) against heroes, then POI markers. */
export function pickMapHover(px: number, py: number, size: number, devs: Developer[]): MapHover {
  const [worldX, worldZ] = mapPxToWorld(px, py, size)
  let heroId: number | null = null
  let best = HERO_HIT_PX * HERO_HIT_PX
  for (const dev of devs) {
    const [hx, hy] = worldToMapPx(dev.x, dev.z, size)
    const d2 = (hx - px) * (hx - px) + (hy - py) * (hy - py)
    if (d2 <= best) {
      best = d2
      heroId = dev.id
    }
  }
  let poiId: string | null = null
  if (heroId === null) {
    let bestPoi = POI_HIT_PX * POI_HIT_PX
    for (const poi of MAP_POIS) {
      const [ox, oy] = worldToMapPx(poi.x, poi.z, size)
      const d2 = (ox - px) * (ox - px) + (oy - py) * (oy - py)
      if (d2 <= bestPoi) {
        bestPoi = d2
        poiId = poi.id
      }
    }
  }
  return { worldX, worldZ, px, py, heroId, poiId }
}

const MAP_FONT = '"JetBrains Mono Variable", Consolas, monospace'
const BLOCK_HALF_W = CITY_BLOCK_W / 2
const BLOCK_HALF_D = CITY_BLOCK_D / 2

/**
 * Paint the static city layer (blocks, generated towers in their accent colours,
 * curated street-front heroes, landmark, plaza, boulevard, parked cars, POI
 * markers, compass and scale) into an offscreen canvas. Runs once per map open
 * or resize; the live player marker and hover reticle are drawn on top each frame.
 */
export function paintStaticCity(
  canvas: HTMLCanvasElement,
  size: number,
  dpr: number,
  devs: Developer[],
  city: CityModel | null,
): void {
  canvas.width = Math.max(1, Math.round(size * dpr))
  canvas.height = Math.max(1, Math.round(size * dpr))
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

  const s = size
  const pxPerM = s / (MAP_HALF * 2)
  const tx = (x: number) => (x / MAP_HALF) * s * 0.5 + s * 0.5
  const tz = (z: number) => (z / MAP_HALF) * s * 0.5 + s * 0.5

  // ── asphalt + a cold glow centred on the boulevard ─────────────────────────
  ctx.fillStyle = '#05060f'
  ctx.fillRect(0, 0, s, s)
  const glow = ctx.createRadialGradient(tx(0), tz(-20), 0, tx(0), tz(-20), s * 0.64)
  glow.addColorStop(0, 'rgba(46, 110, 255, 0.11)')
  glow.addColorStop(0.45, 'rgba(30, 60, 160, 0.045)')
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, s, s)

  const cols = Math.ceil(MAP_HALF / CITY_PITCH_X) + 1
  const rows = Math.ceil(MAP_HALF / CITY_PITCH_Z) + 1

  // ── block beds; the gaps between them are the avenue / street asphalt ──────
  ctx.fillStyle = 'rgba(18, 24, 50, 0.94)'
  for (let c = -cols; c <= cols; c += 1) {
    for (let r = -rows; r <= rows; r += 1) {
      if (!blockExists(c, r)) continue
      const bx = c * CITY_PITCH_X
      const bz = r * CITY_PITCH_Z
      if (Math.abs(bx) - BLOCK_HALF_W > MAP_HALF || Math.abs(bz) - BLOCK_HALF_D > MAP_HALF) continue
      ctx.fillRect(tx(bx - BLOCK_HALF_W), tz(bz - BLOCK_HALF_D), CITY_BLOCK_W * pxPerM, CITY_BLOCK_D * pxPerM)
    }
  }

  // ── parked cars (warm specks along the curbs) ───────────────────────────────
  ctx.fillStyle = 'rgba(255, 214, 120, 0.42)'
  for (const car of PARKED_CARS) {
    const b = carBox(car)
    if (b.maxX < -MAP_HALF || b.minX > MAP_HALF || b.maxZ < -MAP_HALF || b.minZ > MAP_HALF) continue
    ctx.fillRect(
      tx(b.minX),
      tz(b.minZ),
      Math.max(1, (b.maxX - b.minX) * pxPerM),
      Math.max(1, (b.maxZ - b.minZ) * pxPerM),
    )
  }

  // ── generated towers as a neon mosaic in their own accent colours ──────────
  if (city && city.generatedCount > 0) {
    const gx = city.x
    const gz = city.z
    const gw = city.w
    const gd = city.d
    const gc = city.accentHex
    const n = city.generatedCount
    const edge = MAP_HALF + 10
    for (let g = 0; g < n; g += 1) {
      const bx = gx[g]
      const bz = gz[g]
      if (bx < -edge || bx > edge || bz < -edge || bz > edge) continue
      const bw = Math.max(1.1, gw[g] * pxPerM)
      const bd = Math.max(1.1, gd[g] * pxPerM)
      ctx.globalAlpha = 0.6
      ctx.fillStyle = intToHex(gc[g])
      ctx.fillRect(tx(bx) - bw * 0.5, tz(bz) - bd * 0.5, bw, bd)
    }
    ctx.globalAlpha = 1
  }

  // ── service alleys through every block ─────────────────────────────────────
  ctx.strokeStyle = 'rgba(46, 230, 255, 0.22)'
  ctx.lineWidth = 0.8
  for (let c = -cols; c <= cols; c += 1) {
    for (let r = -rows; r <= rows; r += 1) {
      if (!blockExists(c, r)) continue
      const bx = c * CITY_PITCH_X
      const bz = r * CITY_PITCH_Z
      if (Math.abs(bx) > MAP_HALF || Math.abs(bz) > MAP_HALF) continue
      ctx.beginPath()
      ctx.moveTo(tx(bx), tz(bz - BLOCK_HALF_D + 1.5))
      ctx.lineTo(tx(bx), tz(bz + BLOCK_HALF_D - 1.5))
      ctx.stroke()
    }
  }

  // ── grid avenue / street lane lines ────────────────────────────────────────
  ctx.strokeStyle = 'rgba(46, 230, 255, 0.15)'
  ctx.lineWidth = 0.8
  ctx.setLineDash([3, 5])
  for (let c = -cols; c <= cols; c += 1) {
    const x = avenueCenter(c)
    if (Math.abs(x) > MAP_HALF - 2) continue
    ctx.beginPath()
    ctx.moveTo(tx(x), tz(-MAP_HALF))
    ctx.lineTo(tx(x), tz(MAP_HALF))
    ctx.stroke()
  }
  for (let r = -rows; r <= rows; r += 1) {
    const z = streetCenter(r)
    if (Math.abs(z) > MAP_HALF - 2) continue
    ctx.beginPath()
    ctx.moveTo(tx(-MAP_HALF), tz(z))
    ctx.lineTo(tx(MAP_HALF), tz(z))
    ctx.stroke()
  }
  ctx.setLineDash([])

  // ── main boulevard, sidewalks, landmark plaza ──────────────────────────────
  ctx.fillStyle = 'rgba(46, 230, 255, 0.09)'
  ctx.fillRect(
    tx(-ROAD_HALF),
    tz(MAIN_ROAD_NORTH_END),
    ROAD_HALF * 2 * pxPerM,
    (STREET_HALF_LENGTH - MAIN_ROAD_NORTH_END) * pxPerM,
  )
  ctx.fillStyle = 'rgba(166, 184, 255, 0.075)'
  const walkW = (SIDEWALK_OUTER - ROAD_HALF) * pxPerM
  ctx.fillRect(tx(-SIDEWALK_OUTER), tz(-STREET_HALF_LENGTH), walkW, STREET_HALF_LENGTH * 2 * pxPerM)
  ctx.fillRect(tx(ROAD_HALF), tz(-STREET_HALF_LENGTH), walkW, STREET_HALF_LENGTH * 2 * pxPerM)

  // Amber centre line down the boulevard.
  ctx.strokeStyle = 'rgba(255, 190, 80, 0.6)'
  ctx.lineWidth = 1.2
  ctx.setLineDash([5, 4])
  ctx.beginPath()
  ctx.moveTo(tx(0), tz(MAIN_ROAD_NORTH_END))
  ctx.lineTo(tx(0), tz(STREET_HALF_LENGTH))
  ctx.stroke()
  ctx.setLineDash([])

  // Landmark plaza.
  ctx.fillStyle = 'rgba(200, 255, 61, 0.08)'
  ctx.strokeStyle = 'rgba(200, 255, 61, 0.34)'
  ctx.lineWidth = 0.9
  const plazaX = tx(-PLAZA_HALF_X)
  const plazaZ = tz(PLAZA_MIN_Z)
  const plazaW = PLAZA_HALF_X * 2 * pxPerM
  const plazaD = (PLAZA_MAX_Z - PLAZA_MIN_Z) * pxPerM
  ctx.fillRect(plazaX, plazaZ, plazaW, plazaD)
  ctx.strokeRect(plazaX + 0.5, plazaZ + 0.5, plazaW - 1, plazaD - 1)

  // ── curated street-front heroes + landmark ─────────────────────────────────
  for (const dev of devs) {
    const f = heroFootprint(dev)
    const x0 = tx(f.minX)
    const z0 = tz(f.minZ)
    const ww = Math.max(2.2, (f.maxX - f.minX) * pxPerM)
    const dd = Math.max(2.2, (f.maxZ - f.minZ) * pxPerM)
    ctx.save()
    ctx.shadowColor = dev.accent
    ctx.shadowBlur = 7
    ctx.fillStyle = dev.accent
    ctx.fillRect(x0, z0, ww, dd)
    ctx.restore()
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)'
    ctx.lineWidth = 0.7
    ctx.strokeRect(x0 + 0.35, z0 + 0.35, ww - 0.7, dd - 0.7)
  }

  // Landmark caption just above the tower (toward the top of the map = north).
  {
    const lx = tx(0)
    const ly = tz(LANDMARK_Z) - Math.max(10, 12 * pxPerM) - 4
    const label = 'GIT CITY 总店'
    ctx.font = `700 9px ${MAP_FONT}`
    ctx.textAlign = 'center'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = 'rgba(4, 6, 15, 0.95)'
    ctx.lineWidth = 3
    ctx.strokeText(label, lx, ly)
    ctx.fillStyle = '#d9ff7a'
    ctx.fillText(label, lx, ly)
    ctx.textAlign = 'left'
  }

  // ── POI diamonds + labels ──────────────────────────────────────────────────
  for (const poi of MAP_POIS) {
    const x = tx(poi.x)
    const y = tz(poi.z)
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(Math.PI / 4)
    ctx.fillStyle = '#05060f'
    ctx.fillRect(-4.6, -4.6, 9.2, 9.2)
    ctx.strokeStyle = 'rgba(46, 230, 255, 0.95)'
    ctx.lineWidth = 1.4
    ctx.strokeRect(-4.6, -4.6, 9.2, 9.2)
    ctx.restore()

    ctx.font = `600 9px ${MAP_FONT}`
    const tw = ctx.measureText(poi.label).width
    let lx = x + 9
    if (lx + tw > s - 4) lx = x - 9 - tw
    const ly = Math.max(12, Math.min(s - 5, y + 3))
    ctx.lineJoin = 'round'
    ctx.strokeStyle = 'rgba(4, 6, 15, 0.94)'
    ctx.lineWidth = 3
    ctx.strokeText(poi.label, lx, ly)
    ctx.fillStyle = '#7fe9ff'
    ctx.fillText(poi.label, lx, ly)
  }

  // ── roam boundary (±640 m) ─────────────────────────────────────────────────
  ctx.setLineDash([4, 4])
  ctx.strokeStyle = 'rgba(166, 184, 255, 0.36)'
  ctx.lineWidth = 1
  ctx.strokeRect(
    tx(-CITY_BOUND_X) + 0.5,
    tz(-CITY_BOUND_Z) + 0.5,
    CITY_BOUND_X * 2 * pxPerM - 1,
    CITY_BOUND_Z * 2 * pxPerM - 1,
  )
  ctx.setLineDash([])

  // ── compass (top-left) ─────────────────────────────────────────────────────
  const compX = 23
  const compY = 25
  ctx.fillStyle = 'rgba(5, 7, 18, 0.74)'
  ctx.beginPath()
  ctx.arc(compX, compY, 14, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = 'rgba(166, 184, 255, 0.32)'
  ctx.lineWidth = 1
  ctx.stroke()
  ctx.fillStyle = '#c8ff3d'
  ctx.beginPath()
  ctx.moveTo(compX, compY - 9.5)
  ctx.lineTo(compX + 3.4, compY + 1)
  ctx.lineTo(compX, compY - 1.4)
  ctx.lineTo(compX - 3.4, compY + 1)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = 'rgba(200, 210, 255, 0.72)'
  ctx.font = `600 7px ${MAP_FONT}`
  ctx.textAlign = 'center'
  ctx.fillText('N', compX, compY + 10)
  ctx.textAlign = 'left'

  // ── scale bar (bottom-left) ────────────────────────────────────────────────
  const bar = 100 * pxPerM
  const barX = 16
  const barY = s - 24
  ctx.fillStyle = 'rgba(5, 7, 18, 0.74)'
  ctx.fillRect(barX - 6, barY - 14, bar + 42, 22)
  ctx.strokeStyle = 'rgba(200, 210, 255, 0.82)'
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.moveTo(barX, barY - 4)
  ctx.lineTo(barX, barY + 3)
  ctx.moveTo(barX, barY)
  ctx.lineTo(barX + bar, barY)
  ctx.moveTo(barX + bar, barY - 4)
  ctx.lineTo(barX + bar, barY + 3)
  ctx.stroke()
  ctx.fillStyle = 'rgba(200, 210, 255, 0.88)'
  ctx.font = `600 8px ${MAP_FONT}`
  ctx.fillText('100 m', barX + bar + 5, barY + 3)
}

/**
 * Draw the animated overlay (hover reticle and the player's position marker with
 * view cone) on top of the cached static city. Called every animation frame
 * while the map is open; the canvas context must already be scaled to CSS px.
 */
export function drawMapOverlay(
  ctx: CanvasRenderingContext2D,
  size: number,
  hover: MapHover | null,
  hoverHeroId: number | null,
  devs: Developer[],
  timeMs: number,
): void {
  const s = size
  const tx = (x: number) => (x / MAP_HALF) * s * 0.5 + s * 0.5
  const tz = (z: number) => (z / MAP_HALF) * s * 0.5 + s * 0.5

  // ── hover target ring / free cursor reticle ────────────────────────────────
  let ring: { x: number; z: number; radius: number; color: string } | null = null
  const hoveredHero = hover?.heroId ?? null
  if (hoveredHero !== null && devs[hoveredHero]) {
    const dev = devs[hoveredHero]
    ring = { x: tx(dev.x), z: tz(dev.z), radius: 10, color: dev.accent }
  } else if (hover?.poiId) {
    const poi = MAP_POIS.find((p) => p.id === hover.poiId)
    if (poi) ring = { x: tx(poi.x), z: tz(poi.z), radius: 11, color: 'rgba(46, 230, 255, 0.95)' }
  } else if (hoverHeroId !== null && devs[hoverHeroId]) {
    // Sidebar row hover: ring the matching building on the map.
    const dev = devs[hoverHeroId]
    ring = { x: tx(dev.x), z: tz(dev.z), radius: 10, color: dev.accent }
  }

  if (ring) {
    const pulse = 0.5 + 0.5 * Math.sin(timeMs * 0.006)
    ctx.strokeStyle = ring.color
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.arc(ring.x, ring.z, ring.radius, 0, Math.PI * 2)
    ctx.stroke()
    ctx.globalAlpha = 0.5 - 0.3 * pulse
    ctx.beginPath()
    ctx.arc(ring.x, ring.z, ring.radius + 3 + pulse * 4, 0, Math.PI * 2)
    ctx.stroke()
    ctx.globalAlpha = 1
  } else if (hover) {
    // Free cursor: faint crosshair lines across the whole map + a small reticle.
    ctx.strokeStyle = 'rgba(200, 210, 255, 0.2)'
    ctx.lineWidth = 1
    ctx.setLineDash([2, 4])
    ctx.beginPath()
    ctx.moveTo(hover.px + 0.5, 0)
    ctx.lineTo(hover.px + 0.5, s)
    ctx.moveTo(0, hover.py + 0.5)
    ctx.lineTo(s, hover.py + 0.5)
    ctx.stroke()
    ctx.setLineDash([])

    ctx.strokeStyle = 'rgba(210, 224, 255, 0.92)'
    ctx.lineWidth = 1.4
    ctx.beginPath()
    ctx.arc(hover.px, hover.py, 6, 0, Math.PI * 2)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(hover.px - 9.5, hover.py)
    ctx.lineTo(hover.px - 3, hover.py)
    ctx.moveTo(hover.px + 3, hover.py)
    ctx.lineTo(hover.px + 9.5, hover.py)
    ctx.stroke()
  }

  // ── player marker: view cone, pulse ring, arrow, caption ───────────────────
  if (playerPose.visible) {
    const margin = 7
    const mx = Math.max(margin, Math.min(s - margin, tx(playerPose.x)))
    const mz = Math.max(margin, Math.min(s - margin, tz(playerPose.z)))
    const ang = Math.atan2(playerPose.dirZ, playerPose.dirX)
    const half = 0.52
    const coneR = 32

    const cone = ctx.createRadialGradient(mx, mz, 2, mx, mz, coneR)
    cone.addColorStop(0, 'rgba(200, 255, 61, 0.34)')
    cone.addColorStop(1, 'rgba(200, 255, 61, 0)')
    ctx.fillStyle = cone
    ctx.beginPath()
    ctx.moveTo(mx, mz)
    ctx.arc(mx, mz, coneR, ang - half, ang + half)
    ctx.closePath()
    ctx.fill()

    const period = 1800
    const p = (timeMs % period) / period
    ctx.strokeStyle = `rgba(200, 255, 61, ${(0.55 * (1 - p)).toFixed(3)})`
    ctx.lineWidth = 1.3
    ctx.beginPath()
    ctx.arc(mx, mz, 7 + p * 12, 0, Math.PI * 2)
    ctx.stroke()

    ctx.save()
    ctx.translate(mx, mz)
    ctx.rotate(ang)
    ctx.shadowColor = '#c8ff3d'
    ctx.shadowBlur = 9
    ctx.fillStyle = '#c8ff3d'
    ctx.strokeStyle = 'rgba(5, 7, 16, 0.96)'
    ctx.lineWidth = 1.4
    ctx.beginPath()
    ctx.moveTo(8.5, 0)
    ctx.lineTo(-4.8, 5)
    ctx.lineTo(-2.2, 0)
    ctx.lineTo(-4.8, -5)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    ctx.restore()

    const label = '你在这里'
    ctx.font = `700 9px ${MAP_FONT}`
    ctx.textAlign = 'center'
    const lx = Math.max(24, Math.min(s - 24, mx))
    const ly = mz > 32 ? mz - 13 : mz + 20
    ctx.lineJoin = 'round'
    ctx.strokeStyle = 'rgba(4, 6, 15, 0.95)'
    ctx.lineWidth = 3
    ctx.strokeText(label, lx, ly)
    ctx.fillStyle = '#d9ff7a'
    ctx.fillText(label, lx, ly)
    ctx.textAlign = 'left'
  }
}
