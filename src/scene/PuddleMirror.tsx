import { useMemo } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { Reflector } from 'three/examples/jsm/objects/Reflector.js'
import { ROAD_HALF, STREET_HALF_LENGTH } from '../data/snapshot'

/**
 * Rain puddles on the road.
 *
 * A planar Reflector re-renders the street from a mirrored camera every frame.
 * Its custom shader sculpts that mirror with Perlin noise: the fbm height field
 * is thresholded into puddle masks, and the reflection only appears where the
 * noise rises above the threshold. A wider, softer band around each threshold
 * leaves a damp sheen, rain ripples disturb the reflection lookup, and a
 * fresnel term keeps steeper (near) puddles dimmer than grazing (far) ones.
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

  void main() {
    vec2 world = vWorldPos.xz;

    // ── Perlin height field, remapped to roughly [0, 1] ────────────────────
    vec2 q = world * uScale;
    float drift = uTime * 0.004;
    float height = fbm(q + vec2(drift, drift * 0.6)) * 0.86 + 0.5;

    // The crowned road centre sheds water; puddles gather towards the gutters.
    float side = abs(world.x);
    height -= 0.075 * (1.0 - smoothstep(0.5, 5.2, side));
    height += 0.085 * smoothstep(3.6, 6.9, side);

    // Threshold the height: above it = standing water, below it = dry asphalt.
    float pool = smoothstep(uThreshold - uSoftness, uThreshold + uSoftness, height);
    float damp = smoothstep(uThreshold - 0.13, uThreshold + 0.01, height) * (1.0 - pool);

    // ── rain ripples: two drifting noise fields push the reflection lookup ──
    vec2 rq = q * 3.4;
    vec2 ripple = vec2(
      fbm(rq + vec2(0.0, -uTime * 0.85)),
      fbm(rq + vec2(5.2, -uTime * 0.7) + 2.3)
    );
    vec2 uv = vReflectUv.xy / max(vReflectUv.w, 0.0001);
    uv += ripple * uRipple * (0.3 + 0.7 * pool);
    uv = clamp(uv, vec2(0.002), vec2(0.998));

    // Soft three-tap lookup: crisper in the middle of a puddle, softer at its rim.
    float spread = mix(0.0042, 0.0011, pool);
    vec3 refl = texture2D(tDiffuse, uv).rgb * 0.56;
    refl += texture2D(tDiffuse, uv + vec2(spread, spread * 0.45)).rgb * 0.22;
    refl += texture2D(tDiffuse, uv + vec2(-spread * 0.7, -spread)).rgb * 0.22;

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
    uScale: { value: 0.125 },
    uThreshold: { value: 0.555 },
    uSoftness: { value: 0.03 },
    uRipple: { value: 0.0075 },
    uReflectivity: { value: 1 },
    uTint: { value: new THREE.Vector3(0.9, 0.95, 1.06) },
  },
  vertexShader: VERTEX_SHADER,
  fragmentShader: FRAGMENT_SHADER,
}

const REFLECTION_Y = 0.03

export function PuddleMirror() {
  const gl = useThree((s) => s.gl)

  // Created once for the app's lifetime; the canvas never unmounts while the street is open.
  const reflector = useMemo(() => {
    const buffer = gl.getDrawingBufferSize(new THREE.Vector2())
    const compact = typeof window !== 'undefined' && window.innerWidth < 768
    const scale = compact ? 0.45 : 0.6
    const textureWidth = THREE.MathUtils.clamp(Math.round(buffer.x * scale), 512, 1280)
    const textureHeight = THREE.MathUtils.clamp(Math.round(buffer.y * scale), 320, 800)

    const mesh = new Reflector(new THREE.PlaneGeometry(ROAD_HALF * 2, STREET_HALF_LENGTH * 2), {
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

    return mesh
  }, [gl])

  useFrame((state) => {
    const material = reflector.material as THREE.ShaderMaterial
    material.uniforms.uTime.value = state.clock.elapsedTime
  })

  return <primitive object={reflector} />
}
