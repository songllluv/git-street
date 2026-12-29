import * as THREE from 'three'
import type { Developer } from '../types'
import { formatCompact, formatInt, hexToRgba } from '../lib/format'
import { clamp, mulberry32 } from '../lib/random'
import { drawLanguageIcon } from './languageAtlas'

type Ctx = CanvasRenderingContext2D

const FONT_DISPLAY = '"Orbitron", "Arial Black", sans-serif'
const FONT_UI = '"Space Grotesk Variable", "Segoe UI", sans-serif'
const FONT_MONO = '"JetBrains Mono Variable", "Cascadia Mono", Consolas, monospace'
const FONT_CJK = '"Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif'

/** height of the shopfront strip baked into every facade (world units) */
export const SHOP_HEIGHT = 4.15

export interface BuildingTextures {
  main: THREE.CanvasTexture
  blade: THREE.CanvasTexture
  billboard: THREE.CanvasTexture
  facade: THREE.CanvasTexture
}

export function crownHeightFor(dev: Developer): number {
  if (dev.landmark) return 7.6
  const variant = (dev.seed >>> 4) % 4
  if (variant === 0) return 0
  return 2.5 + (variant - 1) * 0.85
}

export function makeBuildingTextures(dev: Developer, anisotropy = 8): BuildingTextures {
  return {
    main: makeMainSignTexture(dev, anisotropy),
    blade: makeBladeTexture(dev, anisotropy),
    billboard: makeBillboardTexture(dev, anisotropy),
    facade: makeFacadeTexture(dev, anisotropy),
  }
}

export function disposeBuildingTextures(textures: BuildingTextures): void {
  textures.main.dispose()
  textures.blade.dispose()
  textures.billboard.dispose()
  textures.facade.dispose()
}

// ── canvas helpers ──────────────────────────────────────────────────────────

function createCanvas(width: number, height: number): [HTMLCanvasElement, Ctx] {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('2D canvas is not available')
  return [canvas, ctx]
}

function makeTexture(canvas: HTMLCanvasElement, anisotropy: number): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = anisotropy
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

function rr(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2))
}

function setSpacing(ctx: Ctx, px: number | string): void {
  ;(ctx as Ctx & { letterSpacing?: string }).letterSpacing = typeof px === 'number' ? `${px}px` : px
}

/** Shrinks the font until `text` fits `maxWidth`. Leaves ctx.font set. */
function fitFont(
  ctx: Ctx,
  text: string,
  maxWidth: number,
  maxSize: number,
  weight: number | string,
  family: string,
  spacingRatio = 0,
  minSize = 14,
): number {
  let size = maxSize
  for (;;) {
    ctx.font = `${weight} ${size}px ${family}`
    setSpacing(ctx, size * spacingRatio)
    if (size <= minSize || ctx.measureText(text).width <= maxWidth) break
    size -= 2
  }
  return size
}

function overlayScanlines(ctx: Ctx, w: number, h: number, gap = 4, alpha = 0.07): void {
  ctx.save()
  ctx.fillStyle = `rgba(0,0,0,${alpha})`
  for (let y = 0; y < h; y += gap) ctx.fillRect(0, y, w, 1)
  ctx.restore()
}

function darkBackdrop(ctx: Ctx, w: number, h: number, accent: string, angle: 'diag' | 'vert' = 'vert'): void {
  const g = ctx.createLinearGradient(0, 0, angle === 'diag' ? w : 0, h)
  g.addColorStop(0, '#05060f')
  g.addColorStop(0.55, '#090a15')
  g.addColorStop(1, '#0e0818')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)

  const wash = ctx.createLinearGradient(0, 0, angle === 'diag' ? w * 0.75 : 0, h * 0.9)
  wash.addColorStop(0, hexToRgba(accent, 0.24))
  wash.addColorStop(0.55, hexToRgba(accent, 0.05))
  wash.addColorStop(1, hexToRgba(accent, 0))
  ctx.fillStyle = wash
  ctx.fillRect(0, 0, w, h)
}

function drawNeonFrame(ctx: Ctx, w: number, h: number, accent: string, radius = 16, inset = 6): void {
  ctx.save()
  rr(ctx, inset, inset, w - inset * 2, h - inset * 2, radius)
  ctx.lineJoin = 'round'
  ctx.lineWidth = 5
  ctx.strokeStyle = accent
  ctx.shadowColor = accent
  ctx.shadowBlur = 22
  ctx.stroke()
  ctx.shadowBlur = 0
  ctx.lineWidth = 2
  ctx.strokeStyle = hexToRgba(accent, 0.36)
  rr(ctx, inset + 10, inset + 10, w - (inset + 10) * 2, h - (inset + 10) * 2, Math.max(4, radius - 6))
  ctx.stroke()
  ctx.restore()
}

// ── facade: procedural pixel-art windows + glowing shopfront ────────────────

