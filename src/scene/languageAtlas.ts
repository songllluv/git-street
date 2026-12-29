import * as THREE from 'three'
import { accentFor } from '../data/curated'
import { GENERIC_ICON_PATH, LANGUAGE_ICON_PATHS } from '../data/languageIcons'

/**
 * Language plaques for the generated city.
 *
 * Every generated tower maps its `primary_language` to one tile of this atlas
 * (tile 0 is the generic "no language" plaque). The city shader samples the
 * matching tile and paints it as a glowing ground-floor sign on every facade.
 * Icons come from Simple Icons paths (see src/data/languageIcons.ts).
 */
export const ATLAS_COLS = 8
export const TILE_W = 256
export const TILE_H = 64
export const SIGN_ASPECT = TILE_W / TILE_H

const FONT = '"Space Grotesk Variable", "Space Grotesk", "Segoe UI", sans-serif'

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxSize: number, minSize: number) {
  let size = maxSize
  for (;;) {
    ctx.font = `700 ${size}px ${FONT}`
    if (ctx.measureText(text).width <= maxWidth || size <= minSize) return size
    size -= 1
  }
}

export function iconPathFor(language: string | null | undefined): string {
  if (!language) return GENERIC_ICON_PATH
  return LANGUAGE_ICON_PATHS[language] ?? GENERIC_ICON_PATH
}

/** Draw a 24×24 language icon into the current canvas at (x, y, size). */
export function drawLanguageIcon(
  ctx: CanvasRenderingContext2D,
  language: string | null | undefined,
  x: number,
  y: number,
  size: number,
  color: string,
): void {
  const path = new Path2D(iconPathFor(language))
  ctx.save()
  ctx.translate(x + size * 0.08, y + size * 0.08)
  const scale = (size * 0.84) / 24
  ctx.scale(scale, scale)
  ctx.fillStyle = color
  ctx.fill(path)
  ctx.restore()
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function drawPlaque(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  label: string,
  language: string | null,
  accent: string,
) {
  const W = TILE_W
  const H = TILE_H

  ctx.save()
  ctx.translate(ox, oy)

  // board
  const bg = ctx.createLinearGradient(0, 0, W, 0)
  bg.addColorStop(0, '#0a1224')
  bg.addColorStop(0.55, '#060913')
  bg.addColorStop(1, '#0d0b1c')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // accent wash + top/bottom trim
  const wash = ctx.createLinearGradient(0, 0, 92, 0)
  wash.addColorStop(0, accent + '55')
  wash.addColorStop(1, accent + '00')
  ctx.fillStyle = wash
  ctx.fillRect(0, 0, 112, H)
  ctx.fillStyle = accent
  ctx.globalAlpha = 0.9
  ctx.fillRect(0, 0, W, 3)
  ctx.fillRect(0, H - 3, W, 3)
  ctx.globalAlpha = 0.55
  ctx.fillRect(0, 0, 4, H)
  ctx.globalAlpha = 1

  // icon chip
  roundRect(ctx, 10, 9, 46, 46, 9)
  ctx.fillStyle = accent + '22'
  ctx.fill()
  ctx.strokeStyle = accent + 'aa'
  ctx.lineWidth = 2
  ctx.stroke()
  drawLanguageIcon(ctx, language, 18, 17, 30, accent)

  // language name
  const size = fitText(ctx, label, 176, 27, 13)
  ctx.font = `700 ${size}px ${FONT}`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#f2f5ff'
  ctx.shadowColor = accent
  ctx.shadowBlur = 8
  ctx.fillText(label, 68, 33, 180)
  ctx.shadowBlur = 0

  ctx.restore()
}

/**
 * Build the plaque atlas for a city. Tile 0 is the generic fallback; tile
 * `langIdx + 1` is the language at `languages[langIdx]`.
 */
export function createLanguageAtlas(languages: string[], anisotropy = 8): THREE.CanvasTexture {
  const tiles = languages.length + 1
  const rows = Math.ceil(tiles / ATLAS_COLS)
  const canvas = document.createElement('canvas')
  canvas.width = ATLAS_COLS * TILE_W
  canvas.height = rows * TILE_H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('2D canvas unavailable for language atlas')
  ctx.fillStyle = '#05060d'
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  drawPlaque(ctx, 0, 0, 'OPEN SOURCE', null, accentFor(null))
  for (let i = 0; i < languages.length; i += 1) {
    const tile = i + 1
    const col = tile % ATLAS_COLS
    const row = Math.floor(tile / ATLAS_COLS)
    const lang = languages[i]
    const label = lang.replace(/\s+/g, ' ').trim().toUpperCase()
    drawPlaque(ctx, col * TILE_W, row * TILE_H, label, lang, accentFor(lang))
  }

  const texture = new THREE.CanvasTexture(canvas)
  texture.name = 'LanguageSignAtlas'
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = anisotropy
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

export function languageAtlasRows(languageCount: number): number {
  return Math.ceil((languageCount + 1) / ATLAS_COLS)
}
