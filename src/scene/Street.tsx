import { useEffect, useMemo } from 'react'
import { Instance, Instances } from '@react-three/drei'
import * as THREE from 'three'
import {
  ARCH_Z,
  LANDMARK_FRONT_Z,
  PASSAGE_SCALE,
  ROAD_HALF,
  SIDEWALK_WIDTH,
  STREET_HALF_LENGTH,
} from '../data/snapshot'
import {
  GRID_ROAD_HALF,
  MAIN_ROAD_NORTH_END,
  MAIN_ZEBRA_OFFSET,
  ZEBRA_BAND_OUTER,
  ZEBRA_BAR_LENGTH,
  ZEBRA_BAR_STEP,
  ZEBRA_BAR_WIDTH,
  streetCenter,
} from '../data/roads'
import type { Developer } from '../types'
import { getGlowTexture, getSidewalkTexture, makeArchTexture } from './textures'
import { PuddleMirror } from './PuddleMirror'

/** All main-street markings are scaled with the 1.5× boulevard (see snapshot.ts). */
const SIDEWALK_CENTER_X = ROAD_HALF + SIDEWALK_WIDTH / 2

/** E-W cross streets that cut through the curated boulevard between -128 and 128. */
const CROSS_STREETS_Z: number[] = []
for (let r = -4; r <= 3; r += 1) CROSS_STREETS_Z.push(streetCenter(r))

/** Split [min, max] into pieces that skip every cross-street roadway. */
function segmentsOutsideStreets(min: number, max: number, pad: number): Array<[number, number]> {
  const cuts = CROSS_STREETS_Z.map((z) => [z - GRID_ROAD_HALF - pad, z + GRID_ROAD_HALF + pad] as [number, number])
    .filter(([a, b]) => b > min && a < max)
    .sort((a, b) => a[0] - b[0])
  const out: Array<[number, number]> = []
  let cursor = min
  for (const [a, b] of cuts) {
    if (a > cursor) out.push([cursor, Math.min(a, max)])
    cursor = Math.max(cursor, b)
  }
  if (cursor < max) out.push([cursor, max])
  return out.filter(([a, b]) => b - a > 0.05)
}

/** Zebra crossings: 11 bars, each 0.84 × 3.75 m repeating every 1.65 m across the road. */
const ZEBRA_COUNT = 11
const CROSSWALK_X = Array.from({ length: ZEBRA_COUNT }, (_, i) => (i - (ZEBRA_COUNT - 1) / 2) * ZEBRA_BAR_STEP)
/** Where the centre / edge lines pause: from the cross-street edge to past the zebra. */
const MARKING_PAD = ZEBRA_BAND_OUTER + 0.35

const SIDEWALK_SEGMENTS = segmentsOutsideStreets(-STREET_HALF_LENGTH, STREET_HALF_LENGTH, 0.02)
const MARKING_SEGMENTS = segmentsOutsideStreets(MAIN_ROAD_NORTH_END + 0.4, STREET_HALF_LENGTH - 0.4, MARKING_PAD)

/** Dashed lane dividers along the main boulevard, kept clear of every junction and zebra. */
const DASH_Z: number[] = []
for (let z = MAIN_ROAD_NORTH_END + 8; z <= STREET_HALF_LENGTH - 6; z += 9.6) {
  if (CROSS_STREETS_Z.some((sz) => Math.abs(z - sz) < ZEBRA_BAND_OUTER + 0.4)) continue
  DASH_Z.push(z)
}

/** Zebra crossings on the main boulevard just before / after each E-W street. */
const ZEBRA_Z: number[] = []
for (const sz of CROSS_STREETS_Z) {
  for (const dir of [-1, 1]) {
    const z = sz + dir * MAIN_ZEBRA_OFFSET
    if (z > MAIN_ROAD_NORTH_END + ZEBRA_BAR_LENGTH / 2 + 0.5 && z < STREET_HALF_LENGTH - ZEBRA_BAR_LENGTH / 2 - 0.5) ZEBRA_Z.push(z)
  }
}

function RoadMarkings() {
  return (
    <group>
      {/* double amber centre line, broken at every junction and crossing */}
      {MARKING_SEGMENTS.flatMap(([z0, z1], i) =>
        [-0.33, 0.33].map((x) => (
          <mesh key={`c-${i}-${x}`} position={[x, 0.016, (z0 + z1) / 2]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.15, z1 - z0]} />
            <meshBasicMaterial color="#b8882f" transparent opacity={0.68} />
          </mesh>
        )),
      )}
      {/* edge lines */}
      {MARKING_SEGMENTS.flatMap(([z0, z1], i) =>
        [-1, 1].map((s) => (
          <mesh key={`e-${i}-${s}`} position={[s * (ROAD_HALF - 0.45), 0.016, (z0 + z1) / 2]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.135, z1 - z0]} />
            <meshBasicMaterial color="#7f8aa8" transparent opacity={0.5} />
          </mesh>
        )),
      )}

      {/* dashed lane dividers */}
      <Instances limit={DASH_Z.length * 2} frustumCulled={false}>
        <boxGeometry args={[0.12 * PASSAGE_SCALE, 0.012, 2.5 * PASSAGE_SCALE]} />
        <meshBasicMaterial color="#aeb9d4" transparent opacity={0.5} />
        {[-3.55 * PASSAGE_SCALE, 3.55 * PASSAGE_SCALE].flatMap((x) =>
          DASH_Z.map((z, i) => <Instance key={`${x}-${i}`} position={[x, 0.012, z]} />),
        )}
      </Instances>

      {/* zebra crossings at each cross street */}
      <Instances limit={ZEBRA_Z.length * CROSSWALK_X.length} frustumCulled={false}>
        <boxGeometry args={[ZEBRA_BAR_WIDTH, 0.012, ZEBRA_BAR_LENGTH]} />
        <meshBasicMaterial color="#c9d3e6" transparent opacity={0.62} />
        {CROSSWALK_X.flatMap((x) =>
          ZEBRA_Z.map((z) => <Instance key={`${x}-${z}`} position={[x, 0.013, z]} />),
        )}
      </Instances>
    </group>
  )
}