function makeFacadeTexture(dev: Developer, anisotropy: number): THREE.CanvasTexture {
  const W = 512
  const H = 1024
  const [canvas, ctx] = createCanvas(W, H)
  const rng = mulberry32(dev.seed ^ 0x9e3779b9)
  const accent = dev.accent
  const mainH = dev.height - crownHeightFor(dev)

  // wall
  const wall = ctx.createLinearGradient(0, 0, 0, H)
  wall.addColorStop(0, '#070913')
  wall.addColorStop(0.55, '#0a0c18')
  wall.addColorStop(1, '#0b0a16')
  ctx.fillStyle = wall
  ctx.fillRect(0, 0, W, H)

  // subtle vertical cladding panels
  for (let x = 0; x < W; x += 32) {
    ctx.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.018)' : 'rgba(0,0,0,0.08)'
    ctx.fillRect(x, 0, 16, H)
  }
  const topTint = ctx.createLinearGradient(0, 0, 0, 260)
  topTint.addColorStop(0, hexToRgba(accent, 0.13))
  topTint.addColorStop(1, hexToRgba(accent, 0))
  ctx.fillStyle = topTint
  ctx.fillRect(0, 0, W, 260)

  // shopfront dimensions
  const shopPx = clamp(Math.round((SHOP_HEIGHT / mainH) * H), 84, 286)
  const shopTop = H - shopPx
  const padX = 22
  const padTop = 22
  const gridBottom = shopTop - 12
  const cols = dev.landmark ? 8 : clamp(Math.round(dev.width * 0.58), 5, 7)
  const floors = clamp(Math.round((gridBottom - padTop) / 70), 6, 16)
  const cellW = (W - padX * 2) / cols
  const cellH = (gridBottom - padTop) / floors

  // dark piers between window columns
  for (let i = 0; i <= cols; i += 1) {
    const px = padX + i * cellW
    ctx.fillStyle = 'rgba(2,3,8,0.55)'
    ctx.fillRect(px - 2, padTop, 4, gridBottom - padTop)
    if (i % 2 === 0) {
      ctx.fillStyle = hexToRgba(accent, 0.11)
      ctx.fillRect(px - 1, padTop, 1, gridBottom - padTop)
    }
  }

  const litBase = clamp(
    0.26 + (dev.activeDays / 365) * 0.42 + (dev.landmark ? 0.14 : 0) + (dev.stars > 150_000 ? 0.05 : 0),
    0.24,
    0.82,
  )
  const colBias = Array.from({ length: cols }, () => 0.62 + rng() * 0.75)
  const floorBias = Array.from({ length: floors }, () => 0.5 + rng() * 0.9)

  for (let f = 0; f < floors; f += 1) {
    const rowTop = padTop + f * cellH
    // floor ledge
    ctx.fillStyle = 'rgba(160,185,255,0.075)'
    ctx.fillRect(8, rowTop, W - 16, 1)
    ctx.fillStyle = 'rgba(0,0,0,0.4)'
    ctx.fillRect(8, rowTop + 1, W - 16, 3)

    for (let cIdx = 0; cIdx < cols; cIdx += 1) {
      const cellX = padX + cIdx * cellW
      const wx = cellX + cellW * 0.18
      const wy = rowTop + cellH * 0.2
      const ww = cellW * 0.64
      const wh = cellH * 0.58

      // window recess
      ctx.fillStyle = 'rgba(2,3,8,0.9)'
      rr(ctx, wx - 3, wy - 3, ww + 6, wh + 6, 3)
      ctx.fill()

      const lit = rng() < litBase * colBias[cIdx] * floorBias[f]
      if (lit) {
        const pick = rng()
        const color = pick < 0.58 ? accent : pick < 0.82 ? '#ffd7a3' : '#bfeaff'
        const bright = 0.68 + rng() * 0.32

        ctx.save()
        rr(ctx, wx, wy, ww, wh, 2)
        ctx.clip()
        const wg = ctx.createLinearGradient(wx, wy, wx, wy + wh)
        wg.addColorStop(0, hexToRgba(color, bright))
        wg.addColorStop(0.55, hexToRgba(color, bright * 0.62))
        wg.addColorStop(1, hexToRgba(color, bright * 0.38))
        ctx.fillStyle = wg
        ctx.shadowColor = color
        ctx.shadowBlur = 15
        ctx.fillRect(wx, wy, ww, wh)
        ctx.shadowBlur = 0

        // blinds / silhouettes inside the room
        const blindCount = 2 + Math.floor(rng() * 4)
        ctx.fillStyle = 'rgba(4,6,14,0.34)'
        for (let b = 0; b < blindCount; b += 1) {
          ctx.fillRect(wx, wy + ((b + 1) * wh) / (blindCount + 1), ww, 1.5)
        }
        if (rng() < 0.35) {
          ctx.fillStyle = 'rgba(4,6,14,0.5)'
          ctx.fillRect(wx + ww * (0.1 + rng() * 0.4), wy + wh * 0.14, ww * 0.16, wh * 0.86)
        }
        // glass shine
        ctx.fillStyle = 'rgba(255,255,255,0.26)'
        ctx.fillRect(wx + 2, wy + 1, ww - 4, 2)
        ctx.restore()
      } else {
        ctx.fillStyle = rng() < 0.25 ? '#0c1222' : '#070a14'
        rr(ctx, wx, wy, ww, wh, 2)
        ctx.fill()
        ctx.fillStyle = hexToRgba(accent, 0.1)
        ctx.fillRect(wx + 1, wy + 1, ww - 2, 1.5)
        if (rng() < 0.16) {
          ctx.fillStyle = 'rgba(190,215,255,0.1)'
          ctx.beginPath()
          ctx.moveTo(wx + ww * 0.15, wy + wh * 0.9)
          ctx.lineTo(wx + ww * 0.5, wy + wh * 0.15)
          ctx.lineTo(wx + ww * 0.62, wy + wh * 0.15)
          ctx.lineTo(wx + ww * 0.27, wy + wh * 0.9)
          ctx.closePath()
          ctx.fill()
        }
      }

      // occasional AC unit under a window
      if (rng() < 0.11) {
        const aw = ww * 0.42
        const ah = Math.min(13, cellH * 0.18)
        const ax = wx + ww * 0.2
        const ay = wy + wh + 4
        ctx.fillStyle = '#1b2030'
        ctx.fillRect(ax, ay, aw, ah)
        ctx.fillStyle = 'rgba(150,170,220,0.28)'
        for (let v = 0; v < 3; v += 1) ctx.fillRect(ax + 3, ay + 3 + v * 3, aw - 6, 1)
      }
    }
  }

  // ── ground-floor shopfront ────────────────────────────────────────────────
  ctx.fillStyle = '#05060e'
  ctx.fillRect(0, shopTop, W, shopPx)

  // fascia neon rail
  ctx.fillStyle = accent
  ctx.shadowColor = accent
  ctx.shadowBlur = 16
  ctx.fillRect(0, shopTop, W, 3)
  ctx.shadowBlur = 0

  const gx = 22
  const gy = shopTop + 18
  const gw = W - 44
  const doorW = clamp(Math.round(cellW * 0.82), 54, 82)
  const windowW = gw - doorW - 12
  const gh = shopPx - 42

  ctx.save()
  rr(ctx, gx, gy, windowW, gh, 4)
  ctx.clip()
  const sg = ctx.createLinearGradient(gx, gy, gx, gy + gh)
  sg.addColorStop(0, hexToRgba(accent, 0.46))
  sg.addColorStop(0.48, 'rgba(18,24,48,0.92)')
  sg.addColorStop(1, 'rgba(5,7,16,1)')
  ctx.fillStyle = sg
  ctx.fillRect(gx, gy, windowW, gh)

  // warm interior light pool
  const pool = ctx.createRadialGradient(
    gx + windowW * 0.28,
    gy + gh * 0.28,
    2,
    gx + windowW * 0.28,
    gy + gh * 0.28,
    windowW * 0.55,
  )
  pool.addColorStop(0, 'rgba(255,238,205,0.55)')
  pool.addColorStop(1, 'rgba(255,238,205,0)')
  ctx.fillStyle = pool
  ctx.fillRect(gx, gy, windowW, gh)

  // shelves + products
  const shelves = 3
  for (let s = 0; s < shelves; s += 1) {
    const sy = gy + gh * (0.36 + s * 0.2)
    ctx.fillStyle = hexToRgba(accent, 0.62)
    ctx.fillRect(gx + 10, sy, windowW - 20, 3)
    const items = 5 + Math.floor(rng() * 3)
    for (let i = 0; i < items; i += 1) {
      const iw = 6 + rng() * 10
      const ih = 8 + rng() * (gh * 0.09)
      const ix = gx + 14 + (i * (windowW - 30)) / items + rng() * 4
      ctx.fillStyle = rng() < 0.55 ? hexToRgba(accent, 0.8) : rng() < 0.5 ? 'rgba(255,215,160,0.75)' : 'rgba(160,225,255,0.7)'
      ctx.fillRect(ix, sy - ih, iw, ih)
    }
  }

  // hanging sign shapes inside
  ctx.fillStyle = 'rgba(255,255,255,0.75)'
  ctx.fillRect(gx + windowW * 0.62, gy + gh * 0.16, windowW * 0.16, 4)
  ctx.fillStyle = hexToRgba(accent, 0.95)
  ctx.fillRect(gx + windowW * 0.62, gy + gh * 0.16 + 8, windowW * 0.1, 4)
  ctx.restore()

  // mullions
  ctx.fillStyle = 'rgba(3,4,10,0.95)'
  ctx.fillRect(gx + windowW / 3 - 2, gy, 4, gh)
  ctx.fillRect(gx + (windowW * 2) / 3 - 2, gy, 4, gh)
  ctx.strokeStyle = 'rgba(150,175,255,0.24)'
  ctx.lineWidth = 2
  ctx.strokeRect(gx, gy, windowW, gh)

  // glass door
  const dx = gx + windowW + 12
  ctx.fillStyle = '#060812'
  ctx.fillRect(dx, gy - 4, doorW, gh + 10)
  ctx.strokeStyle = hexToRgba(accent, 0.85)
  ctx.lineWidth = 2
  ctx.shadowColor = accent
  ctx.shadowBlur = 10
  ctx.strokeRect(dx + 3, gy + 2, doorW - 6, gh + 2)
  ctx.shadowBlur = 0
  ctx.fillStyle = hexToRgba(accent, 0.5)
  ctx.fillRect(dx + 8, gy + gh * 0.42, doorW - 16, gh * 0.34)
  ctx.fillStyle = '#f4f1e8'
  ctx.fillRect(dx + doorW - 15, gy + gh * 0.62, 3, 14)

  // bottom lip neon
  ctx.fillStyle = accent
  ctx.shadowColor = accent
  ctx.shadowBlur = 12
  ctx.fillRect(22, H - 12, W - 44, 4)
  ctx.shadowBlur = 0

  // scanlines + edge vignette + grain
  overlayScanlines(ctx, W, H, 4, 0.08)
  const edge = ctx.createLinearGradient(0, 0, W, 0)
  edge.addColorStop(0, 'rgba(0,0,0,0.42)')
  edge.addColorStop(0.12, 'rgba(0,0,0,0)')
  edge.addColorStop(0.88, 'rgba(0,0,0,0)')
  edge.addColorStop(1, 'rgba(0,0,0,0.42)')
  ctx.fillStyle = edge
  ctx.fillRect(0, 0, W, H)
  for (let i = 0; i < 700; i += 1) {
    ctx.fillStyle = `rgba(255,255,255,${0.015 + rng() * 0.025})`
    ctx.fillRect(Math.floor(rng() * W), Math.floor(rng() * H), 2, 2)
  }

  return makeTexture(canvas, anisotropy)
}

