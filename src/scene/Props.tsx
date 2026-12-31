import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { Line, RoundedBox } from '@react-three/drei'
import * as THREE from 'three'
import type { Developer } from '../types'
import { hashString, lerp, mulberry32 } from '../lib/random'
import { SIDEWALK_Y } from '../data/lamps'
import { PARKED_CARS, type ParkedCar } from '../data/parking'
import { FRONT_X } from '../data/snapshot'
import { formatInt } from '../lib/format'
import { useStreet } from '../lib/store'
import { PassageLamps } from './PassageLamps'
import {
  getGlowTexture,
  makeBannerTexture,
  makeVendingTextures,
  type VendingTextures,
} from './textures'

// ── catenary cables + festoon bulbs ─────────────────────────────────────────

interface CableSpec {
  z: number
  yLeft: number
  yRight: number
  sag: number
  bulbs: number[]
  colors: string[]
}

// Every cable, banner and bridge is attached at a hero pair centre (SLOT_Z in
// snapshot.ts) so its ends land on real facades rather than hanging over a
// cross street. Slot centres: 73.8, 89.4, 48.6, 33.0, 7.8, -7.8, -33.0, -48.6.
const CABLE_END_X = FRONT_X + 0.05
const CABLES: CableSpec[] = [
  { z: 73.8, yLeft: 15.6, yRight: 18.0, sag: 2.55, bulbs: [0.28, 0.5, 0.72], colors: ['#ff5fae', '#5fe6ff', '#ffd86b'] },
  { z: 48.6, yLeft: 19.4, yRight: 16.8, sag: 3.15, bulbs: [0.35, 0.62], colors: ['#c8ff3d', '#ff8b3d'] },
  { z: 33.0, yLeft: 17.6, yRight: 19.8, sag: 2.4, bulbs: [0.25, 0.5, 0.75], colors: ['#5fe6ff', '#ffd86b', '#ff5fae'] },
  { z: -7.8, yLeft: 21.4, yRight: 18.6, sag: 3.3, bulbs: [0.3, 0.55, 0.7], colors: ['#ffd86b', '#ff5fae', '#5fe6ff'] },
  { z: -33.0, yLeft: 17.2, yRight: 19.6, sag: 2.25, bulbs: [0.4, 0.6], colors: ['#8dffb5', '#b388ff'] },
  { z: -48.6, yLeft: 18.2, yRight: 18.2, sag: 2.7, bulbs: [0.26, 0.5, 0.74], colors: ['#ff5fae', '#c8ff3d', '#5fe6ff'] },
]

function cablePoint(spec: CableSpec, t: number): [number, number, number] {
  const x = lerp(-CABLE_END_X, CABLE_END_X, t)
  const y = lerp(spec.yLeft, spec.yRight, t) - spec.sag * 4 * t * (1 - t)
  return [x, y, spec.z]
}

function Cable({ spec }: { spec: CableSpec }) {
  const points = useMemo(() => {
    const list: Array<[number, number, number]> = []
    for (let i = 0; i <= 20; i += 1) list.push(cablePoint(spec, i / 20))
    return list
  }, [spec])

  return (
    <group>
      <Line points={points} color="#060812" lineWidth={2} transparent opacity={0.92} />
      {spec.bulbs.map((t, i) => {
        const [bx, by, bz] = cablePoint(spec, t)
        const color = spec.colors[i % spec.colors.length]
        return (
          <group key={i}>
            <Line
              points={[
                [bx, by, bz],
                [bx, by - 0.38, bz],
              ]}
              color="#060812"
              lineWidth={1}
            />
            <mesh position={[bx, by - 0.48, bz]}>
              <sphereGeometry args={[0.13, 12, 10]} />
              <meshBasicMaterial color={color} toneMapped={false} />
            </mesh>
            <sprite position={[bx, by - 0.48, bz]} scale={[1.7, 1.7, 1]}>
              <spriteMaterial
                map={getGlowTexture(color)}
                blending={THREE.AdditiveBlending}
                transparent
                opacity={0.8}
                depthWrite={false}
                toneMapped={false}
              />
            </sprite>
          </group>
        )
      })}
    </group>
  )
}

