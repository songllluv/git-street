import { useMemo } from 'react'
import * as THREE from 'three'
import {
  ALLEY_HALF,
  BLOCK_D,
  BLOCK_W,
  CITY_PX,
  CITY_PZ,
  GRID_ROAD_HALF,
  MAIN_ROAD_NORTH_END,
} from '../data/roads'
import { ROAD_HALF, STREET_HALF_LENGTH } from '../data/snapshot'
import { SCENE_FOG_COLOR, SCENE_FOG_DENSITY } from './cityConfig'

const VERTEX = /* glsl */ `
  varying vec3 vWorldPos;
  varying float vFogDepth;
  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vFogDepth = -(viewMatrix * worldPos).z;
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`

const FRAGMENT = /* glsl */ `
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  varying vec3 vWorldPos;
  varying float vFogDepth;

  const float PX = ${CITY_PX.toFixed(2)};
  const float PZ = ${CITY_PZ.toFixed(2)};
  const float BLOCK_W = ${BLOCK_W.toFixed(2)};
  const float BLOCK_D = ${BLOCK_D.toFixed(2)};
  const float GRID_HALF = ${GRID_ROAD_HALF.toFixed(2)};
  const float ALLEY_HALF = ${ALLEY_HALF.toFixed(2)};
  const float MAIN_HALF = ${ROAD_HALF.toFixed(2)};
  const float MAIN_NORTH = ${MAIN_ROAD_NORTH_END.toFixed(2)};
  const float MAIN_SOUTH = ${STREET_HALF_LENGTH.toFixed(2)};

  float hash21(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  // Anti-aliased coverage of [a,b] for a world-space coordinate x with pixel footprint w.
  float band(float x, float a, float b, float w) {
    float fw = max(w, 1e-4);
    return clamp((x - a) / fw + 0.5, 0.0, 1.0) - clamp((x - b) / fw + 0.5, 0.0, 1.0);
  }

  void main() {
    vec2 w = vWorldPos.xz;
    float absX = abs(w.x);
    float absZ = abs(w.y);

    // Grid road distances: avenues are N-S (constant x), streets are E-W (constant z).
    float dA = abs(mod(w.x, PX) - PX * 0.5);
    float dS = abs(mod(w.y, PZ) - PZ * 0.5);
    float fwA = fwidth(dA);
    float fwS = fwidth(dS);

    float cityArea = 1.0 - smoothstep(1160.0, 1320.0, max(absX, absZ));
    float avenueCore = (1.0 - smoothstep(GRID_HALF - 0.2, GRID_HALF, dA)) * cityArea;
    float streetCore = (1.0 - smoothstep(GRID_HALF - 0.2, GRID_HALF, dS)) * cityArea;

    float mainCore =
      (1.0 - smoothstep(MAIN_HALF - 0.28, MAIN_HALF, absX)) *
      smoothstep(MAIN_NORTH - 0.25, MAIN_NORTH + 0.05, w.y) *
      (1.0 - smoothstep(MAIN_SOUTH - 0.25, MAIN_SOUTH + 0.05, w.y));

    // Service alley through the middle of every generated block.
    float col = floor(w.x / PX + 0.5);
    float row = floor(w.y / PZ + 0.5);
    float bx = col * PX;
    float bz = row * PZ;
    float blockPresent = step(0.5, abs(col)) + step(4.5, abs(row));
    blockPresent = clamp(blockPresent, 0.0, 1.0);
    float dBx = abs(w.x - bx);
    float dBz = abs(w.y - bz);
    float insideBlock =
      blockPresent *
      (1.0 - smoothstep(BLOCK_W * 0.5 - 0.18, BLOCK_W * 0.5, dBx)) *
      (1.0 - smoothstep(BLOCK_D * 0.5 - 0.18, BLOCK_D * 0.5, dBz));
    float alley =
      (1.0 - smoothstep(ALLEY_HALF - 0.16, ALLEY_HALF, dBx)) *
      (1.0 - smoothstep(BLOCK_D * 0.5 - 0.2, BLOCK_D * 0.5, dBz)) *
      blockPresent;

    float road = clamp(max(max(avenueCore, streetCore), max(mainCore, alley)), 0.0, 1.0);

    // ── surfaces ────────────────────────────────────────────────────────────
    // Concrete promenade outside blocks, slightly darker inside block interiors.
    vec3 promenade = vec3(0.030, 0.033, 0.058);
    vec3 blockFloor = vec3(0.019, 0.021, 0.040);
    vec3 colBase = mix(promenade, blockFloor, insideBlock);

    // Large paving slabs on the promenade, fine gaps inside blocks.
    vec2 tile = w / 3.2;
    vec2 tf = abs(fract(tile) - 0.5);
    float seam = smoothstep(0.468, 0.5, max(tf.x, tf.y));
    colBase *= 1.0 - seam * 0.32 * (1.0 - insideBlock);
    float grainP = hash21(floor(w * 1.9));
    colBase *= 0.86 + 0.28 * grainP;

    // Asphalt with a coarse aggregate sparkle.
    float grainA = hash21(floor(w * 2.6) + 17.0);
    float patchNoise = hash21(floor(w * 0.31) + 3.0);
    vec3 asphalt = vec3(0.0095, 0.0115, 0.023) * (0.78 + 0.34 * grainA) * (0.86 + 0.28 * patchNoise);
    // Alleys get a slightly warmer, dirtier asphalt.
    asphalt = mix(asphalt, asphalt * vec3(1.18, 1.06, 1.15), alley);

    vec3 col = mix(colBase, asphalt, road);

    // ── grid road markings ──────────────────────────────────────────────────
    // Keep intersections clean; markings resume once past the junction boxes.
    float awayA = smoothstep(GRID_HALF + 0.25, GRID_HALF + 0.75, dS);
    float awayS = smoothstep(GRID_HALF + 0.25, GRID_HALF + 0.75, dA);
    float clearA = avenueCore * awayA * cityArea;
    float clearS = streetCore * awayS * cityArea;
    // The curated main street carries its own 3D markings.
    float notMain = 1.0 - (1.0 - smoothstep(MAIN_HALF + 0.15, MAIN_HALF + 0.35, absX)) *
      smoothstep(MAIN_NORTH - 0.5, MAIN_NORTH, w.y) * (1.0 - smoothstep(MAIN_SOUTH, MAIN_SOUTH + 0.5, w.y));

    float amber = 0.0;
    float white = 0.0;

    // N-S avenues: double amber centre line, white edge lines, dashed lane divider.
    amber += clearA * (band(dA, 0.07, 0.15, fwA) + band(dA, 0.25, 0.33, fwA));
    white += clearA * band(dA, GRID_HALF - 0.42, GRID_HALF - 0.33, fwA);
    float dashA = step(0.42, fract(w.y / 6.4));
    white += clearA * band(dA, 1.68, 1.80, fwA) * dashA;

    // E-W streets: double amber centre line and edge lines; dashed lane divider.
    amber += clearS * notMain * (band(dS, 0.07, 0.15, fwS) + band(dS, 0.25, 0.33, fwS));
    white += clearS * notMain * band(dS, GRID_HALF - 0.42, GRID_HALF - 0.33, fwS);
    float dashS = step(0.45, fract(w.x / 6.2));
    white += clearS * notMain * band(dS, 1.68, 1.80, fwS) * dashS;

    // Zebra crossings around every grid junction (on the approaches).
    float zebraA = step(0.46, fract(w.x / 1.08 + col * 0.5));
    float zebraS = step(0.46, fract(w.y / 1.08 + row * 0.5));
    float crossOnA = (1.0 - smoothstep(GRID_HALF - 0.45, GRID_HALF - 0.2, dA)) *
      band(dS, GRID_HALF + 0.42, GRID_HALF + 2.55, fwS) * zebraS * cityArea;
    float crossOnS = (1.0 - smoothstep(GRID_HALF - 0.45, GRID_HALF - 0.2, dS)) *
      band(dA, GRID_HALF + 0.42, GRID_HALF + 2.55, fwA) * zebraA * cityArea * notMain;
    white += (crossOnA + crossOnS) * 0.85;

    // Main-street zebra crossings are 3D meshes in Street.tsx; keep the shader
    // from painting a second set below them.

    // Distance-based fade of thin markings reduces moire far from the camera.
    float markFade = 1.0 - smoothstep(110.0, 260.0, vFogDepth);
    amber *= markFade * (1.0 - road * 0.0);
    white *= markFade;
    col += vec3(0.62, 0.40, 0.09) * clamp(amber, 0.0, 1.6) * road;
    col += vec3(0.34, 0.39, 0.52) * clamp(white, 0.0, 1.6) * road;

    // Subtle neon lift along the curated corridor so the ground reads under bloom.
    float corridorGlow = (1.0 - smoothstep(7.0, 20.0, absX)) * smoothstep(MAIN_NORTH - 8.0, MAIN_NORTH + 20.0, w.y) *
      (1.0 - smoothstep(MAIN_SOUTH - 20.0, MAIN_SOUTH + 8.0, abs(w.y)));
    col += vec3(0.014, 0.018, 0.040) * corridorGlow;

    float fogF = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
    col = mix(col, uFogColor, fogF);

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

export function CityGround() {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        name: 'CityGroundShader',
        uniforms: {
          uFogColor: { value: new THREE.Color(SCENE_FOG_COLOR) },
          uFogDensity: { value: SCENE_FOG_DENSITY },
        },
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        depthWrite: true,
      }),
    [],
  )

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.04, 0]} material={material} renderOrder={0}>
      <planeGeometry args={[4200, 4200]} />
    </mesh>
  )
}