// ── main facade sign ────────────────────────────────────────────────────────

function makeMainSignTexture(dev: Developer, anisotropy: number): THREE.CanvasTexture {
  const W = 1024
  const H = 224
  const [canvas, ctx] = createCanvas(W, H)
  const accent = dev.accent
  darkBackdrop(ctx, W, H, accent, 'diag')

  // warm accent glow from the left edge
  const sideWash = ctx.createLinearGradient(0, 0, W * 0.6, 0)
  sideWash.addColorStop(0, hexToRgba(accent, 0.26))
  sideWash.addColorStop(1, hexToRgba(accent, 0))
  ctx.fillStyle = sideWash
  ctx.fillRect(0, 0, W, H)

  drawNeonFrame(ctx, W, H, accent, 18, 6)

  // left accent bar
  ctx.save()
  ctx.fillStyle = accent
  ctx.shadowColor = accent
  ctx.shadowBlur = 18
  rr(ctx, 34, 40, 8, H - 80, 4)
  ctx.fill()
  ctx.restore()

  // top label
  const label = dev.landmark
    ? '@SRIZZON // GIT CITY AUTHOR // OPEN SOURCE AFTER DARK'
    : `OPEN SOURCE // ${dev.language.toUpperCase()} // ${dev.sideLabel === '西侧' ? 'WEST SIDE' : 'EAST SIDE'}`
  fitFont(ctx, label, 620, 20, 600, FONT_MONO, 0.12, 13)
  ctx.fillStyle = hexToRgba('#dfe7ff', 0.72)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(label, 58, 56)

  // primary_language icon chip (Simple Icons glyph, generic </> fallback)
  ctx.save()
  rr(ctx, 56, 86, 70, 70, 12)
  ctx.fillStyle = hexToRgba(accent, 0.14)
  ctx.fill()
  ctx.strokeStyle = hexToRgba(accent, 0.78)
  ctx.lineWidth = 2
  ctx.stroke()
  drawLanguageIcon(ctx, dev.language === 'Unknown' ? null : dev.language, 70, 100, 42, accent)
  ctx.restore()

  // vertical divider before stats
  ctx.fillStyle = hexToRgba(accent, 0.35)
  ctx.fillRect(W - 286, 46, 2, H - 92)

  // main handle / title
  const title = dev.landmark ? 'GIT CITY' : `@${dev.login}`
  fitFont(ctx, title, W - 486, 100, 900, FONT_DISPLAY, 0, 36)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = '#fff8ea'
  ctx.shadowColor = accent
  ctx.shadowBlur = 26
  ctx.fillText(title, 146, 160)
  ctx.shadowBlur = 0
  ctx.fillText(title, 146, 160)

  // stars block
  const stars = formatInt(dev.stars)
  ctx.textAlign = 'right'
  fitFont(ctx, stars, 232, 54, 800, FONT_DISPLAY, 0, 26)
  ctx.fillStyle = accent
  ctx.shadowColor = accent
  ctx.shadowBlur = 18
  ctx.fillText(stars, W - 42, 124)
  ctx.shadowBlur = 0
  fitFont(ctx, 'STARS', 180, 21, 600, FONT_MONO, 0.26, 14)
  ctx.fillStyle = hexToRgba('#e7ecff', 0.66)
  ctx.fillText('STARS', W - 42, 166)

  // tiny bottom ticks
  ctx.fillStyle = hexToRgba(accent, 0.5)
  for (let i = 0; i < 5; i += 1) ctx.fillRect(58 + i * 14, 190, 8, 3)

  overlayScanlines(ctx, W, H, 4, 0.09)
  return makeTexture(canvas, anisotropy)
}