function Cables() {
  return (
    <group>
      {CABLES.map((spec) => (
        <Cable key={spec.z} spec={spec} />
      ))}
    </group>
  )
}

// ── overhead banners ────────────────────────────────────────────────────────

function Banner({
  z,
  y,
  title,
  subtitle,
  accent,
  masts = false,
}: {
  z: number
  y: number
  title: string
  subtitle: string
  accent: string
  /** Free-standing gantry poles for banners over the open plaza approach. */
  masts?: boolean
}) {
  const texture = useMemo(() => makeBannerTexture(title, subtitle, accent, 12), [title, subtitle, accent])
  useEffect(() => () => texture.dispose(), [texture])

  const W = 9.4 * 1.35
  const H = 2.35 * 1.35
  const wireY = y + H / 2 + 0.55
  const wire = useMemo(() => {
    const pts: Array<[number, number, number]> = []
    for (let i = 0; i <= 12; i += 1) {
      const t = i / 12
      pts.push([lerp(-FRONT_X, FRONT_X, t), wireY - 0.75 * 4 * t * (1 - t), z])
    }
    return pts
  }, [wireY, z])

  return (
    <group>
      <Line points={wire} color="#060812" lineWidth={1.4} transparent opacity={0.9} />
      {masts &&
        [-(FRONT_X - 0.1), FRONT_X - 0.1].map((x) => (
          <group key={x}>
            <mesh position={[x, (wireY + 0.25) / 2, z]}>
              <cylinderGeometry args={[0.14, 0.2, wireY + 0.25, 8]} />
              <meshStandardMaterial color="#0b1020" roughness={0.45} metalness={0.65} />
            </mesh>
            <mesh position={[x, wireY + 0.32, z]}>
              <sphereGeometry args={[0.16, 10, 8]} />
              <meshBasicMaterial color={accent} toneMapped={false} />
            </mesh>
          </group>
        ))}
      {[-W * 0.36, W * 0.36].map((x) => (
        <mesh key={x} position={[x, (wireY + y + H / 2) / 2, z]}>
          <cylinderGeometry args={[0.025, 0.025, wireY - (y + H / 2) + 0.1, 5]} />
          <meshStandardMaterial color="#1a2036" roughness={0.5} metalness={0.6} />
        </mesh>
      ))}
      <mesh position={[0, y, z]}>
        <boxGeometry args={[W + 0.2, H + 0.2, 0.16]} />
        <meshStandardMaterial color="#05060d" roughness={0.45} metalness={0.55} />
      </mesh>
      <mesh position={[0, y, z + 0.09]}>
        <planeGeometry args={[W, H]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
      <mesh position={[0, y, z - 0.09]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[W, H]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
      <sprite position={[0, y, z + 0.4]} scale={[W * 1.7, H * 2.4, 1]}>
        <spriteMaterial
          map={getGlowTexture(accent)}
          blending={THREE.AdditiveBlending}
          transparent
          opacity={0.2}
          depthWrite={false}
          toneMapped={false}
        />
      </sprite>
    </group>
  )
}

function Banners() {
  const total = useStreet((s) => s.city?.total ?? s.devs.length)
  return (
    <group>
      <Banner z={89.4} y={15.2} title="OPEN SOURCE" subtitle="BUILD IN PUBLIC // SHIP AFTER DARK" accent="#c8ff3d" />
      <Banner
        z={7.8}
        y={14.6}
        title="COMMIT · PUSH · REPEAT"
        subtitle={`${formatInt(total)} DEVELOPERS // ONE STREET`}
        accent="#2ee6ff"
      />
      <Banner z={-81.6} y={16.2} title="WELCOME TO GIT CITY" subtitle="END OF THE STREET // 总店" accent="#ff2e88" masts />
    </group>
  )
}

// ── sky bridges ─────────────────────────────────────────────────────────────

const BRIDGES = [
  { z: 48.6, y: 24.4, accent: '#2ee6ff', secondary: '#ffd27a' },
  { z: 7.8, y: 26.8, accent: '#ff2e88', secondary: '#8fd9ff' },
]

function SkyBridge({ z, y, accent, secondary }: (typeof BRIDGES)[number]) {
  // Spans facade to facade across the widened boulevard.
  const W = FRONT_X * 2 + 0.3
  const H = 2.25
  const D = 2.5
  const segments = 18
  const windows = Array.from({ length: segments }, (_, i) => ({
    x: -W / 2 + 1.35 + i * ((W - 2.7) / (segments - 1)),
    lit: i % 3 !== 1,
    color: i % 3 === 0 ? accent : i % 3 === 2 ? secondary : '#dfeaff',
    w: 1.4,
  }))

  return (
    <group position={[0, y, z]}>
      <mesh>
        <boxGeometry args={[W, H, D]} />
        <meshStandardMaterial color="#0a0f20" roughness={0.38} metalness={0.72} />
      </mesh>
      {/* glazed strips + lit windows on both faces */}
      {[-1, 1].map((face) => (
        <group key={face}>
          <mesh position={[0, -0.05, face * (D / 2 + 0.012)]}>
            <planeGeometry args={[W - 0.3, H - 0.62]} />
            <meshBasicMaterial color="#0d2138" transparent opacity={0.72} toneMapped={false} />
          </mesh>
          {windows.map((win, i) =>
            win.lit ? (
              <mesh key={i} position={[win.x, -0.05, face * (D / 2 + 0.03)]}>
                <planeGeometry args={[win.w, 0.64]} />
                <meshBasicMaterial color={win.color} transparent opacity={0.62} toneMapped={false} />
              </mesh>
            ) : null,
          )}
        </group>
      ))}
      {/* neon outline top + bottom */}
      {[-1.12, 1.12].map((dy) => (
        <mesh key={dy} position={[0, dy, D / 2 + 0.08]}>
          <boxGeometry args={[W + 0.1, 0.07, 0.07]} />
          <meshBasicMaterial color={accent} toneMapped={false} />
        </mesh>
      ))}
      {/* corner marker lights */}
      {[-W / 2 + 0.2, W / 2 - 0.2].map((x) => (
        <group key={x}>
          <mesh position={[x, 0, D / 2 + 0.18]}>
            <sphereGeometry args={[0.1, 8, 6]} />
            <meshBasicMaterial color={secondary} toneMapped={false} />
          </mesh>
          <sprite position={[x, 0, D / 2 + 0.24]} scale={[1.5, 1.5, 1]}>
            <spriteMaterial
              map={getGlowTexture(secondary)}
              blending={THREE.AdditiveBlending}
              transparent
              opacity={0.7}
              depthWrite={false}
              toneMapped={false}
            />
          </sprite>
        </group>
      ))}
    </group>
  )
}

// ── vending machines ────────────────────────────────────────────────────────

const VENDING_SPOTS = [
  { side: -1 as const, z: 74.2, variant: 0 },
  { side: 1 as const, z: 49.0, variant: 1 },
  { side: -1 as const, z: -32.6, variant: 2 },
  { side: 1 as const, z: -48.2, variant: 0 },
]

function VendingMachine({
  side,
  z,
  variant,
}: {
  side: -1 | 1
  z: number
  variant: number
}) {
  const textures: VendingTextures = useMemo(() => makeVendingTextures(variant, 8), [variant])
  useEffect(
    () => () => {
      textures.body.dispose()
      textures.glow.dispose()
    },
    [textures],
  )
  const yaw = side === -1 ? Math.PI / 2 : -Math.PI / 2
  // Backed against the hero facades, clear of the 21 m carriageway.
  const x = side * (FRONT_X - 0.85)

  return (
    <group position={[x, SIDEWALK_Y, z]} rotation={[0, yaw, 0]}>
      <RoundedBox args={[1.28, 2.2, 0.78]} radius={0.05} smoothness={3} position={[0, 1.1, 0]}>
        <meshStandardMaterial color="#0b0f1d" roughness={0.4} metalness={0.62} />
      </RoundedBox>
      {/* front graphic */}
      <mesh position={[0, 1.1, 0.397]}>
        <planeGeometry args={[1.12, 2.06]} />
        <meshBasicMaterial map={textures.body} toneMapped={false} />
      </mesh>
      {/* top cap + side neon accents */}
      <mesh position={[0, 2.24, 0]}>
        <boxGeometry args={[1.32, 0.08, 0.82]} />
        <meshStandardMaterial color="#1d2740" roughness={0.38} metalness={0.7} />
      </mesh>
      {[-1, 1].map((dir) => (
        <mesh key={dir} position={[dir * 0.655, 1.15, 0.05]}>
          <boxGeometry args={[0.03, 1.7, 0.06]} />
          <meshBasicMaterial color="#2ee6ff" toneMapped={false} />
        </mesh>
      ))}
      {/* glowing spill on the sidewalk */}
      <mesh position={[0, 0.012, 1.35]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
        <planeGeometry args={[4.6, 4.2]} />
        <meshBasicMaterial
          map={textures.glow}
          transparent
          opacity={0.38}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    </group>
  )
}

function VendingMachines() {
  return (
    <group>
      {VENDING_SPOTS.map((spot) => (
        <VendingMachine key={`${spot.side}-${spot.z}`} {...spot} />
      ))}
    </group>
  )
}

// ── parked cars (static neon street dressing, no moving traffic) ────────────
// Layout + collision footprints live in src/data/parking.ts so the renderer,
// walk collision and QA all share the exact same deterministic car list.

function ParkedCars() {
  const cars: readonly ParkedCar[] = PARKED_CARS
  const count = cars.length
  const bodyRef = useRef<THREE.InstancedMesh>(null)
  const cabinRef = useRef<THREE.InstancedMesh>(null)
  const roofRef = useRef<THREE.InstancedMesh>(null)
  const wheelsRef = useRef<THREE.InstancedMesh>(null)
  const glowRef = useRef<THREE.InstancedMesh>(null)
  const headRef = useRef<THREE.InstancedMesh>(null)
  const tailRef = useRef<THREE.InstancedMesh>(null)

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D()
    const paint = new THREE.Color()
    const glow = new THREE.Color()
    const place = (
      mesh: THREE.InstancedMesh | null,
      idx: number,
      car: ParkedCar,
      ox: number,
      oy: number,
      oz: number,
    ) => {
      if (!mesh) return
      const c = Math.cos(car.yaw)
      const s = Math.sin(car.yaw)
      dummy.position.set(car.x + c * ox + s * oz, oy, car.z - s * ox + c * oz)
      dummy.rotation.set(0, car.yaw, 0)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      mesh.setMatrixAt(idx, dummy.matrix)
    }

    cars.forEach((car, i) => {
      paint.set(car.paint)
      glow.set(car.glow)
      place(bodyRef.current, i, car, 0, 0.63, 0)
      place(cabinRef.current, i, car, 0, 1.12, 0.26)
      place(roofRef.current, i, car, 0, 1.4, 0.3)
      place(glowRef.current, i, car, 0, 0.365, 0)
      ;[-1, 1].forEach((wx, wi) => {
        ;[-1, 1].forEach((wz, wj) => {
          place(wheelsRef.current, i * 4 + wi * 2 + wj, car, wx * 0.9, 0.3, wz * 1.34)
        })
      })
      place(headRef.current, i * 2, car, -0.58, 0.73, -2.115)
      place(headRef.current, i * 2 + 1, car, 0.58, 0.73, -2.115)
      place(tailRef.current, i * 2, car, -0.6, 0.75, 2.115)
      place(tailRef.current, i * 2 + 1, car, 0.6, 0.75, 2.115)
      bodyRef.current?.setColorAt(i, paint)
      roofRef.current?.setColorAt(i, paint)
      glowRef.current?.setColorAt(i, glow)
    })

    for (const mesh of [bodyRef.current, cabinRef.current, roofRef.current, wheelsRef.current, glowRef.current, headRef.current, tailRef.current]) {
      if (!mesh) continue
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
  }, [cars])

  return (
    <group>
      <instancedMesh ref={bodyRef} args={[undefined, undefined, count]} frustumCulled={false}>
        <boxGeometry args={[1.82, 0.62, 4.2]} />
        <meshStandardMaterial color="#ffffff" roughness={0.26} metalness={0.76} />
      </instancedMesh>
      <instancedMesh ref={cabinRef} args={[undefined, undefined, count]} frustumCulled={false}>
        <boxGeometry args={[1.54, 0.5, 2.05]} />
        <meshStandardMaterial color="#0b1a33" roughness={0.14} metalness={0.86} emissive="#081a34" emissiveIntensity={0.55} />
      </instancedMesh>
      <instancedMesh ref={roofRef} args={[undefined, undefined, count]} frustumCulled={false}>
        <boxGeometry args={[1.34, 0.09, 1.55]} />
        <meshStandardMaterial color="#ffffff" roughness={0.26} metalness={0.76} />
      </instancedMesh>
      <instancedMesh ref={wheelsRef} args={[undefined, undefined, count * 4]} frustumCulled={false}>
        <boxGeometry args={[0.28, 0.6, 0.68]} />
        <meshStandardMaterial color="#06070d" roughness={0.72} metalness={0.3} />
      </instancedMesh>
      <instancedMesh ref={glowRef} args={[undefined, undefined, count]} frustumCulled={false}>
        <boxGeometry args={[1.86, 0.055, 3.45]} />
        <meshBasicMaterial color="#ffffff" toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={headRef} args={[undefined, undefined, count * 2]} frustumCulled={false}>
        <boxGeometry args={[0.42, 0.1, 0.05]} />
        <meshBasicMaterial color="#e6f6ff" toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={tailRef} args={[undefined, undefined, count * 2]} frustumCulled={false}>
        <boxGeometry args={[0.4, 0.09, 0.05]} />
        <meshBasicMaterial color="#ff2d55" toneMapped={false} />
      </instancedMesh>
    </group>
  )
}

// ── bollards & plaza dressing at the landmark end ───────────────────────────

function PlazaDressing() {
  const rng = useMemo(() => mulberry32(hashString('git-street-plaza')), [])
  const bollards = useMemo(
    () =>
      [-9.8, -3.75, -1.65, 1.65, 3.75, 9.8].map((x) => ({
        x,
        color: rng() < 0.5 ? '#c8ff3d' : '#ff2e88',
      })),
    [rng],
  )
  // 3.6 m in front of the landmark's south face (LANDMARK_FRONT_Z = -116).
  return (
    <group position={[0, SIDEWALK_Y, -112.4]}>
      {bollards.map((b) => (
        <group key={b.x} position={[b.x, 0, 0]}>
          <mesh position={[0, 0.42, 0]}>
            <cylinderGeometry args={[0.11, 0.13, 0.84, 10]} />
            <meshStandardMaterial color="#141a2e" roughness={0.4} metalness={0.7} />
          </mesh>
          <mesh position={[0, 0.72, 0]}>
            <cylinderGeometry args={[0.118, 0.118, 0.1, 10]} />
            <meshBasicMaterial color={b.color} toneMapped={false} />
          </mesh>
          <sprite position={[0, 0.74, 0]} scale={[1.1, 1.1, 1]}>
            <spriteMaterial
              map={getGlowTexture(b.color)}
              blending={THREE.AdditiveBlending}
              transparent
              opacity={0.6}
              depthWrite={false}
              toneMapped={false}
            />
          </sprite>
        </group>
      ))}
    </group>
  )
}

export function Props({ devs }: { devs: Developer[] }) {
  // devs is accepted so props can be data-driven later; currently the street furniture is fixed.
  void devs
  return (
    <group>
      <PassageLamps />
      <Cables />
      <Banners />
      {BRIDGES.map((b) => (
        <SkyBridge key={b.z} {...b} />
      ))}
      <VendingMachines />
      <ParkedCars />
      <PlazaDressing />
    </group>
  )
}
