import { useEffect, useMemo, useRef } from 'react'
import { Line, RoundedBox } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { Developer } from '../types'
import { clamp, hashString, lerp, mulberry32 } from '../lib/random'
import { formatInt } from '../lib/format'
import { useStreet } from '../lib/store'
import {
  getGlowTexture,
  makeBannerTexture,
  makeVendingTextures,
  type VendingTextures,
} from './textures'

const SIDEWALK_Y = 0.23
const LAMP_Z = [80, 52, 24, -4, -32, -60, -80]
const LAMP_COLOR = '#ffbf6e'
const POLE_X = 7.75
const LAMP_HEAD_X = 5.9
const LAMP_HEIGHT = 6.3

// ── street lamps ────────────────────────────────────────────────────────────

function StreetLamp({ side, z }: { side: -1 | 1; z: number }) {
  const cx = side * LAMP_HEAD_X
  return (
    <group>
      {/* pole */}
      <mesh position={[side * POLE_X, SIDEWALK_Y + 3.05, z]}>
        <cylinderGeometry args={[0.07, 0.115, 6.1, 8]} />
        <meshStandardMaterial color="#161c30" roughness={0.38} metalness={0.75} />
      </mesh>
      {/* base collar */}
      <mesh position={[side * POLE_X, SIDEWALK_Y + 0.16, z]}>
        <cylinderGeometry args={[0.18, 0.22, 0.32, 10]} />
        <meshStandardMaterial color="#222b45" roughness={0.4} metalness={0.7} />
      </mesh>
      {/* small neon band on the pole */}
      <mesh position={[side * POLE_X, 3.1, z]}>
        <cylinderGeometry args={[0.088, 0.088, 0.09, 8]} />
        <meshBasicMaterial color="#2ee6ff" toneMapped={false} />
      </mesh>
      {/* straight arm reaching over the road */}
      <mesh position={[side * 6.82, LAMP_HEIGHT + 0.08, z]}>
        <boxGeometry args={[1.86, 0.085, 0.09]} />
        <meshStandardMaterial color="#1b2238" roughness={0.4} metalness={0.72} />
      </mesh>
      {/* diagonal brace */}
      <mesh position={[side * 7.18, LAMP_HEIGHT - 0.36, z]} rotation={[0, 0, side * -0.78]}>
        <boxGeometry args={[1.15, 0.055, 0.055]} />
        <meshStandardMaterial color="#1b2238" roughness={0.4} metalness={0.72} />
      </mesh>
      {/* lamp housing */}
      <mesh position={[cx, LAMP_HEIGHT + 0.02, z]}>
        <boxGeometry args={[1.0, 0.15, 0.36]} />
        <meshStandardMaterial color="#141a2c" roughness={0.38} metalness={0.72} />
      </mesh>
      {/* glowing underside */}
      <mesh position={[cx, LAMP_HEIGHT - 0.065, z]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.84, 0.24]} />
        <meshBasicMaterial color="#ffe3b2" toneMapped={false} side={THREE.DoubleSide} />
      </mesh>
      {/* halo */}
      <sprite position={[cx, LAMP_HEIGHT - 0.1, z]} scale={[4.4, 3.3, 1]}>
        <spriteMaterial
          map={getGlowTexture(LAMP_COLOR)}
          blending={THREE.AdditiveBlending}
          transparent
          opacity={0.58}
          depthWrite={false}
          toneMapped={false}
        />
      </sprite>
      {/* light pool on the wet asphalt */}
      <mesh position={[side * 4.9, 0.026, z]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
        <planeGeometry args={[6.4, 10.5]} />
        <meshBasicMaterial
          map={getGlowTexture(LAMP_COLOR)}
          transparent
          opacity={0.16}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    </group>
  )
}

function StreetLamps() {
  return (
    <group>
      {LAMP_Z.flatMap((z) =>
        ([-1, 1] as const).map((side) => <StreetLamp key={`${side}-${z}`} side={side} z={z} />),
      )}
    </group>
  )
}

// ── catenary cables + festoon bulbs ─────────────────────────────────────────