// ── vertical blade sign ─────────────────────────────────────────────────────

function makeBladeTexture(dev: Developer, anisotropy: number): THREE.CanvasTexture {
  const W = 256
  const H = 1024
  const [canvas, ctx] = createCanvas(W, H)
  const accent = dev.accent
  darkBackdrop(ctx, W, H, accent, 'vert')

  // central glow column
  const column = ctx.createLinearGradient(0, H * 0.15, 0, H * 0.85)
  column.addColorStop(0, hexToRgba(accent, 0))
  column.addColorStop(0.5, hexToRgba(accent, 0.2))
  column.addColorStop(1, hexToRgba(accent, 0))
  ctx.fillStyle = column
  ctx.fillRect(0, 0, W, H)

  drawNeonFrame(ctx, W, H, accent, 12, 6)

  // language chip
  const chip = dev.landmark ? 'HQ' : dev.shortLang
  const chipW = 152
  const chipX = (W - chipW) / 2
  ctx.save()
  rr(ctx, chipX, 46, chipW, 60, 8)
  ctx.fillStyle = accent
  ctx.shadowColor = accent
  ctx.shadowBlur = 18
  ctx.fill()
  ctx.shadowBlur = 0
  ctx.fillStyle = '#05060d'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  fitFont(ctx, chip, chipW - 26, 38, 800, FONT_DISPLAY, 0.06, 20)
  ctx.fillText(chip, W / 2, 77)
  ctx.restore()

  // little chevrons under the chip
  ctx.strokeStyle = hexToRgba(accent, 0.7)
  ctx.lineWidth = 3
  for (let i = 0; i < 2; i += 1) {
    ctx.beginPath()
    ctx.moveTo(W / 2 - 16, 128 + i * 10)
    ctx.lineTo(W / 2, 138 + i * 10)
    ctx.lineTo(W / 2 + 16, 128 + i * 10)
    ctx.stroke()
  }

  // vertical handle
  const handle = (dev.landmark ? 'SRIZZON' : dev.login).toUpperCase()
  fitFont(ctx, handle, 668, 116, 900, FONT_DISPLAY, 0.02, 38)
  ctx.save()
  ctx.translate(178, 172)
  ctx.rotate(Math.PI / 2)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = '#fff8ea'
  ctx.shadowColor = accent
  ctx.shadowBlur = 24
  ctx.fillText(handle, 0, 0)
  ctx.shadowBlur = 0
  ctx.fillText(handle, 0, 0)
  ctx.restore()

  // footer: stars
  ctx.fillStyle = hexToRgba(accent, 0.55)
  ctx.fillRect(44, 878, W - 88, 2)
  const starText = `★ ${formatCompact(dev.stars)}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  fitFont(ctx, starText, 196, 46, 800, FONT_DISPLAY, 0, 24)
  ctx.fillStyle = accent
  ctx.shadowColor = accent
  ctx.shadowBlur = 16
  ctx.fillText(starText, W / 2, 944)
  ctx.shadowBlur = 0
  fitFont(ctx, 'STARS', 160, 20, 600, FONT_MONO, 0.3, 13)
  ctx.fillStyle = hexToRgba('#e6ebff', 0.64)
  ctx.fillText('STARS', W / 2, 986)

  overlayScanlines(ctx, W, H, 4, 0.09)
  return makeTexture(canvas, anisotropy)
}

// ── rooftop billboard ───────────────────────────────────────────────────────

function makeBillboardTexture(dev: Developer, anisotropy: number): THREE.CanvasTexture {
  const W = 1024
  const H = 320
  const [canvas, ctx] = createCanvas(W, H)
  const accent = dev.accent
  darkBackdrop(ctx, W, H, accent, 'diag')

  const stripeWash = ctx.createLinearGradient(0, 0, W, 0)
  stripeWash.addColorStop(0, hexToRgba(accent, 0.2))
  stripeWash.addColorStop(0.5, hexToRgba(accent, 0.02))
  stripeWash.addColorStop(1, hexToRgba(accent, 0.16))
  ctx.fillStyle = stripeWash
  ctx.fillRect(0, 0, W, H)

  drawNeonFrame(ctx, W, H, accent, 16, 6)

  const label = dev.landmark
    ? 'LANDMARK // END OF THE STREET // GIT CITY'
    : `FEATURED DEVELOPER // ${dev.language.toUpperCase()} // ${String(dev.number).padStart(2, '0')}`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  fitFont(ctx, label, 860, 20, 600, FONT_MONO, 0.14, 12)
  ctx.fillStyle = hexToRgba('#dfe7ff', 0.68)
  ctx.fillText(label, 48, 50)

  // headline
  const title = dev.landmark ? 'GIT CITY' : `@${dev.login}`
  fitFont(ctx, title, W - 96, 116, 900, FONT_DISPLAY, 0, 46)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = '#fff8ea'
  ctx.shadowColor = accent
  ctx.shadowBlur = 24
  ctx.fillText(title, 48, 172)
  ctx.shadowBlur = 0
  ctx.fillText(title, 48, 172)

  // divider
  ctx.fillStyle = hexToRgba(accent, 0.38)
  ctx.fillRect(48, 204, W - 96, 2)

  // display name
  const nameLine = dev.landmark ? 'Samuel Rizzon · @srizzon' : dev.name
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  fitFont(ctx, nameLine, 560, 36, 600, FONT_UI, 0.01, 20)
  ctx.fillStyle = hexToRgba('#e9edff', 0.88)
  ctx.fillText(nameLine, 48, 258)

  // stars
  ctx.textAlign = 'right'
  fitFont(ctx, `★ ${formatInt(dev.stars)} STARS`, 330, 34, 700, FONT_DISPLAY, 0.02, 18)
  ctx.fillStyle = accent
  ctx.shadowColor = accent
  ctx.shadowBlur = 12
  ctx.fillText(`★ ${formatInt(dev.stars)} STARS`, W - 48, 258)
  ctx.shadowBlur = 0

  // bottom ticks
  ctx.fillStyle = hexToRgba(accent, 0.5)
  for (let i = 0; i < 9; i += 1) ctx.fillRect(48 + i * 12, 284, 6, 3)

  overlayScanlines(ctx, W, H, 4, 0.08)
  return makeTexture(canvas, anisotropy)
}

