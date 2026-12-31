import { useMemo } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { Reflector } from 'three/examples/jsm/objects/Reflector.js'
import {
  ALLEY_HALF,
  BLOCK_D,
  CITY_PX,
  CITY_PZ,
  GRID_ROAD_HALF,
  MAIN_ROAD_NORTH_END,
  PLAZA_HALF_X,
  PLAZA_MAX_Z,
  PLAZA_MIN_Z,
} from '../data/roads'
import { PASSAGE_SCALE, ROAD_HALF, STREET_HALF_LENGTH } from '../data/snapshot'

/**
 * Rain puddles on the whole road network.
 *
 * A single planar Reflector re-renders the scene from the mirrored camera.
 * The custom fragment shader evaluates the same Manhattan grid as CityGround
 * (main boulevard, N-S avenues, E-W cross streets, block alleys, landmark
 * forecourt) and only lets puddles / damp sheen appear on asphalt. A Perlin
 * fbm height field is thresholded into puddle masks; a five-tap softened
 * lookup and a very gentle ripple keep reflections calm instead of shimmering
 * (the previous sharper, faster ripple made the Git City landmark flicker).
 */

const VERTEX_SHADER = /* glsl */ `
  uniform mat4 textureMatrix;

  varying vec4 vReflectUv;
  varying vec3 vWorldPos;

  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vReflectUv = textureMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`

const FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 color;
  uniform sampler2D tDiffuse;

  uniform float uTime;
  uniform float uScale;
  uniform float uThreshold;
  uniform float uSoftness;
  uniform float uRipple;
  uniform float uReflectivity;
  uniform vec3 uTint;

  varying vec4 vReflectUv;
  varying vec3 vWorldPos;

  const float PX = ${CITY_PX.toFixed(2)};
  const float PZ = ${CITY_PZ.toFixed(2)};
  const float BLOCK_D = ${BLOCK_D.toFixed(2)};
  const float GRID_HALF = ${GRID_ROAD_HALF.toFixed(2)};
  const float ALLEY_HALF = ${ALLEY_HALF.toFixed(2)};
  const float MAIN_HALF = ${ROAD_HALF.toFixed(2)};
  const float MAIN_NORTH = ${MAIN_ROAD_NORTH_END.toFixed(2)};
  const float MAIN_SOUTH = ${STREET_HALF_LENGTH.toFixed(2)};
  const float S = ${PASSAGE_SCALE.toFixed(2)};
  const float PLAZA_HALF_X = ${PLAZA_HALF_X.toFixed(2)};
  const float PLAZA_MIN_Z = ${PLAZA_MIN_Z.toFixed(2)};
  const float PLAZA_MAX_Z = ${PLAZA_MAX_Z.toFixed(2)};

  // ── 2D gradient (Perlin) noise ──────────────────────────────────────────
  vec2 gradient(vec2 cell) {
    float angle = fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453) * 6.2831853;
    return vec2(cos(angle), sin(angle));
  }

  float perlin(vec2 p) {
    vec2 cell = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    float n00 = dot(gradient(cell + vec2(0.0, 0.0)), f - vec2(0.0, 0.0));
    float n10 = dot(gradient(cell + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
    float n01 = dot(gradient(cell + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
    float n11 = dot(gradient(cell + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));
    return mix(mix(n00, n10, u.x), mix(n01, n11, u.x), u.y);
  }

  // 4 octaves, each rotated to hide the lattice; result ≈ [-0.5, 0.5]
  float fbm(vec2 p) {
    float value = 0.0;
    float amplitude = 0.5;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      value += amplitude * perlin(p);
      p = rot * p * 2.07 + 11.3;
      amplitude *= 0.5;
    }
    return value;
  }

  // 1 on the drivable / puddle-capable network, 0 on sidewalks and block interiors.
  float wetMask(vec2 w) {
    float absX = abs(w.x);
    float city = 1.0 - smoothstep(1250.0, 1380.0, max(absX, abs(w.y)));
    float dA = abs(mod(w.x, PX) - PX * 0.5);
    float dS = abs(mod(w.y, PZ) - PZ * 0.5);
    // Feather the wet boundary slightly beyond the asphalt edge. This avoids
    // the mirror looking like it has been cut with a hard stencil at curbs.
    const float EDGE_FADE = 0.95;
    float avenue = (1.0 - smoothstep(GRID_HALF - 0.12, GRID_HALF + EDGE_FADE, dA)) * city;
    float street = (1.0 - smoothstep(GRID_HALF - 0.12, GRID_HALF + EDGE_FADE, dS)) * city;
    float mainRoad = (1.0 - smoothstep(MAIN_HALF - 0.12, MAIN_HALF + EDGE_FADE, absX)) *
      smoothstep(MAIN_NORTH - EDGE_FADE, MAIN_NORTH + 0.15, w.y) *
      (1.0 - smoothstep(MAIN_SOUTH - 0.15, MAIN_SOUTH + EDGE_FADE, w.y));

    float blockCol = floor(w.x / PX + 0.5);
    float blockRow = floor(w.y / PZ + 0.5);
    float present = step(0.5, abs(blockCol)) + step(3.5, abs(blockRow));
    present = clamp(present, 0.0, 1.0);
    float alley = (1.0 - smoothstep(ALLEY_HALF - 0.12, ALLEY_HALF + 0.45, abs(w.x - blockCol * PX))) *
      (1.0 - smoothstep(BLOCK_D * 0.5 - 0.2, BLOCK_D * 0.5 + EDGE_FADE, abs(w.y - blockRow * PZ))) * present;

    // Glossy landmark forecourt from behind the tower up to the cross-street curb.
    float plaza = (1.0 - smoothstep(PLAZA_HALF_X * 0.64, PLAZA_HALF_X * 0.86, absX)) *
      smoothstep(PLAZA_MIN_Z, PLAZA_MIN_Z + 3.0, w.y) *
      (1.0 - smoothstep(PLAZA_MAX_Z - 1.8, PLAZA_MAX_Z + 0.2, w.y));

    return clamp(max(max(max(avenue, street), max(mainRoad, alley)), plaza), 0.0, 1.0);
  }

  void main() {
    vec2 world = vWorldPos.xz;
    float road = wetMask(world);
    if (road <= 0.001) discard;

    // ── Perlin height field, remapped to roughly [0, 1] ────────────────────
    vec2 q = world * uScale;
    float drift = uTime * 0.0012;

    // Domain-warp the broad noise with a second field. This breaks up the
    // rounded, oversized puddles into irregular, torn-looking shorelines.
    vec2 warp = vec2(
      fbm(q * 0.62 + vec2(17.1, 4.7)),
      fbm(q * 0.62 + vec2(-8.3, 21.4))
    );
    vec2 puddleQ = q + warp * 1.75 + vec2(drift, drift * 0.6);
    float height = fbm(puddleQ) * 1.08 + 0.5;
    height += fbm(puddleQ * 2.7 + 31.7) * 0.16;

    // The crowned main boulevard sheds water; puddles gather toward its gutters.
    float mainMask = (1.0 - smoothstep(MAIN_HALF - 0.2, MAIN_HALF, abs(world.x))) *
      smoothstep(MAIN_NORTH - 0.1, MAIN_NORTH + 0.1, world.y) *
      (1.0 - smoothstep(MAIN_SOUTH - 0.1, MAIN_SOUTH + 0.1, world.y));
    float side = abs(world.x);
    height -= mainMask * 0.075 * (1.0 - smoothstep(0.5 * S, 5.2 * S, side));
    height += mainMask * 0.085 * smoothstep(3.6 * S, 6.9 * S, side);

    // Threshold the height: above it = standing water, below it = dry asphalt.
    float pool = smoothstep(uThreshold - uSoftness, uThreshold + uSoftness, height) * road;
    float damp = smoothstep(uThreshold - 0.13, uThreshold + 0.01, height) * (1.0 - pool) * road;

    // ── rain ripples: slow, low-amplitude distortion (no aggressive flicker) ──
    vec2 rq = q * 2.9;
    vec2 ripple = vec2(
      fbm(rq + vec2(0.0, -uTime * 0.24)),
      fbm(rq + vec2(5.2, -uTime * 0.19) + 2.3)
    );
    vec2 uv = vReflectUv.xy / max(vReflectUv.w, 0.0001);
    uv += ripple * uRipple * (0.25 + 0.75 * pool);
    uv = clamp(uv, vec2(0.002), vec2(0.998));

    // Five-tap soft mirror lookup: crisper at a puddle's heart, softer at its rim.
    float spread = mix(0.0025, 0.00085, pool);
    vec3 refl = texture2D(tDiffuse, uv).rgb * 0.36;
    refl += texture2D(tDiffuse, uv + vec2(spread, spread * 0.35)).rgb * 0.16;
    refl += texture2D(tDiffuse, uv + vec2(-spread * 0.8, spread * 0.5)).rgb * 0.16;
    refl += texture2D(tDiffuse, uv + vec2(spread * 0.45, -spread)).rgb * 0.16;
    refl += texture2D(tDiffuse, uv + vec2(-spread * 0.55, -spread * 0.7)).rgb * 0.16;

    // Grazing angles mirror almost fully; steep looks down are weaker.
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(1.0 - clamp(viewDir.y, 0.0, 1.0), 1.5);

    float mirror = pool * mix(0.8, 0.97, fresnel);
    float sheen = damp * mix(0.1, 0.2, fresnel);
    float alpha = clamp(mirror + sheen, 0.0, 1.0) * uReflectivity;

    vec3 col = refl * uTint;
    // Puddle interiors lean slightly blue and darker at their steepest point.
    col *= mix(0.86, 1.0, fresnel);

    gl_FragColor = vec4(col, alpha);

    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

const PUDDLE_SHADER = {
  name: 'PuddleReflectorShader',
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    uTime: { value: 0 },
    uScale: { value: 0.17 },
    uThreshold: { value: 0.59 },
    uSoftness: { value: 0.018 },
    // Calm, low-amplitude ripple (was 0.0075 with fast scrolling noise).
    uRipple: { value: 0.0022 },
    uReflectivity: { value: 1 },
    uTint: { value: new THREE.Vector3(0.9, 0.95, 1.06) },
  },
  vertexShader: VERTEX_SHADER,
  fragmentShader: FRAGMENT_SHADER,
}

const REFLECTION_Y = 0.03
/** One large reflector covers the whole streamed city; the shader masks puddles. */
const MIRROR_SPAN = 2800

export function PuddleMirror() {
  const gl = useThree((s) => s.gl)

  // Created once for the app's lifetime; the canvas never unmounts while the street is open.
  const reflector = useMemo(() => {
    const buffer = gl.getDrawingBufferSize(new THREE.Vector2())
    const compact = typeof window !== 'undefined' && window.innerWidth < 768
    const scale = compact ? 0.45 : 0.6
    const textureWidth = THREE.MathUtils.clamp(Math.round(buffer.x * scale), 512, 1280)
    const textureHeight = THREE.MathUtils.clamp(Math.round(buffer.y * scale), 320, 800)

    const mesh = new Reflector(new THREE.PlaneGeometry(MIRROR_SPAN, MIRROR_SPAN), {
      clipBias: 0.003,
      textureWidth,
      textureHeight,
      multisample: 0,
      shader: PUDDLE_SHADER,
    })
    mesh.name = 'PuddleMirror'
    mesh.rotation.x = -Math.PI / 2
    mesh.position.set(0, REFLECTION_Y, 0)
    mesh.renderOrder = 3
    mesh.frustumCulled = false

    const material = mesh.material as THREE.ShaderMaterial
    material.transparent = true
    material.depthWrite = false
    material.toneMapped = true

    if (import.meta.env.DEV) {
      ;(window as unknown as { __gitStreetMirror?: unknown }).__gitStreetMirror = material
    }

    return mesh
  }, [gl])

  useFrame((state) => {
    const material = reflector.material as THREE.ShaderMaterial
    material.uniforms.uTime.value = state.clock.elapsedTime
  })

  return <primitive object={reflector} />
}