interface CableSpec {
  z: number
  yLeft: number
  yRight: number
  sag: number
  bulbs: number[]
  colors: string[]
}

const CABLES: CableSpec[] = [
  { z: 58.7, yLeft: 15.2, yRight: 17.6, sag: 1.7, bulbs: [0.28, 0.5, 0.72], colors: ['#ff5fae', '#5fe6ff', '#ffd86b'] },
  { z: 39.6, yLeft: 19.0, yRight: 16.4, sag: 2.1, bulbs: [0.35, 0.62], colors: ['#c8ff3d', '#ff8b3d'] },
  { z: -17.2, yLeft: 17.2, yRight: 19.4, sag: 1.6, bulbs: [0.25, 0.5, 0.75], colors: ['#5fe6ff', '#ffd86b', '#ff5fae'] },
  { z: -26.4, yLeft: 21.0, yRight: 18.2, sag: 2.2, bulbs: [0.3, 0.55, 0.7], colors: ['#ffd86b', '#ff5fae', '#5fe6ff'] },
  { z: -48.0, yLeft: 16.8, yRight: 19.2, sag: 1.5, bulbs: [0.4, 0.6], colors: ['#8dffb5', '#b388ff'] },
  { z: -73.5, yLeft: 17.8, yRight: 17.8, sag: 1.8, bulbs: [0.26, 0.5, 0.74], colors: ['#ff5fae', '#c8ff3d', '#5fe6ff'] },
]

function cablePoint(spec: CableSpec, t: number): [number, number, number] {
  const x = lerp(-13.05, 13.05, t)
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
}: {
  z: number
  y: number
  title: string
  subtitle: string
  accent: string
}) {
  const texture = useMemo(() => makeBannerTexture(title, subtitle, accent, 12), [title, subtitle, accent])
  useEffect(() => () => texture.dispose(), [texture])

  const W = 9.4
  const H = 2.35
  const wireY = y + H / 2 + 0.55
  const wire = useMemo(() => {
    const pts: Array<[number, number, number]> = []
    for (let i = 0; i <= 12; i += 1) {
      const t = i / 12
      pts.push([lerp(-13, 13, t), wireY - 0.5 * 4 * t * (1 - t), z])
    }
    return pts
  }, [wireY, z])

  return (
    <group>
      <Line points={wire} color="#060812" lineWidth={1.4} transparent opacity={0.9} />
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
      <Banner z={45.2} y={14.2} title="OPEN SOURCE" subtitle="BUILD IN PUBLIC // SHIP AFTER DARK" accent="#c8ff3d" />
      <Banner
        z={-12.8}
        y={15.0}
        title="COMMIT · PUSH · REPEAT"
        subtitle={`${formatInt(total)} DEVELOPERS // ONE STREET`}
        accent="#2ee6ff"
      />
      <Banner z={-68.5} y={15.4} title="WELCOME TO GIT CITY" subtitle="END OF THE STREET // 总店" accent="#ff2e88" />
    </group>
  )
}

// ── sky bridges ─────────────────────────────────────────────────────────────

const BRIDGES = [
  { z: 30.8, y: 24.4, accent: '#2ee6ff', secondary: '#ffd27a' },
  { z: -6.4, y: 26.8, accent: '#ff2e88', secondary: '#8fd9ff' },
]

