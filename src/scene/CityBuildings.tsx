import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { CityChunk, CityModel, Developer } from '../types'
import { useStreet } from '../lib/store'
import { resolveDeveloper } from '../data/snapshot'
import { generatedInspectMetrics } from '../lib/cameraMath'
import {
  CITY_STREAM_RADIUS_DESKTOP,
  CITY_STREAM_RADIUS_MOBILE,
  SCENE_FOG_COLOR,
  SCENE_FOG_DENSITY,
} from './cityConfig'
import { getGlowTexture } from './textures'
import { ATLAS_COLS, SIGN_ASPECT, createLanguageAtlas, languageAtlasRows } from './languageAtlas'

// ── shaders ────────────────────────────────────────────────────────────────

const VERTEX_SHADER = /* glsl */ `
  attribute vec4 aMisc;
  attribute vec3 aAccent;
  attribute float aLang;
  attribute float aName;

  uniform vec3 uFocusPos; // x, z, radius
  uniform float uFocusMix;
  uniform vec2 uHoverPos;
  uniform float uHoverMix;

  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying vec3 vSize;
  varying vec2 vUvM;
  varying vec3 vAbsN;
  varying vec4 vMisc;
  varying vec3 vAccent;
  varying float vFogDepth;
  varying float vGhost;
  varying float vSelf;
  varying float vHighlight;
  varying float vLang;
  varying float vName;

  void main() {
    vec4 instPos = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    vec3 scale = vec3(
      length(instanceMatrix[0].xyz),
      length(instanceMatrix[1].xyz),
      length(instanceMatrix[2].xyz)
    );

    vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vec4 mvPos = viewMatrix * worldPos;

    vWorldPos = worldPos.xyz;
    vNormal = normal;
    vAbsN = abs(normal);
    vSize = scale;
    vMisc = aMisc;
    vAccent = aAccent;
    vLang = aLang;
    vName = aName;
    vFogDepth = -mvPos.z;

    if (abs(normal.y) > 0.5) {
      // roof: metres along x (z for the second coordinate)
      vUvM = vec2((position.x + 0.5) * scale.x, (position.z + 0.5) * scale.z);
    } else {
      // Keep facade text readable from outside on all four sides.
      // Opposite faces have opposite screen-right directions in local space.
      float across = abs(normal.x) > 0.5
        ? (normal.x > 0.0 ? 0.5 - position.z : position.z + 0.5) * scale.z
        : (normal.z > 0.0 ? position.x + 0.5 : 0.5 - position.x) * scale.x;
      vUvM = vec2(across, position.y * scale.y);
    }

    // inspect cutaway: neighbours inside the focus pocket dissolve, self stays
    float focusDist = distance(instPos.xz, uFocusPos.xy);
    float self = 1.0 - step(3.0, focusDist);
    float pocket = 1.0 - smoothstep(uFocusPos.z - 6.0, uFocusPos.z, focusDist);
    vGhost = pocket * (1.0 - self) * uFocusMix;
    vSelf = self * uFocusMix;

    float hover = (1.0 - smoothstep(0.6, 2.2, distance(instPos.xz, uHoverPos))) * uHoverMix;
    vHighlight = max(hover, vSelf);

    gl_Position = projectionMatrix * mvPos;
  }
`

const FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform sampler2D uSignAtlas;
  uniform float uSignRows;
  uniform sampler2D uNameAtlas;
  uniform float uNameRows;

  const float ATLAS_COLS = ${ATLAS_COLS.toFixed(1)};
  const float SIGN_ASPECT = ${SIGN_ASPECT.toFixed(1)};

  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying vec3 vSize;
  varying vec2 vUvM;
  varying vec3 vAbsN;
  varying vec4 vMisc;
  varying vec3 vAccent;
  varying float vFogDepth;
  varying float vGhost;
  varying float vSelf;
  varying float vHighlight;
  varying float vLang;
  varying float vName;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float bitAt(float flags, float value) {
    return step(1.0, mod(floor(flags / value), 2.0));
  }

  // Coverage of [a, b] inside a wrapped cell coordinate x, filtered by pixel width w.
  float windowBand(float x, float a, float b, float w) {
    float fw = max(w, 1e-4);
    return clamp((x - a) / fw + 0.5, 0.0, 1.0) - clamp((x - b) / fw + 0.5, 0.0, 1.0);
  }

  void main() {
    float fogF = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);

    // inspect cutaway: interior neighbours vanish at once, the rim dithers out
    if (vGhost > 0.001) {
      if (vGhost >= 0.995) discard;
      float dither = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453);
      if (dither < vGhost) discard;
    }

    vec3 accent = vAccent;
    float seed = vMisc.x;
    float litFrac = vMisc.y;
    float style = vMisc.z;
    float flags = vMisc.w;
    float fCorner = bitAt(flags, 1.0);
    float fCrown = bitAt(flags, 2.0);
    float fCore = bitAt(flags, 4.0);

    vec3 col;

    if (vAbsN.y > 0.5) {
      // ── roof ──────────────────────────────────────────────────
      vec2 ruv = vUvM;
      vec2 edgeDist = min(ruv, vSize.xz - ruv);
      float edge = min(edgeDist.x, edgeDist.y);

      // Filter procedural roof grain as its cells become sub-pixel.
      // Without this, floor()/hash() boundaries shimmer while the camera moves.
      float roofFootprint = max(fwidth(ruv.x * 0.85), fwidth(ruv.y * 0.85));
      float roofDetail = 1.0 - smoothstep(0.28, 0.85, roofFootprint);
      float roofGrain = hash12(floor(ruv * 0.85) + vec2(seed * 41.0, seed * 17.0));
      float filteredGrain = mix(0.5, roofGrain, roofDetail);
      col = vec3(0.014, 0.018, 0.038) * (0.7 + 0.6 * filteredGrain);

      // Fade fine parapet seams before they collapse below a pixel.
      vec2 seamUv = ruv * 0.32;
      vec2 seam = abs(fract(seamUv) - 0.5);
      float seamFootprint = max(fwidth(seamUv.x), fwidth(seamUv.y));
      float seamLine = 1.0 - smoothstep(0.5 - seamFootprint, 0.5 + seamFootprint, max(seam.x, seam.y));
      col += vec3(0.018, 0.022, 0.048) * seamLine * (1.0 - smoothstep(0.35, 0.9, seamFootprint));

      // always a thin accent trim around the parapet
      float trim = 1.0 - smoothstep(0.16, 0.4, edge);
      col += accent * trim * mix(1.0, 2.1, fCrown);

      // glowing roof core on the tallest towers (flags & 4)
      if (fCore > 0.5) {
        vec2 c = abs(ruv / vSize.xz - 0.5) * 2.0;
        float boxD = max(c.x, c.y);
        float core = 1.0 - smoothstep(0.3, 0.46, boxD);
        float ring = smoothstep(0.5, 0.54, boxD) * (1.0 - smoothstep(0.58, 0.66, boxD));
        col += accent * (core * 1.8 + ring * 2.6);
      }
      // crown wash (flags & 2)
      if (fCrown > 0.5) {
        vec2 c2 = abs(ruv / vSize.xz - 0.5) * 2.0;
        float inner = 1.0 - smoothstep(0.82, 1.0, max(c2.x, c2.y));
        col += accent * inner * 0.2;
      }
    } else {
      // ── facade ────────────────────────────────────────────────
      float faceW = abs(vNormal.x) > 0.5 ? vSize.z : vSize.x;
      float h = vSize.y;
      vec2 uv = vUvM;
      float faceId = abs(vNormal.x) > 0.5
        ? (vNormal.x > 0.0 ? 1.0 : 2.0)
        : (vNormal.z > 0.0 ? 3.0 : 4.0);

      // dark metal / concrete body with a simple key light
      vec3 bodyA = vec3(0.019, 0.023, 0.050);
      vec3 bodyB = vec3(0.032, 0.024, 0.062);
      col = mix(bodyA, bodyB, hash12(vec2(seed * 71.3, faceId * 3.1)));
      float key = 0.58 + 0.42 * max(dot(vNormal, normalize(vec3(-0.45, 0.35, 0.82))), 0.0);
      col *= key;

      // The language plaque sits above the shopfront; upper windows start above it.
      const float BASE_Y = 5.72;
      float above = smoothstep(BASE_Y - 0.02, BASE_Y + 0.02, uv.y);

      // ── upper windows ─────────────────────────────────────────
      float cw = 1.55;
      float ch = 2.95;
      float mx0 = 0.2;
      float mx1 = 0.8;
      float my0 = 0.22;
      float my1 = 0.78;
      if (style > 0.5 && style < 1.5) {
        cw = 2.25; ch = 2.75; mx0 = 0.06; mx1 = 0.94; my0 = 0.26; my1 = 0.74;
      } else if (style >= 1.5 && style < 2.5) {
        cw = 1.08; ch = 3.0; mx0 = 0.3; mx1 = 0.7; my0 = 0.14; my1 = 0.86;
      } else if (style >= 2.5) {
        cw = 1.72; ch = 2.9; mx0 = 0.16; mx1 = 0.84; my0 = 0.24; my1 = 0.76;
      }

      vec2 g = vec2(uv.x / cw, max(uv.y - BASE_Y, 0.0) / ch);
      if (style >= 2.5) {
        g.x += 0.5 * mod(floor(g.y), 2.0);
      }
      vec2 ci = floor(g);
      vec2 cf = fract(g);
      vec2 fwRaw = fwidth(g);
      vec2 fw = min(fwRaw, vec2(0.45));
      // Crossfade the per-window pattern to a stable facade average before
      // individual window cells become smaller than a screen pixel.
      float windowFootprint = max(fwRaw.x, fwRaw.y);
      float lod = smoothstep(0.18, 0.72, windowFootprint);

      float cover = windowBand(cf.x, mx0, mx1, fw.x) * windowBand(cf.y, my0, my1, fw.y);
      float winAvg = (mx1 - mx0) * (my1 - my0);

      vec2 ck = ci + vec2(seed * 137.0 + faceId * 19.0, seed * 51.0);
      float r1 = hash12(ck);
      float r2 = hash12(ci * vec2(0.73, 1.31) + vec2(seed * 211.0 + faceId * 7.0, 9.3));
      float r3 = hash12(ci * vec2(1.17, 0.61) + vec2(seed * 97.0 + faceId * 3.0, 4.1));

      // whole floors are sometimes dimmer or busier
      float floorMood = 0.72 + 0.56 * hash12(vec2(ci.y, seed * 53.0 + faceId * 3.0));
      float on = step(r1, clamp(litFrac * floorMood, 0.0, 1.0));

      vec3 cool = vec3(0.66, 0.80, 1.10);
      vec3 warm = vec3(1.12, 0.80, 0.46);
      vec3 wcol = cool;
      if (r2 > 0.42) wcol = warm;
      if (r2 > 0.76) wcol = accent * 1.25 + vec3(0.12, 0.12, 0.14);
      // Static, warm/cool window brightness: no time-based shimmer in the generated city.
      float bright = 0.5 + 0.85 * r3;

      vec3 glassCol = vec3(0.011, 0.016, 0.040) + accent * 0.025;
      vec3 avgWinCol = (cool * 0.42 + warm * 0.34 + (accent * 1.25 + 0.12) * 0.24) * 0.72;

      vec3 upper = mix(col, glassCol, cover * (1.0 - lod));
      upper += mix(wcol * bright * on * cover, avgWinCol * litFrac * winAvg, lod);
      if (style >= 1.5 && style < 2.5) {
        float fin = 1.0 - smoothstep(0.0, 0.07, min(cf.x, 1.0 - cf.x));
        upper += accent * fin * (1.0 - lod) * 0.28;
      }
      col = mix(col, upper, above);

      // ── ground floor shopfront ────────────────────────────────
      if (uv.y < 4.02) {
        float bayW = 1.85;
        float bayX = uv.x / bayW + seed * 5.0;
        float bayI = floor(bayX);
        float bayF = fract(bayX);
        float bayLod = smoothstep(0.3, 0.8, fwidth(uv.x) / bayW);
        float paneX = windowBand(bayF, 0.1, 0.9, fwidth(uv.x) / bayW);
        float paneY = windowBand(uv.y, 0.45, 3.2, fwidth(uv.y));
        float paneOn = step(0.22, hash12(vec2(bayI + seed * 31.0, faceId * 5.0 + 2.0)));
        float paneR = hash12(vec2(bayI + seed * 17.0, faceId * 3.0 + 8.0));
        vec3 paneCol = paneR < 0.55 ? vec3(1.0, 0.8, 0.52) : accent * 1.2 + vec3(0.15, 0.12, 0.1);
        float paneShape = mix(paneX * paneY, 0.8 * paneY, bayLod);
        vec3 paneTone = mix(paneCol * (0.28 + 0.72 * paneOn), vec3(0.92, 0.78, 0.55) * 0.33 + accent * 0.34, bayLod);
        vec3 shopGlow = paneShape * paneTone;

        // glowing awning / sign band
        float band = windowBand(uv.y, 3.42, 3.9, fwidth(uv.y));
        float bandSeg = windowBand(fract(uv.x / 2.7 + seed * 9.0), 0.05, 0.95, fwidth(uv.x) / 2.7);
        float segLod = smoothstep(0.3, 0.8, fwidth(uv.x) / 2.7);
        shopGlow += accent * band * mix(bandSeg, 0.9, segLod) * 2.2;
        // base line
        shopGlow += accent * windowBand(uv.y, 0.12, 0.3, fwidth(uv.y)) * 1.5;

        col = mix(col * 0.75 + shopGlow, col, smoothstep(3.9, 4.0, uv.y));
      }

      // Developer identity is the primary sign; language remains a smaller secondary plaque.
      {
        float signH = 1.05;
        float signW = min(faceW - 0.5, signH * 4.0);
        float sx = (uv.x - (faceW - signW) * 0.5) / signW;
        float sy = (uv.y - 4.02) / signH;
        float sxw = fwidth(sx);
        float syw = fwidth(sy);
        float boardMask = windowBand(sx, 0.0, 1.0, sxw) * windowBand(sy, 0.0, 1.0, syw);
        float frameMask = windowBand(sx, -0.045, 1.045, sxw) * windowBand(sy, -0.07, 1.07, syw);
        if (frameMask > 0.001) {
          float tile = max(floor(vName + 0.5), 0.0);
          float colI = mod(tile, 16.0);
          float rowI = floor(tile / 16.0);
          float vTop = 1.0 - rowI / uNameRows;
          float vBot = 1.0 - (rowI + 1.0) / uNameRows;
          vec2 uvName = vec2(mix(colI / 16.0, (colI + 1.0) / 16.0, clamp(sx, 0.0, 1.0)), mix(vBot, vTop, clamp(sy, 0.0, 1.0)));
          vec3 namePlaque = texture2D(uNameAtlas, uvName).rgb;
          col = mix(col, vec3(0.008, 0.010, 0.020), frameMask * (1.0 - boardMask) * 0.94);
          col = mix(col, namePlaque, boardMask);
        }
      }

      {
        float signH = 0.48;
        float signW = min(faceW - 0.5, signH * SIGN_ASPECT);
        float sx = (uv.x - (faceW - signW) * 0.5) / signW;
        float sy = (uv.y - 5.12) / signH;
        float sxw = fwidth(sx);
        float syw = fwidth(sy);
        float boardMask = windowBand(sx, 0.0, 1.0, sxw) * windowBand(sy, 0.0, 1.0, syw);
        float frameMask = windowBand(sx, -0.045, 1.045, sxw) * windowBand(sy, -0.07, 1.07, syw);
        if (frameMask > 0.001) {
          float tile = max(floor(vLang + 0.5), 0.0);
          float colI = mod(tile, ATLAS_COLS);
          float rowI = floor(tile / ATLAS_COLS);
          float vTop = 1.0 - rowI / uSignRows;
          float vBot = 1.0 - (rowI + 1.0) / uSignRows;
          vec2 uvSign = vec2(mix(colI / ATLAS_COLS, (colI + 1.0) / ATLAS_COLS, clamp(sx, 0.0, 1.0)), mix(vBot, vTop, clamp(sy, 0.0, 1.0)));
          vec3 languagePlaque = texture2D(uSignAtlas, uvSign).rgb;
          col = mix(col, vec3(0.010, 0.012, 0.026), frameMask * (1.0 - boardMask) * 0.92);
          col = mix(col, languagePlaque, boardMask);
        }
      }

      // ── crown trims, corner strips, core wash ─────────────────
      float topTrim = windowBand(uv.y, h - 0.44, h - 0.12, fwidth(uv.y));
      col += accent * topTrim * 1.9;

      if (fCrown > 0.5) {
        float crownLine = windowBand(uv.y, h - 2.65, h - 2.36, fwidth(uv.y));
        col += accent * crownLine * 1.9;
        float topZone = smoothstep(h - 3.1, h - 0.5, uv.y);
        col += accent * topZone * 0.075;
      }
      if (fCore > 0.5) {
        float coreWash = smoothstep(h - 7.5, h - 0.4, uv.y);
        col += accent * coreWash * 0.1;
      }
      if (fCorner > 0.5) {
        float edgeX = min(uv.x, faceW - uv.x);
        float stripMask = (1.0 - smoothstep(0.16, 0.36, edgeX))
          * smoothstep(BASE_Y - 0.2, BASE_Y, uv.y)
          * (1.0 - smoothstep(h - 0.55, h - 0.25, uv.y));
        col += accent * stripMask * 1.7;
      }
    }

    // hover / inspect highlight (steady glow; no pulsing)
    col += accent * vHighlight * (0.07 + 0.05 * vSelf);

    col = mix(col, uFogColor, fogF);

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