function Sidewalk({ side }: { side: -1 | 1 }) {
  const texture = getSidewalkTexture()
  const x = side * SIDEWALK_CENTER_X
  return (
    <group>
      {SIDEWALK_SEGMENTS.map(([z0, z1]) => {
        const len = z1 - z0
        const cz = (z0 + z1) / 2
        const tactile = tactileStrips(z0, z1)
        return (
          <group key={`${side}-${z0.toFixed(1)}`} position={[0, 0, cz]}>
            {/* body + slab top with tiled wet-concrete texture */}
            <mesh position={[x, 0.11, 0]}>
              <boxGeometry args={[SIDEWALK_WIDTH, 0.22, len]} />
              <meshStandardMaterial color="#0b0d19" roughness={0.65} metalness={0.35} />
            </mesh>
            <mesh position={[x, 0.228, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[SIDEWALK_WIDTH, len]} />
              <meshStandardMaterial map={texture} roughness={0.42} metalness={0.45} color="#dfe4f5" />
            </mesh>
            {/* raised curb */}
            <mesh position={[side * (ROAD_HALF + 0.21), 0.16, 0]}>
              <boxGeometry args={[0.45, 0.32, len]} />
              <meshStandardMaterial color="#1b2035" roughness={0.5} metalness={0.5} />
            </mesh>
            {/* thin cyan under-curb glow */}
            <mesh position={[side * (ROAD_HALF + 0.02), 0.036, 0]}>
              <boxGeometry args={[0.05, 0.05, len]} />
              <meshBasicMaterial color="#1aa9cf" toneMapped={false} />
            </mesh>
            {/* yellow tactile strip near the curb, in segments */}
            {tactile.map(([t0, t1]) => (
              <mesh
                key={t0}
                position={[side * (ROAD_HALF + 1.45 * PASSAGE_SCALE), 0.234, (t0 + t1) / 2 - cz]}
                rotation={[-Math.PI / 2, 0, 0]}
              >
                <planeGeometry args={[0.4 * PASSAGE_SCALE, t1 - t0]} />
                <meshStandardMaterial color="#8f7426" roughness={0.6} metalness={0.25} transparent opacity={0.55} />
              </mesh>
            ))}
          </group>
        )
      })}
    </group>
  )
}

function tactileStrips(z0: number, z1: number): Array<[number, number]> {
  const out: Array<[number, number]> = []
  for (let z = z0 + 4.5; z + 13.5 <= z1 - 2; z += 29.25) out.push([z, z + 13.5])
  return out
}

/** The entrance gantry scales with the 1.5× boulevard so the gate still frames the street. */
function EntranceArch() {
  const texture = useMemo(() => makeArchTexture(12), [])
  useEffect(() => () => texture.dispose(), [texture])

  const K = PASSAGE_SCALE
  const pillarX = 9.1 * K
  const pillarH = 9.2 * K
  const pillarBase = 0.24
  const beamY = 9.0 * K
  const beamH = 2.15 * K
  const signW = 16.4 * K
  const signH = signW / 8

  return (
    <group position={[0, 0, ARCH_Z]}>
      {[-1, 1].map((side) => (
        <group key={side}>
          {/* pillar */}
          <mesh position={[side * pillarX, pillarBase + pillarH / 2, 0]}>
            <boxGeometry args={[0.85 * K, pillarH, 0.85 * K]} />
            <meshStandardMaterial color="#0b0f1f" roughness={0.45} metalness={0.62} />
          </mesh>
          {/* pillar foot + capital accent bands */}
          {[1.05 * K, 8.1 * K].map((y) => (
            <mesh key={y} position={[side * pillarX, y, 0]}>
              <boxGeometry args={[0.97 * K, 0.11 * K, 0.97 * K]} />
              <meshBasicMaterial color="#c8ff3d" toneMapped={false} />
            </mesh>
          ))}
          {/* vertical neon tubes on front + back faces */}
          {[-1, 1].map((face) => (
            <mesh key={face} position={[side * (pillarX - 0.2 * K), 4.7 * K + 0.1, face * 0.44 * K]}>
              <boxGeometry args={[0.06 * K, 5.6 * K, 0.04 * K]} />
              <meshBasicMaterial color={side === -1 ? '#2ee6ff' : '#ff2e88'} toneMapped={false} />
            </mesh>
          ))}
          {/* diagonal strut */}
          <mesh position={[side * (pillarX - 0.75 * K), 8.3 * K + 0.3, 0]} rotation={[0, 0, side * 0.72]}>
            <boxGeometry args={[0.11 * K, 2.0 * K, 0.11 * K]} />
            <meshStandardMaterial color="#1a2038" roughness={0.45} metalness={0.65} />
          </mesh>
        </group>
      ))}

      {/* main beam */}
      <mesh position={[0, beamY, 0]}>
        <boxGeometry args={[pillarX * 2 + 1.9 * K, beamH, 0.6 * K]} />
        <meshStandardMaterial color="#0a0d1c" roughness={0.42} metalness={0.62} />
      </mesh>
      {/* top truss rail + crown spires */}
      <mesh position={[0, beamY + beamH / 2 + 0.16 * K, 0]}>
        <boxGeometry args={[pillarX * 2 + 2.3 * K, 0.1 * K, 0.5 * K]} />
        <meshStandardMaterial color="#1a2038" roughness={0.4} metalness={0.7} />
      </mesh>
      {[-7.6 * K, 0, 7.6 * K].map((x) => (
        <mesh key={x} position={[x, beamY + beamH / 2 + 0.42 * K, 0]}>
          <cylinderGeometry args={[0.07 * K, 0.1 * K, 0.55 * K, 6]} />
          <meshStandardMaterial color="#2a3350" roughness={0.4} metalness={0.7} />
        </mesh>
      ))}
      {[-7.6 * K, 7.6 * K].map((x) => (
        <mesh key={x} position={[x, beamY + beamH / 2 + 0.74 * K, 0]}>
          <sphereGeometry args={[0.12 * K, 10, 8]} />
          <meshBasicMaterial color="#c8ff3d" toneMapped={false} />
        </mesh>
      ))}

      {/* wordmark on both faces, readable from inside and outside the street */}
      <mesh position={[0, beamY, 0.315 * K]}>
        <planeGeometry args={[signW, signH]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
      <mesh position={[0, beamY, -0.315 * K]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[signW, signH]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
    </group>
  )
}

function NeonSpills({ devs }: { devs: Developer[] }) {
  const spills = useMemo(() => {
    const picks = devs.filter((d) => !d.landmark && d.slot % 2 === 1)
    return picks.map((d, i) => {
      const z = d.z + (i % 2 === 0 ? 5.2 : -4.6) * PASSAGE_SCALE
      const x = d.side * 3.6 * PASSAGE_SCALE
      return {
        key: d.id,
        x,
        z,
        color: d.accent,
        scale: [(11.2 + (i % 3) * 1.5) * PASSAGE_SCALE, (22 + (i % 2) * 6) * PASSAGE_SCALE] as [number, number],
        opacity: 0.2 + (i % 3) * 0.05,
      }
    })
  }, [devs])

  return (
    <group>
      {spills.map((s) => (
        <mesh key={s.key} position={[s.x, 0.02, s.z]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
          <planeGeometry args={[s.scale[0], s.scale[1]]} />
          <meshBasicMaterial
            map={getGlowTexture(s.color)}
            transparent
            opacity={s.opacity}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      ))}
      {/* landmark lime reflection pool on the forecourt (kept subtle and steady) */}
      <mesh position={[0, 0.024, LANDMARK_FRONT_Z + 4.3]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
        <planeGeometry args={[24, 14]} />
        <meshBasicMaterial
          map={getGlowTexture('#c8ff3d')}
          transparent
          opacity={0.16}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh position={[0, 0.024, LANDMARK_FRONT_Z + 6.3]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
        <planeGeometry args={[18, 10.5]} />
        <meshBasicMaterial
          map={getGlowTexture('#ff2e88')}
          transparent
          opacity={0.13}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    </group>
  )
}

export function Street({ devs }: { devs: Developer[] }) {
  return (
    <group>
      {/* Main-street asphalt is painted by CityGround; puddles live in PuddleMirror above it. */}
      <RoadMarkings />
      <Sidewalk side={-1} />
      <Sidewalk side={1} />
      <EntranceArch />
      <NeonSpills devs={devs} />
      <PuddleMirror />

      {/* manhole covers */}
      {[
        [-4.2, 36],
        [4.6, 5],
        [-4.0, -4],
        [3.0, -46],
        [-4.4, -82],
        [2.6, -114],
      ].map(([x, z]) => (
        <group key={`${x}-${z}`} position={[x, 0.019, z]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.8, 24]} />
            <meshStandardMaterial color="#1a1e2f" roughness={0.35} metalness={0.75} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]}>
            <ringGeometry args={[0.58, 0.67, 24]} />
            <meshBasicMaterial color="#2b3a63" transparent opacity={0.8} />
          </mesh>
        </group>
      ))}
    </group>
  )
}