// ── entrance gantry sign ────────────────────────────────────────────────────

export function makeArchTexture(anisotropy = 8): THREE.CanvasTexture {
  const W = 2048
  const H = 256
  const [canvas, ctx] = createCanvas(W, H)
  const accent = '#c8ff3d'

  const bg = ctx.createLinearGradient(0, 0, W, H)
  bg.addColorStop(0, '#04050d')
  bg.addColorStop(0.5, '#090917')
  bg.addColorStop(1, '#0d0616')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // ambient glow behind the wordmark
  const glow = ctx.createRadialGradient(W / 2, H / 2, 30, W / 2, H / 2, W * 0.45)
  glow.addColorStop(0, 'rgba(100,220,255,0.22)')
  glow.addColorStop(0.5, 'rgba(255,46,136,0.12)')
  glow.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, W, H)

  // frame lines
  ctx.fillStyle = accent
  ctx.shadowColor = accent
  ctx.shadowBlur = 18
  ctx.fillRect(26, 20, W - 52, 4)
  ctx.fillStyle = '#2ee6ff'
  ctx.shadowColor = '#2ee6ff'
  ctx.fillRect(26, H - 24, W - 52, 4)
  ctx.shadowBlur = 0

  // corner brackets
  ctx.strokeStyle = hexToRgba(accent, 0.85)
  ctx.lineWidth = 5
  const brackets: Array<[number, number, number, number]> = [
    [26, 20, 1, 1],
    [W - 26, 20, -1, 1],
    [26, H - 24, 1, -1],
    [W - 26, H - 24, -1, -1],
  ]
  for (const [x, y, sx, sy] of brackets) {
    ctx.beginPath()
    ctx.moveTo(x + sx * 46, y)
    ctx.lineTo(x, y)
    ctx.lineTo(x, y + sy * 46)
    ctx.stroke()
  }

  // left legend
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.font = `700 34px ${FONT_DISPLAY}`
  setSpacing(ctx, '3px')
  ctx.fillStyle = '#a9b8ff'
  ctx.fillText('EST. 2026', 72, 94)
  ctx.font = `500 20px ${FONT_MONO}`
  setSpacing(ctx, '3px')
  ctx.fillStyle = 'rgba(214,224,255,0.55)'
  ctx.fillText('SNAPSHOT // CITY-V2', 72, 140)
  ctx.fillText('17 BUILDINGS', 72, 172)

  // right legend
  ctx.textAlign = 'right'
  ctx.font = `700 54px ${FONT_CJK}`
  setSpacing(ctx, '6px')
  ctx.fillStyle = '#fff4de'
  ctx.shadowColor = '#ff2e88'
  ctx.shadowBlur = 18
  ctx.fillText('开源夜街', W - 72, 100)
  ctx.shadowBlur = 0
  ctx.font = `600 20px ${FONT_MONO}`
  setSpacing(ctx, '4px')
  ctx.fillStyle = 'rgba(214,224,255,0.6)'
  ctx.fillText('OPEN SOURCE AFTER DARK', W - 72, 156)
  ctx.fillText('WALK · LOOK · CLICK', W - 72, 186)
  setSpacing(ctx, '0px')

  // central gradient wordmark
  const main = 'NEON GIT STREET'
  fitFont(ctx, main, 1390, 148, 900, FONT_DISPLAY, 0.055, 70)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const textGrad = ctx.createLinearGradient(300, 0, W - 300, 0)
  textGrad.addColorStop(0, '#52e8ff')
  textGrad.addColorStop(0.45, '#c8ff3d')
  textGrad.addColorStop(0.78, '#ffd86b')
  textGrad.addColorStop(1, '#ff4fa3')
  ctx.fillStyle = textGrad
  ctx.shadowColor = 'rgba(82,232,255,0.85)'
  ctx.shadowBlur = 34
  ctx.fillText(main, W / 2, H / 2 + 6)
  ctx.shadowColor = 'rgba(255,46,136,0.7)'
  ctx.shadowBlur = 18
  ctx.fillText(main, W / 2, H / 2 + 6)
  ctx.shadowBlur = 0
  ctx.fillText(main, W / 2, H / 2 + 6)

  overlayScanlines(ctx, W, H, 4, 0.1)
  return makeTexture(canvas, anisotropy)
}