// ── runtime helpers ────────────────────────────────────────────────────────

const MAX_BUILDS_PER_FRAME = 2
const MAX_CACHED_CHUNKS = 150
const EVICT_DOWN_TO = 124
const INITIAL_CAMERA: [number, number, number] = [0, 21.2, 122]

interface CityRuntime {
  city: CityModel
  material: THREE.ShaderMaterial
  baseGeometry: THREE.BufferGeometry
  group: THREE.Group
  built: Map<string, THREE.InstancedMesh>
  chunksByKey: Map<string, CityChunk>
  indexToChunk: Int32Array
  focusMix: number
}

function createCityMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'GeneratedCityShader',
    uniforms: {
      uFocusPos: { value: new THREE.Vector3(0, 0, 40) },
      uFocusMix: { value: 0 },
      uHoverPos: { value: new THREE.Vector2(0, 0) },
      uHoverMix: { value: 0 },
      uFogColor: { value: new THREE.Color(SCENE_FOG_COLOR) },
      uFogDensity: { value: SCENE_FOG_DENSITY },
      uSignAtlas: { value: null },
      uSignRows: { value: 1 },
      uNameAtlas: { value: null },
      uNameRows: { value: 1 },
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    fog: false,
    lights: false,
  })
}

function createBaseGeometry(): THREE.BoxGeometry {
  const geometry = new THREE.BoxGeometry(1, 1, 1)
  geometry.translate(0, 0.5, 0)
  return geometry
}

