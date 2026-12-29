import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Stars } from '@react-three/drei'
import * as THREE from 'three'
import { mulberry32 } from '../lib/random'
import { getGlowTexture } from './textures'

const SKY_RADIUS = 430

const skyVertex = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const skyFragment = /* glsl */ `
  varying vec3 vDir;
  uniform vec3 uZenith;
  uniform vec3 uMid;
  uniform vec3 uHorizon;

  void main() {
    vec3 d = normalize(vDir);
    float h = d.y;

    vec3 low = vec3(0.012, 0.010, 0.028);
    vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.18, h));
    col = mix(col, uZenith, smoothstep(0.12, 0.72, h));
    col = mix(low, col, smoothstep(-0.08, 0.02, h));

    // warm magenta glow on the northern horizon (the end of the street)
    float north = pow(max(0.0, -d.z), 4.0);
    float band = exp(-abs(h - 0.035) * 14.0);
    col += vec3(0.42, 0.08, 0.34) * north * band;
    col += vec3(0.08, 0.03, 0.12) * north * exp(-abs(h) * 3.0);

    // cool glow on the southern horizon (behind the entrance)
    float south = pow(max(0.0, d.z), 4.0);
    col += vec3(0.03, 0.10, 0.22) * south * exp(-abs(h - 0.03) * 10.0);

    // faint haze line
    col += vec3(0.05, 0.045, 0.11) * exp(-abs(h) * 16.0);

    // subtle dithering to avoid banding
    float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
    col += (n - 0.5) * 0.012;

    gl_FragColor = vec4(col, 1.0);
  }
`

function makeMoonTexture(): THREE.CanvasTexture {
  const S = 512
  const canvas = document.createElement('canvas')
  canvas.width = S
  canvas.height = S
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('2D canvas unavailable')
  const cx = S / 2
  const cy = S / 2
  const r = S * 0.44

  // striped synthwave sun
  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.clip()
  const g = ctx.createLinearGradient(0, cy - r, 0, cy + r)
  g.addColorStop(0, '#fff0a8')
  g.addColorStop(0.28, '#ffc058')
  g.addColorStop(0.58, '#ff5f7e')
  g.addColorStop(0.82, '#d726c9')
  g.addColorStop(1, '#6d2cff')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, S, S)

  // soft mottling
  const rng = mulberry32(0x5eed)
  for (let i = 0; i < 26; i += 1) {
    ctx.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(40,0,80,0.08)'
    ctx.beginPath()
    ctx.ellipse(cx + (rng() - 0.5) * r * 1.6, cy + (rng() - 0.5) * r * 1.6, 16 + rng() * 46, 10 + rng() * 24, rng() * 3, 0, Math.PI * 2)
    ctx.fill()
  }

  // horizontal cut stripes in the lower half, growing thicker downward
  ctx.globalCompositeOperation = 'destination-out'
  for (let i = 0; i < 9; i += 1) {
    const y = cy + r * (0.08 + i * 0.105)
    const thickness = 3 + i * 2.5
    ctx.fillStyle = '#000'
    ctx.fillRect(0, y, S, thickness)
  }
  ctx.restore()

  // crisp inner rim
  ctx.save()
  ctx.globalCompositeOperation = 'source-over'
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.strokeStyle = 'rgba(255,236,190,0.5)'
  ctx.lineWidth = 3
  ctx.stroke()
  ctx.restore()

  // horizontal scanlines over the disc
  ctx.save()
  ctx.globalCompositeOperation = 'source-atop'
  ctx.fillStyle = 'rgba(0,0,0,0.12)'
  for (let y = 0; y < S; y += 6) ctx.fillRect(0, y, S, 1)
  ctx.restore()

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}

function Moon() {
  const texture = useMemo(() => makeMoonTexture(), [])
  useEffect(() => () => texture.dispose(), [texture])

  return (
    <group position={[22, 51, -340]}>
      <mesh position={[0, 0, -1.2]} renderOrder={-60}>
        <planeGeometry args={[190, 190]} />
        <meshBasicMaterial
          map={getGlowTexture('#ff4fa3')}
          transparent
          opacity={0.5}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          fog={false}
          toneMapped={false}
        />
      </mesh>
      <mesh renderOrder={-50}>
        <circleGeometry args={[37, 72]} />
        <meshBasicMaterial map={texture} transparent depthWrite={false} fog={false} toneMapped={false} />
      </mesh>
      {/* thin neon orbit line across the moon */}
      <mesh position={[0, -4, 0.3]} renderOrder={-49}>
        <planeGeometry args={[130, 0.45]} />
        <meshBasicMaterial color="#ff8fbf" transparent opacity={0.7} fog={false} toneMapped={false} />
      </mesh>
    </group>
  )
}

export function Sky() {
  const groupRef = useRef<THREE.Group>(null)
  const uniforms = useMemo(
    () => ({
      uZenith: { value: new THREE.Color('#03040d') },
      uMid: { value: new THREE.Color('#0d0b2c') },
      uHorizon: { value: new THREE.Color('#2c1648') },
    }),
    [],
  )

  // The dome, stars and synthwave moon travel with the camera so the sky stays
  // intact even when inspecting a tower on the far edge of the city.
  useFrame(({ camera }) => {
    groupRef.current?.position.copy(camera.position)
  })

  return (
    <group ref={groupRef}>
      <mesh renderOrder={-100} frustumCulled={false}>
        <sphereGeometry args={[SKY_RADIUS, 32, 20]} />
        <shaderMaterial
          vertexShader={skyVertex}
          fragmentShader={skyFragment}
          uniforms={uniforms}
          side={THREE.BackSide}
          depthWrite={false}
          fog={false}
        />
      </mesh>

      <Stars radius={250} depth={50} count={1500} factor={6} saturation={0} fade speed={0.45} />

      <Moon />
    </group>
  )
}