// ── vending machines ────────────────────────────────────────────────────────

export interface VendingTextures {
  body: THREE.CanvasTexture
  glow: THREE.CanvasTexture
}

const VENDING_SPECS = [
  { title: 'NRG', accent: '#ff2e88', secondary: '#2ee6ff', cans: ['#ff2e88', '#ffd23f', '#2ee6ff', '#c8ff3d'] },
  { title: 'COLA', accent: '#ff5d5d', secondary: '#ffd23f', cans: ['#ff5d5d', '#fff4de', '#ff8b3d', '#ff4fa3'] },
  { title: 'DRIFT', accent: '#2ee6ff', secondary: '#8dffb5', cans: ['#2ee6ff', '#3f9dff', '#b388ff', '#8dffb5'] },
]

export function makeVendingTextures(variant: number, anisotropy = 8): VendingTextures {
  const spec = VENDING_SPECS[variant % VENDING_SPECS.length]
  const W = 256
  const H = 512
  const [canvas, ctx] = createCanvas(W, H)
  const rng = mulberry32(0x51f15e + variant * 977)

  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#070912')
  bg.addColorStop(1, '#0d0716')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)
  drawNeonFrame(ctx, W, H, spec.accent, 12, 6)

  // header
  rr(ctx, 24, 26, W - 48, 64, 6)
  ctx.fillStyle = spec.accent
  ctx.shadowColor = spec.accent
  ctx.shadowBlur = 16
  ctx.fill()
  ctx.shadowBlur = 0
  ctx.fillStyle = '#05060d'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  fitFont(ctx, spec.title, W - 80, 40, 800, FONT_DISPLAY, 0.06, 20)
  ctx.fillText(spec.title, W / 2, 59)

  // product window
  const wx = 24
  const wy = 108
  const ww = W - 48
  const wh = 252
  ctx.save()
  rr(ctx, wx, wy, ww, wh, 6)
  ctx.clip()
  const glass = ctx.createLinearGradient(wx, wy, wx, wy + wh)
  glass.addColorStop(0, hexToRgba(spec.secondary, 0.26))
  glass.addColorStop(1, 'rgba(7,10,22,0.96)')
  ctx.fillStyle = glass
  ctx.fillRect(wx, wy, ww, wh)

  const rows = 4
  const cols = 4
  for (let r = 0; r < rows; r += 1) {
    const shelfY = wy + 18 + r * ((wh - 24) / rows)
    const shelfH = (wh - 24) / rows
    ctx.fillStyle = 'rgba(190,210,255,0.24)'
    ctx.fillRect(wx + 8, shelfY + shelfH - 10, ww - 16, 2)
    for (let cIdx = 0; cIdx < cols; cIdx += 1) {
      const color = spec.cans[Math.floor(rng() * spec.cans.length)]
      const cw = 28 + Math.floor(rng() * 6)
      const ch = shelfH - 26 - Math.floor(rng() * 6)
      const cx = wx + 20 + cIdx * ((ww - 40) / cols) + (24 - cw) / 2
      const cy = shelfY + shelfH - 12 - ch
      ctx.fillStyle = color
      ctx.shadowColor = color
      ctx.shadowBlur = 8
      rr(ctx, cx, cy, cw, ch, 5)
      ctx.fill()
      ctx.shadowBlur = 0
      ctx.fillStyle = 'rgba(255,255,255,0.38)'
      ctx.fillRect(cx + 4, cy + 5, 3, ch - 10)
      ctx.fillStyle = 'rgba(5,6,13,0.55)'
      ctx.fillRect(cx + 2, cy + ch * 0.42, cw - 4, 5)
    }
  }
  ctx.restore()
  ctx.strokeStyle = hexToRgba(spec.accent, 0.65)
  ctx.lineWidth = 2
  ctx.strokeRect(wx, wy, ww, wh)

  // control panel
  const py = 378
  ctx.fillStyle = '#0a0d1b'
  rr(ctx, 24, py, W - 48, 104, 6)
  ctx.fill()
  ctx.strokeStyle = hexToRgba(spec.secondary, 0.45)
  ctx.lineWidth = 2
  ctx.stroke()
  // keypad
  for (let r = 0; r < 3; r += 1) {
    for (let cIdx = 0; cIdx < 3; cIdx += 1) {
      ctx.fillStyle = rng() < 0.25 ? spec.accent : 'rgba(160,190,255,0.3)'
      ctx.fillRect(42 + cIdx * 20, py + 18 + r * 20, 12, 12)
    }
  }
  // glowing display
  ctx.fillStyle = hexToRgba(spec.secondary, 0.9)
  ctx.shadowColor = spec.secondary
  ctx.shadowBlur = 12
  ctx.fillRect(122, py + 18, 104, 34)
  ctx.shadowBlur = 0
  ctx.fillStyle = '#05060d'
  ctx.font = `700 20px ${FONT_DISPLAY}`
  setSpacing(ctx, '2px')
  ctx.textAlign = 'center'
  ctx.fillText('READY', 174, 36 + py)
  setSpacing(ctx, '0px')
  // slot
  ctx.fillStyle = 'rgba(255,255,255,0.22)'
  ctx.fillRect(122, py + 68, 104, 8)
  ctx.fillStyle = spec.accent
  ctx.fillRect(122, py + 84, 56, 4)

  overlayScanlines(ctx, W, H, 4, 0.1)
  const body = makeTexture(canvas, anisotropy)

  // additive glow pool on the ground
  const [gc, gctx] = createCanvas(256, 256)
  const rg = gctx.createRadialGradient(128, 128, 4, 128, 128, 126)
  rg.addColorStop(0, hexToRgba(spec.accent, 0.7))
  rg.addColorStop(0.5, hexToRgba(spec.accent, 0.22))
  rg.addColorStop(1, hexToRgba(spec.accent, 0))
  gctx.fillStyle = rg
  gctx.fillRect(0, 0, 256, 256)
  const glow = makeTexture(gc, 2)

  return { body, glow }
}