function createNameAtlas(names: string[]): { texture: THREE.CanvasTexture; rows: number } {
  const cols = 16, tileW = 128, tileH = 32;
  const rows = Math.max(1, Math.ceil(names.length / cols));
  const canvas = document.createElement('canvas');
  canvas.width = cols * tileW;
  canvas.height = rows * tileH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable for developer name atlas');
  for (let i = 0; i < names.length; i += 1) {
    const x = (i % cols) * tileW, y = Math.floor(i / cols) * tileH;
    ctx.fillStyle = '#080d1b'; ctx.fillRect(x, y, tileW, tileH);
    ctx.fillStyle = '#70c8ff'; ctx.fillRect(x, y, tileW, 2); ctx.fillRect(x, y + tileH - 2, tileW, 2);
    const label = names[i].replace(/\s+/g, ' ').trim() || 'UNKNOWN';
    let size = 17;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    while (size > 8) {
      ctx.font = `700 ${size}px "Space Grotesk", "Segoe UI", sans-serif`;
      if (ctx.measureText(label).width <= tileW - 10) break;
      size -= 1;
    }
    ctx.font = `700 ${size}px "Space Grotesk", "Segoe UI", sans-serif`;
    ctx.fillStyle = '#f2f5ff'; ctx.shadowColor = '#70c8ff'; ctx.shadowBlur = 4;
    ctx.fillText(label, x + tileW / 2, y + tileH / 2, tileW - 10); ctx.shadowBlur = 0;
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.name = 'DeveloperNameChunkAtlas'; texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4; texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter; texture.generateMipmaps = true; texture.needsUpdate = true;
  return { texture, rows };
}

function buildChunkMesh(runtime: CityRuntime, chunk: CityChunk): THREE.InstancedMesh {
  const { city, baseGeometry, material } = runtime
  const count = chunk.indices.length
  const geometry = baseGeometry.clone()

  const misc = new Float32Array(count * 4)
  const accent = new Float32Array(count * 3)
  const lang = new Float32Array(count)
  const name = new Float32Array(count)
  for (let i = 0; i < count; i += 1) {
    const g = chunk.indices[i]
    misc[i * 4] = (city.seed[g] % 1_048_573) / 1_048_573
    misc[i * 4 + 1] = city.lit[g]
    misc[i * 4 + 2] = city.style[g]
    misc[i * 4 + 3] = city.flags[g]
    accent[i * 3] = city.accentRGB[g * 3]
    accent[i * 3 + 1] = city.accentRGB[g * 3 + 1]
    accent[i * 3 + 2] = city.accentRGB[g * 3 + 2]
    // Tile 0 is the generic plaque; language langIdx uses tile langIdx + 1.
    lang[i] = city.langIdx[g] + 1
    name[i] = i
  }
  geometry.setAttribute('aMisc', new THREE.InstancedBufferAttribute(misc, 4))
  geometry.setAttribute('aAccent', new THREE.InstancedBufferAttribute(accent, 3))
  geometry.setAttribute('aLang', new THREE.InstancedBufferAttribute(lang, 1))
  geometry.setAttribute('aName', new THREE.InstancedBufferAttribute(name, 1))

  const chunkMaterial = material.clone()
  for (const key of ['uFocusPos', 'uFocusMix', 'uHoverPos', 'uHoverMix', 'uFogColor', 'uFogDensity', 'uSignAtlas', 'uSignRows']) {
    chunkMaterial.uniforms[key] = material.uniforms[key]
  }
  const names = Array.from(chunk.indices, (g) => city.name[g]?.trim() || `@${city.login[g]}`)
  const nameAtlas = createNameAtlas(names)
  chunkMaterial.uniforms.uNameAtlas.value = nameAtlas.texture
  chunkMaterial.uniforms.uNameRows.value = nameAtlas.rows

  const mesh = new THREE.InstancedMesh(geometry, chunkMaterial, count)
  mesh.name = `CityChunk:${chunk.key}`
  // The computed InstancedMesh sphere covers every instance in this chunk.
  // Let Three.js skip the whole draw call when that sphere is outside the camera frustum.
  mesh.frustumCulled = true
  mesh.matrixAutoUpdate = false
  mesh.visible = false

  const matrix = new THREE.Matrix4()
  for (let i = 0; i < count; i += 1) {
    const g = chunk.indices[i]
    matrix.makeScale(city.w[g], city.h[g], city.d[g])
    matrix.setPosition(city.x[g], 0, city.z[g])
    mesh.setMatrixAt(i, matrix)
  }
  mesh.instanceMatrix.needsUpdate = true
  mesh.computeBoundingSphere()

  runtime.built.set(chunk.key, mesh)
  runtime.group.add(mesh)
  return mesh
}

function disposeChunkMesh(runtime: CityRuntime, mesh: THREE.InstancedMesh): void {
  runtime.group.remove(mesh)
  mesh.geometry.dispose()
  const chunkMaterial = mesh.material as THREE.ShaderMaterial
  chunkMaterial.uniforms.uNameAtlas.value?.dispose?.()
  chunkMaterial.dispose()
  mesh.dispose()
  runtime.built.delete(mesh.name.slice('CityChunk:'.length))
}

function chunkDistanceSq(chunk: CityChunk, x: number, z: number): number {
  const dx = Math.max(chunk.minX - 6 - x, 0, x - (chunk.maxX + 6))
  const dz = Math.max(chunk.minZ - 6 - z, 0, z - (chunk.maxZ + 6))
  return dx * dx + dz * dz
}

function evictFarChunks(runtime: CityRuntime, x: number, z: number, keepKey: string): void {
  while (runtime.built.size > EVICT_DOWN_TO) {
    let worstKey: string | null = null
    let worstD = -1
    for (const [key, mesh] of runtime.built) {
      if (mesh.visible || key === keepKey) continue
      const chunk = runtime.chunksByKey.get(key)
      if (!chunk) continue
      const d = chunkDistanceSq(chunk, x, z)
      if (d > worstD) {
        worstD = d
        worstKey = key
      }
    }
    if (!worstKey) break
    const mesh = runtime.built.get(worstKey)
    if (!mesh) break
    disposeChunkMesh(runtime, mesh)
  }
}

// ── selection beacon ───────────────────────────────────────────────────────

function SelectionBeacon({ dev }: { dev: Developer }) {
  const ringRef = useRef<THREE.Mesh>(null)
  const outerRef = useRef<THREE.Mesh>(null)
  const radius = Math.max(dev.width, dev.depth) * 0.72 + 1.9

  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    const pulse = 0.5 + 0.5 * Math.sin(t * 2.4)
    if (ringRef.current) {
      const mat = ringRef.current.material as THREE.MeshBasicMaterial
      mat.opacity = 0.62 + 0.3 * pulse
      const s = 1 + 0.035 * pulse
      ringRef.current.scale.set(s, s, 1)
    }
    if (outerRef.current) {
      const mat = outerRef.current.material as THREE.MeshBasicMaterial
      mat.opacity = 0.22 + 0.16 * (1 - pulse)
    }
  })

  return (
    <group position={[dev.x, 0.07, dev.z]}>
      <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} renderOrder={4}>
        <ringGeometry args={[radius, radius + 0.24, 64]} />
        <meshBasicMaterial
          color={dev.accent}
          toneMapped={false}
          transparent
          opacity={0.8}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh ref={outerRef} rotation={[-Math.PI / 2, 0, 0]} renderOrder={4}>
        <ringGeometry args={[radius + 0.75, radius + 0.88, 64]} />
        <meshBasicMaterial
          color={dev.accent}
          toneMapped={false}
          transparent
          opacity={0.3}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.015, 0]} renderOrder={3}>
        <circleGeometry args={[radius + 1.4, 48]} />
        <meshBasicMaterial
          map={getGlowTexture(dev.accent)}
          transparent
          opacity={0.42}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    </group>
  )
}