function SkyBridge({ z, y, accent, secondary }: (typeof BRIDGES)[number]) {
  const W = 26.3
  const H = 2.25
  const D = 2.5
  const segments = 12
  const windows = Array.from({ length: segments }, (_, i) => ({
    x: -W / 2 + 1.35 + i * ((W - 2.7) / (segments - 1)),
    lit: i % 3 !== 1,
    color: i % 3 === 0 ? accent : i % 3 === 2 ? secondary : '#dfeaff',
    w: 1.35,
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
  { side: -1 as const, z: 58.7, variant: 0 },
  { side: 1 as const, z: 39.6, variant: 1 },
  { side: -1 as const, z: -17.2, variant: 2 },
  { side: 1 as const, z: -44.6, variant: 0 },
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
  const x = side * 12.15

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

// ── traffic ─────────────────────────────────────────────────────────────────

const TRAFFIC_MIN_Z = -82
const TRAFFIC_MAX_Z = 142
const TRAFFIC_SPAN = TRAFFIC_MAX_Z - TRAFFIC_MIN_Z
const LANE_X = 4.95

interface CarDef {
  dir: 1 | -1
  z0: number
  speed: number
  paint: string
  underglow: string
}

const CARS: CarDef[] = [
  { dir: -1, z0: 112, speed: 13.2, paint: '#2ee6ff', underglow: '#2ee6ff' },
  { dir: -1, z0: 56, speed: 11.4, paint: '#ff3d8f', underglow: '#ff2e88' },
  { dir: -1, z0: -6, speed: 14.2, paint: '#dfe8ff', underglow: '#7fd4ff' },
  { dir: -1, z0: -58, speed: 12.1, paint: '#ffb347', underglow: '#ff9b3d' },
  { dir: 1, z0: 84, speed: 12.6, paint: '#c8ff3d', underglow: '#c8ff3d' },
  { dir: 1, z0: 26, speed: 10.8, paint: '#39a7ff', underglow: '#3f9dff' },
  { dir: 1, z0: -30, speed: 13.8, paint: '#b388ff', underglow: '#b388ff' },
  { dir: 1, z0: -66, speed: 11.9, paint: '#ff5d5d', underglow: '#ff4f6d' },
]

function wrap(value: number, min: number, span: number): number {
  return ((((value - min) % span) + span) % span) + min
}

function Vehicle({ def, index }: { def: CarDef; index: number }) {
  const ref = useRef<THREE.Group>(null)
  const phase = useMemo(() => (hashString(`car-${index}`) % 628) / 100, [])

  useFrame(({ clock }) => {
    const group = ref.current
    if (!group) return
    const t = clock.elapsedTime
    const z = wrap(def.z0 + def.dir * def.speed * t, TRAFFIC_MIN_Z, TRAFFIC_SPAN)
    group.position.z = z
    group.position.y = 0.015 + Math.sin(t * 8.5 + phase) * 0.015
    // softly materialise near the ends of the drivable stretch so the loop is less obvious
    const edge = clamp(Math.min(z - TRAFFIC_MIN_Z, TRAFFIC_MAX_Z - z) / 5, 0, 1)
    const s = edge * edge * (3 - 2 * edge)
    group.scale.setScalar(0.0001 + s)
  })

  return (
    <group ref={ref} position={[def.dir === -1 ? LANE_X : -LANE_X, 0, def.z0]} rotation={[0, def.dir === -1 ? 0 : Math.PI, 0]}>
      {/* underglow pool */}
      <mesh position={[0, 0.028, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
        <planeGeometry args={[4.2, 7.4]} />
        <meshBasicMaterial
          map={getGlowTexture(def.underglow)}
          transparent
          opacity={0.46}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      {/* wheels */}
      {[
        [-0.92, -1.38],
        [0.92, -1.38],
        [-0.92, 1.38],
        [0.92, 1.38],
      ].map(([wx, wz]) => (
        <group key={`${wx}-${wz}`} position={[wx, 0.36, wz]} rotation={[0, 0, Math.PI / 2]}>
          <mesh>
            <cylinderGeometry args={[0.35, 0.35, 0.27, 16]} />
            <meshStandardMaterial color="#07080f" roughness={0.7} metalness={0.3} />
          </mesh>
          <mesh position={[0, 0.14, 0]}>
            <cylinderGeometry args={[0.19, 0.19, 0.03, 12]} />
            <meshStandardMaterial color="#8e9bc2" roughness={0.3} metalness={0.85} />
          </mesh>
          <mesh position={[0, -0.14, 0]}>
            <cylinderGeometry args={[0.19, 0.19, 0.03, 12]} />
            <meshStandardMaterial color="#8e9bc2" roughness={0.3} metalness={0.85} />
          </mesh>
        </group>
      ))}
      {/* lower body */}
      <RoundedBox args={[1.92, 0.56, 4.45]} radius={0.2} smoothness={4} position={[0, 0.64, 0]}>
        <meshStandardMaterial color={def.paint} roughness={0.24} metalness={0.78} />
      </RoundedBox>
      {/* dark sill */}
      <mesh position={[0, 0.38, 0]}>
        <boxGeometry args={[1.94, 0.16, 4.0]} />
        <meshStandardMaterial color="#070a13" roughness={0.5} metalness={0.6} />
      </mesh>
      {/* cabin */}
      <RoundedBox args={[1.66, 0.54, 2.25]} radius={0.22} smoothness={4} position={[0, 1.1, 0.12]}>
        <meshStandardMaterial color="#0b1a33" roughness={0.12} metalness={0.88} emissive="#0a1c36" emissiveIntensity={0.5} />
      </RoundedBox>
      {/* roof cap */}
      <RoundedBox args={[1.42, 0.09, 1.72]} radius={0.04} smoothness={3} position={[0, 1.385, 0.16]}>
        <meshStandardMaterial color={def.paint} roughness={0.25} metalness={0.8} />
      </RoundedBox>
      {/* side neon strips */}
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * 0.968, 0.64, 0]}>
          <boxGeometry args={[0.025, 0.055, 3.2]} />
          <meshBasicMaterial color={def.underglow} toneMapped={false} />
        </mesh>
      ))}
      {/* headlights (front is -Z in local space) */}
      {[-0.6, 0.6].map((x) => (
        <mesh key={`h-${x}`} position={[x, 0.72, -2.23]}>
          <boxGeometry args={[0.44, 0.11, 0.05]} />
          <meshBasicMaterial color="#eefaff" toneMapped={false} />
        </mesh>
      ))}
      <sprite position={[0, 0.7, -2.45]} scale={[3.0, 2.1, 1]}>
        <spriteMaterial
          map={getGlowTexture('#c9efff')}
          blending={THREE.AdditiveBlending}
          transparent
          opacity={0.85}
          depthWrite={false}
          toneMapped={false}
        />
      </sprite>
      <mesh position={[0, 0.02, -3.9]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
        <planeGeometry args={[5.2, 9.5]} />
        <meshBasicMaterial
          map={getGlowTexture('#bfe8ff')}
          transparent
          opacity={0.28}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      {/* tail lights */}
      {[-0.62, 0.62].map((x) => (
        <mesh key={`t-${x}`} position={[x, 0.76, 2.23]}>
          <boxGeometry args={[0.42, 0.1, 0.05]} />
          <meshBasicMaterial color="#ff2d55" toneMapped={false} />
        </mesh>
      ))}
      <sprite position={[0, 0.75, 2.4]} scale={[2.3, 1.5, 1]}>
        <spriteMaterial
          map={getGlowTexture('#ff2d55')}
          blending={THREE.AdditiveBlending}
          transparent
          opacity={0.7}
          depthWrite={false}
          toneMapped={false}
        />
      </sprite>
      <mesh position={[0, 0.54, 2.235]}>
        <boxGeometry args={[1.1, 0.045, 0.04]} />
        <meshBasicMaterial color={def.underglow} toneMapped={false} />
      </mesh>
    </group>
  )
}

function Traffic() {
  return (
    <group>
      {CARS.map((def, i) => (
        <Vehicle key={i} def={def} index={i} />
      ))}
    </group>
  )
}

// ── bollards & plaza dressing at the landmark end ───────────────────────────

function PlazaDressing() {
  const rng = useMemo(() => mulberry32(hashString('git-street-plaza')), [])
  const bollards = useMemo(
    () =>
      [-6.55, -2.5, -1.1, 1.1, 2.5, 6.55].map((x) => ({
        x,
        color: rng() < 0.5 ? '#c8ff3d' : '#ff2e88',
      })),
    [rng],
  )
  return (
    <group position={[0, SIDEWALK_Y, -82.2]}>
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
      <StreetLamps />
      <Cables />
      <Banners />
      {BRIDGES.map((b) => (
        <SkyBridge key={b.z} {...b} />
      ))}
      <VendingMachines />
      <Traffic />
      <PlazaDressing />
    </group>
  )
}