// ── shared material textures (cached) ───────────────────────────────────────

const glowTextureCache = new Map<string, THREE.CanvasTexture>()

/** Soft additive radial glow, tinted per colour. */
export function getGlowTexture(color: string): THREE.CanvasTexture {
  const cached = glowTextureCache.get(color)
  if (cached) return cached
  const [canvas, ctx] = createCanvas(256, 256)
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128)
  g.addColorStop(0, hexToRgba(color, 0.95))
  g.addColorStop(0.28, hexToRgba(color, 0.46))
  g.addColorStop(0.62, hexToRgba(color, 0.11))
  g.addColorStop(1, hexToRgba(color, 0))
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 256, 256)
  const tex = makeTexture(canvas, 2)
  glowTextureCache.set(color, tex)
  return tex
}

let tileTexture: THREE.CanvasTexture | null = null

/** Tiled wet concrete for the sidewalks. */
export function getSidewalkTexture(): THREE.CanvasTexture {
  if (tileTexture) return tileTexture
  const S = 512
  const [canvas, ctx] = createCanvas(S, S)
  const rng = mulberry32(0x51de4a1c)
  ctx.fillStyle = '#0f1120'
  ctx.fillRect(0, 0, S, S)
  const tiles = 4
  const size = S / tiles
  for (let ty = 0; ty < tiles; ty += 1) {
    for (let tx = 0; tx < tiles; tx += 1) {
      const shade = 12 + Math.floor(rng() * 10)
      ctx.fillStyle = `rgb(${shade + 4},${shade + 6},${shade + 16})`
      ctx.fillRect(tx * size + 2, ty * size + 2, size - 4, size - 4)
      // speckled wet stone
      for (let i = 0; i < 45; i += 1) {
        ctx.fillStyle = rng() < 0.5 ? 'rgba(160,185,255,0.055)' : 'rgba(0,0,0,0.16)'
        const px = tx * size + 4 + rng() * (size - 8)
        const py = ty * size + 4 + rng() * (size - 8)
        ctx.fillRect(px, py, 2 + rng() * 3, 1 + rng() * 2)
      }
      // occasional crack
      if (rng() < 0.4) {
        ctx.strokeStyle = 'rgba(0,0,0,0.35)'
        ctx.lineWidth = 1
        ctx.beginPath()
        const sx = tx * size + 10 + rng() * (size - 30)
        const sy = ty * size + 8 + rng() * (size - 30)
        ctx.moveTo(sx, sy)
        ctx.lineTo(sx + 14 + rng() * 25, sy + 8 + rng() * 20)
        ctx.lineTo(sx + 22 + rng() * 28, sy + 20 + rng() * 26)
        ctx.stroke()
      }
    }
  }
  // groove lines
  ctx.fillStyle = 'rgba(2,3,8,0.75)'
  for (let i = 0; i <= tiles; i += 1) {
    ctx.fillRect(i * size - 1.5, 0, 3, S)
    ctx.fillRect(0, i * size - 1.5, S, 3)
  }
  // faint neon reflections baked into the wet top
  const sheen = ctx.createLinearGradient(0, 0, S, S)
  sheen.addColorStop(0, 'rgba(46,230,255,0.05)')
  sheen.addColorStop(0.5, 'rgba(255,46,136,0.035)')
  sheen.addColorStop(1, 'rgba(200,255,61,0.04)')
  ctx.fillStyle = sheen
  ctx.fillRect(0, 0, S, S)

  const tex = makeTexture(canvas, 8)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(3, 96)
  tileTexture = tex
  return tex
}