// ── component ──────────────────────────────────────────────────────────────

export function CityBuildings() {
  const city = useStreet((s) => s.city)
  const devs = useStreet((s) => s.devs)
  const selectedId = useStreet((s) => s.selectedId)
  const groupRef = useRef<THREE.Group>(null)
  const runtimeRef = useRef<CityRuntime | null>(null)

  const material = useMemo(() => createCityMaterial(), [])
  const baseGeometry = useMemo(() => createBaseGeometry(), [])

  const selectedDev = useMemo(
    () => (selectedId === null ? null : resolveDeveloper(selectedId, city, devs)),
    [selectedId, city, devs],
  )
  const selectedGenerated = selectedDev && selectedDev.kind === 'generated' ? selectedDev : null

  useEffect(
    () => () => {
      material.dispose()
    },
    [material],
  )

  // Build the primary_language plaque atlas once the city snapshot is known.
  useLayoutEffect(() => {
    if (!city) return
    const atlas = createLanguageAtlas(city.languages, 8)
    material.uniforms.uSignAtlas.value = atlas
    material.uniforms.uSignRows.value = languageAtlasRows(city.languages.length)
    return () => {
      if (material.uniforms.uSignAtlas.value === atlas) material.uniforms.uSignAtlas.value = null
      atlas.dispose()
    }
  }, [city, material])

  // Build the runtime for a new city model and pre-populate the landing view.
  useLayoutEffect(() => {
    const group = groupRef.current
    if (!group || !city || city.generatedCount === 0) {
      runtimeRef.current = null
      return
    }

    const chunksByKey = new Map<string, CityChunk>()
    for (const chunk of city.chunks) chunksByKey.set(chunk.key, chunk)

    const indexToChunk = new Int32Array(city.generatedCount)
    for (let ci = 0; ci < city.chunks.length; ci += 1) {
      const indices = city.chunks[ci].indices
      for (let k = 0; k < indices.length; k += 1) indexToChunk[indices[k]] = ci
    }

    const runtime: CityRuntime = {
      city,
      material,
      baseGeometry,
      group,
      built: new Map(),
      chunksByKey,
      indexToChunk,
      focusMix: 0,
    }
    runtimeRef.current = runtime

    // Pre-build everything visible from the landing camera, nearest first.
    const compact = typeof window !== 'undefined' && window.innerWidth < 768
    const radius = compact ? CITY_STREAM_RADIUS_MOBILE : CITY_STREAM_RADIUS_DESKTOP
    const radiusSq = radius * radius
    const [cx, , cz] = INITIAL_CAMERA
    const near: Array<{ chunk: CityChunk; d2: number }> = []
    for (const chunk of city.chunks) {
      const d2 = chunkDistanceSq(chunk, cx, cz)
      if (d2 <= radiusSq) near.push({ chunk, d2 })
    }
    near.sort((a, b) => a.d2 - b.d2)
    for (const item of near) {
      const mesh = buildChunkMesh(runtime, item.chunk)
      mesh.visible = true
    }

    return () => {
      for (const mesh of Array.from(runtime.built.values())) {
        group.remove(mesh)
        mesh.geometry.dispose()
        const chunkMaterial = mesh.material as THREE.ShaderMaterial
        chunkMaterial.uniforms.uNameAtlas.value?.dispose?.()
        chunkMaterial.dispose()
        mesh.dispose()
      }
      runtime.built.clear()
      if (runtimeRef.current === runtime) runtimeRef.current = null
    }
  }, [city, material, baseGeometry])

  // Make sure the selected tower (and its inspect pocket) exists even when far away.
  useEffect(() => {
    const runtime = runtimeRef.current
    if (!runtime || !city || selectedId === null) return
    const g = selectedId - city.generatedBase
    if (g < 0 || g >= city.generatedCount) return
    const ci = runtime.indexToChunk[g]
    const chunk = city.chunks[ci]
    if (!chunk) return
    const height = city.h[g]
    const pocket = generatedInspectMetrics(height).focusRadius + 18
    const x = city.x[g]
    const z = city.z[g]
    if (!runtime.built.has(chunk.key)) {
      const mesh = buildChunkMesh(runtime, chunk)
      mesh.visible = true
    }
    const pocketSq = pocket * pocket
    for (const other of city.chunks) {
      if (runtime.built.has(other.key)) continue
      if (chunkDistanceSq(other, x, z) <= pocketSq) buildChunkMesh(runtime, other)
    }
  }, [selectedId, city])

  useFrame((state, rawDelta) => {
    const runtime = runtimeRef.current
    if (!runtime) return
    const dt = Math.min(rawDelta, 0.05)
    const store = useStreet.getState()
    const uniforms = runtime.material.uniforms

    // inspect cutaway
    const selected = resolveDeveloper(store.selectedId, runtime.city, store.devs)
    let focusTarget = 0
    if (store.phase === 'inspect' && selected && selected.kind === 'generated') {
      focusTarget = 1
      const metrics = generatedInspectMetrics(selected.height)
      ;(uniforms.uFocusPos.value as THREE.Vector3).set(selected.x, selected.z, metrics.focusRadius)
    }
    runtime.focusMix += (focusTarget - runtime.focusMix) * (1 - Math.exp(-dt * 7))
    if (Math.abs(runtime.focusMix - focusTarget) < 0.001) runtime.focusMix = focusTarget
    uniforms.uFocusMix.value = runtime.focusMix

    // hover highlight follows CPU picking (or R3F hero hover)
    const hovered =
      store.phase === 'free' && !store.indexOpen
        ? resolveDeveloper(store.hoveredId, runtime.city, store.devs)
        : null
    if (hovered && hovered.kind === 'generated') {
      ;(uniforms.uHoverPos.value as THREE.Vector2).set(hovered.x, hovered.z)
      uniforms.uHoverMix.value = 1
    } else {
      uniforms.uHoverMix.value = 0
    }

    // streaming by camera distance
    const cam = state.camera.position
    const compact = typeof window !== 'undefined' && window.innerWidth < 768
    const radius = compact ? CITY_STREAM_RADIUS_MOBILE : CITY_STREAM_RADIUS_DESKTOP
    const radiusSq = radius * radius
    const keepSq = (radius + 28) * (radius + 28)
    const forcedKey =
      store.phase === 'inspect' && selected && selected.kind === 'generated'
        ? runtime.city.chunks[runtime.indexToChunk[selected.id - runtime.city.generatedBase]]?.key ?? ''
        : ''

    const pending: Array<{ chunk: CityChunk; d2: number }> = []
    for (const chunk of runtime.city.chunks) {
      const d2 = chunkDistanceSq(chunk, cam.x, cam.z)
      const entry = runtime.built.get(chunk.key)
      const forced = chunk.key === forcedKey
      if (d2 <= radiusSq || forced) {
        if (entry) {
          if (!entry.visible) entry.visible = true
        } else {
          pending.push({ chunk, d2 })
        }
      } else if (entry && entry.visible && d2 > keepSq) {
        entry.visible = false
      }
    }

    if (pending.length > 0) {
      pending.sort((a, b) => a.d2 - b.d2)
      const limit = Math.min(pending.length, MAX_BUILDS_PER_FRAME)
      for (let i = 0; i < limit; i += 1) {
        const mesh = buildChunkMesh(runtime, pending[i].chunk)
        mesh.visible = pending[i].d2 <= radiusSq || pending[i].chunk.key === forcedKey
      }
      if (runtime.built.size > MAX_CACHED_CHUNKS) evictFarChunks(runtime, cam.x, cam.z, forcedKey)
    }

    // Read-only stats for debugging / automated QA (dev server only).
    if (import.meta.env.DEV) {
      let visibleCount = 0
      for (const mesh of runtime.built.values()) if (mesh.visible) visibleCount += 1
      ;(window as unknown as { __gitStreetCity?: unknown }).__gitStreetCity = {
        built: runtime.built.size,
        visible: visibleCount,
        chunks: runtime.city.chunks.length,
        focusMix: runtime.focusMix,
        selected: selected && selected.kind === 'generated' ? [selected.x, selected.z, selected.height] : null,
      }
    }
  })

  return (
    <>
      <group ref={groupRef} />

      {selectedGenerated && <SelectionBeacon dev={selectedGenerated} />}
    </>
  )
}
