import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { hashString, mulberry32 } from '../lib/random'
import { getSteamTexture } from './textures'

const RAIN_COUNT = 1500
const RAIN_AREA_X = 25
const RAIN_AREA_Z_BACK = 27
const RAIN_AREA_Z_FRONT = 9
const RAIN_TOP = 34

/** Slanted rain drawn as one LineSegments buffer that travels with the camera. */
function Rain() {
  const ref = useRef<THREE.LineSegments>(null)

  const { positions, drops } = useMemo(() => {
    const rng = mulberry32(hashString('git-street-rain'))
    const positions = new Float32Array(RAIN_COUNT * 2 * 3)
    const drops = Array.from({ length: RAIN_COUNT }, () => ({
      x: (rng() - 0.5) * RAIN_AREA_X * 2,
      y: rng() * RAIN_TOP,
      z: -RAIN_AREA_Z_BACK + rng() * (RAIN_AREA_Z_BACK + RAIN_AREA_Z_FRONT),
      speed: 25 + rng() * 22,
      length: 0.65 + rng() * 1.15,
    }))
    return { positions, drops }
  }, [])

  useFrame(({ camera }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05)
    const group = ref.current
    if (!group) return
    group.position.x = camera.position.x
    group.position.z = camera.position.z

    for (let i = 0; i < RAIN_COUNT; i += 1) {
      const d = drops[i]
      d.y -= d.speed * dt
      d.x -= d.speed * 0.07 * dt
      if (d.y < -0.5) {
        d.y += RAIN_TOP + 1.5
        d.x = (Math.random() - 0.5) * RAIN_AREA_X * 2
      }
      if (d.x < -RAIN_AREA_X) d.x += RAIN_AREA_X * 2

      const o = i * 6
      positions[o] = d.x
      positions[o + 1] = d.y
      positions[o + 2] = d.z
      positions[o + 3] = d.x + d.length * 0.075
      positions[o + 4] = d.y + d.length
      positions[o + 5] = d.z
    }
    const attr = group.geometry.getAttribute('position') as THREE.BufferAttribute
    attr.needsUpdate = true
  })

  return (
    <lineSegments ref={ref} frustumCulled={false} renderOrder={5}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} usage={THREE.DynamicDrawUsage} />
      </bufferGeometry>
      <lineBasicMaterial
        color="#a9d4ff"
        transparent
        opacity={0.24}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
        toneMapped={false}
        fog={false}
      />
    </lineSegments>
  )
}

const VENTS: Array<[number, number]> = [
  [-2.2, 52],
  [2.6, 22],
  [-1.6, -22],
  [2.4, -58],
]
const PUFFS_PER_VENT = 7

/** Warm steam drifting out of four manholes. */
function Steam() {
  const sprites = useRef<Array<THREE.Sprite | null>>([])
  const seeds = useMemo(() => {
    const rng = mulberry32(hashString('git-street-steam'))
    return Array.from({ length: VENTS.length * PUFFS_PER_VENT }, () => ({
      x: (rng() - 0.5) * 0.7,
      z: (rng() - 0.5) * 0.7,
      phase: rng(),
      driftX: (rng() - 0.5) * 1.8,
      driftZ: (rng() - 0.5) * 1.8,
      spin: (rng() - 0.5) * 0.5,
    }))
  }, [])
  const texture = getSteamTexture()

  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    for (let v = 0; v < VENTS.length; v += 1) {
      const [vx, vz] = VENTS[v]
      for (let p = 0; p < PUFFS_PER_VENT; p += 1) {
        const idx = v * PUFFS_PER_VENT + p
        const sprite = sprites.current[idx]
        if (!sprite) continue
        const s = seeds[idx]
        const u = (t * 0.13 + s.phase) % 1
        sprite.position.set(
          vx + s.x + s.driftX * u + Math.sin(t * 0.4 + idx) * 0.2,
          0.3 + u * 5.8,
          vz + s.z + s.driftZ * u,
        )
        const size = 0.9 + u * 4.4
        sprite.scale.set(size, size, 1)
        const material = sprite.material as THREE.SpriteMaterial
        material.opacity = Math.sin(Math.PI * Math.min(1, u * 1.15)) * 0.2
        material.rotation = s.spin * t + idx
      }
    }
  })

  return (
    <group>
      {VENTS.flatMap(([vx, vz], v) =>
        Array.from({ length: PUFFS_PER_VENT }, (_, p) => {
          const idx = v * PUFFS_PER_VENT + p
          return (
            <sprite
              key={idx}
              ref={(el) => {
                sprites.current[idx] = el
              }}
              position={[vx, 0.3, vz]}
            >
              <spriteMaterial
                map={texture}
                color="#c9c2f2"
                transparent
                opacity={0}
                depthWrite={false}
                toneMapped={false}
              />
            </sprite>
          )
        }),
      )}
    </group>
  )
}

export function Atmosphere() {
  return (
    <group>
      <Rain />
      <Steam />
    </group>
  )
}