let farWindowsTexture: THREE.CanvasTexture | null = null

/** Sparse, dim window lights for the distant skyline cut-outs. */
export function getFarWindowsTexture(): THREE.CanvasTexture {
  if (farWindowsTexture) return farWindowsTexture
  const W = 256
  const H = 512
  const [canvas, ctx] = createCanvas(W, H)
  const rng = mulberry32(0xfa4c17)
  ctx.fillStyle = '#05060e'
  ctx.fillRect(0, 0, W, H)
  const cols = 10
  const rows = 28
  const cw = W / cols
  const ch = H / rows
  const palette = ['#7f8cff', '#58c8ff', '#ff6fae', '#ffcf7a', '#9dffcf']
  for (let r = 0; r < rows; r += 1) {
    for (let cIdx = 0; cIdx < cols; cIdx += 1) {
      if (rng() < 0.26) {
        ctx.fillStyle = palette[Math.floor(rng() * palette.length)]
        ctx.globalAlpha = 0.35 + rng() * 0.45
        ctx.fillRect(cIdx * cw + cw * 0.24, r * ch + ch * 0.26, cw * 0.52, ch * 0.46)
      }
    }
  }
  ctx.globalAlpha = 1
  const tex = makeTexture(canvas, 4)
  farWindowsTexture = tex
  return tex
}

let steamTexture: THREE.CanvasTexture | null = null

export function getSteamTexture(): THREE.CanvasTexture {
  if (steamTexture) return steamTexture
  const [canvas, ctx] = createCanvas(128, 128)
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62)
  g.addColorStop(0, 'rgba(220,215,255,0.8)')
  g.addColorStop(0.35, 'rgba(185,175,235,0.36)')
  g.addColorStop(0.7, 'rgba(150,140,220,0.1)')
  g.addColorStop(1, 'rgba(140,130,220,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  const tex = makeTexture(canvas, 2)
  steamTexture = tex
  return tex
}

// ── overhead street banners ─────────────────────────────────────────────────

export function makeBannerTexture(title: string, subtitle: string, accent: string, anisotropy = 8): THREE.CanvasTexture {
  const W = 1024
  const H = 256
  const [canvas, ctx] = createCanvas(W, H)
  darkBackdrop(ctx, W, H, accent, 'diag')

  const stripe = ctx.createLinearGradient(0, 0, W, 0)
  stripe.addColorStop(0, hexToRgba(accent, 0.24))
  stripe.addColorStop(0.5, hexToRgba(accent, 0.03))
  stripe.addColorStop(1, hexToRgba(accent, 0.24))
  ctx.fillStyle = stripe
  ctx.fillRect(0, 0, W, H)

  drawNeonFrame(ctx, W, H, accent, 14, 6)

  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  fitFont(ctx, title, W - 150, 106, 900, FONT_DISPLAY, 0.05, 44)
  ctx.fillStyle = '#fff8ea'
  ctx.shadowColor = accent
  ctx.shadowBlur = 26
  ctx.fillText(title, W / 2, H * 0.44)
  ctx.shadowBlur = 0
  ctx.fillText(title, W / 2, H * 0.44)

  ctx.fillStyle = hexToRgba(accent, 0.55)
  ctx.fillRect(W * 0.2, H * 0.68, W * 0.6, 2)

  ctx.font = `600 22px ${FONT_MONO}`
  setSpacing(ctx, '7px')
  ctx.fillStyle = hexToRgba('#dfe7ff', 0.72)
  ctx.fillText(subtitle, W / 2, H * 0.81)
  setSpacing(ctx, '0px')

  // side chevrons
  ctx.strokeStyle = hexToRgba(accent, 0.8)
  ctx.lineWidth = 5
  for (const dir of [-1, 1]) {
    const cx = W / 2 + dir * (W / 2 - 58)
    for (let i = 0; i < 2; i += 1) {
      ctx.beginPath()
      ctx.moveTo(cx + dir * 16 - dir * i * 16, H / 2 - 22)
      ctx.lineTo(cx - dir * i * 16, H / 2)
      ctx.lineTo(cx + dir * 16 - dir * i * 16, H / 2 + 22)
      ctx.stroke()
    }
  }

  overlayScanlines(ctx, W, H, 4, 0.09)
  return makeTexture(canvas, anisotropy)
}
