import { useEffect, useMemo } from 'react'
import { Instance, Instances } from '@react-three/drei'
import * as THREE from 'three'
import {
  ARCH_Z,
  LANDMARK_FRONT_Z,
  ROAD_HALF,
  SIDEWALK_OUTER,
  STREET_HALF_LENGTH,
} from '../data/snapshot'
import type { Developer } from '../types'
import { getGlowTexture, getSidewalkTexture, makeArchTexture } from './textures'
import { PuddleMirror } from './PuddleMirror'

const STREET_LENGTH = STREET_HALF_LENGTH * 2
const SIDEWALK_WIDTH = SIDEWALK_OUTER - ROAD_HALF
const SIDEWALK_CENTER_X = ROAD_HALF + SIDEWALK_WIDTH / 2

const DASH_Z = Array.from({ length: 39 }, (_, i) => -121 + i * 6.4)
const CROSSWALK_Z = [78.4, -71.5]
const CROSSWALK_X = Array.from({ length: 11 }, (_, i) => -5.5 + i * 1.1)
const CROSSWALK_Z_DOUBLE = CROSSWALK_Z.flatMap((z) => CROSSWALK_Z.map(() => z))

function RoadMarkings() {
  return (
    <group>
      {/* double amber centre line */}
      {[-0.22, 0.22].map((x) => (
        <mesh key={x} position={[x, 0.016, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.1, STREET_LENGTH - 8]} />
          <meshBasicMaterial color="#b8882f" transparent opacity={0.68} />
        </mesh>
      ))}
      {/* edge lines */}
      {[-6.55, 6.55].map((x) => (
        <mesh key={x} position={[x, 0.016, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.09, STREET_LENGTH - 8]} />
          <meshBasicMaterial color="#7f8aa8" transparent opacity={0.5} />
        </mesh>
      ))}

      {/* dashed lane dividers */}
      <Instances limit={100} frustumCulled={false}>
        <boxGeometry args={[0.12, 0.012, 2.5]} />
        <meshBasicMaterial color="#aeb9d4" transparent opacity={0.5} />
        {[-3.55, 3.55].flatMap((x) =>
          DASH_Z.map((z, i) => <Instance key={`${x}-${i}`} position={[x, 0.012, z]} />),
        )}
      </Instances>

      {/* zebra crossings */}
      <Instances limit={30} frustumCulled={false}>
        <boxGeometry args={[0.56, 0.012, 2.5]} />
        <meshBasicMaterial color="#c9d3e6" transparent opacity={0.62} />
        {CROSSWALK_X.flatMap((x) =>
          CROSSWALK_Z.map((z) => <Instance key={`${x}-${z}`} position={[x, 0.013, z]} />),
        )}
      </Instances>
      {/* (keeps the layout array referenced for future crosswalk lanes) */}
      <group visible={false} position={[0, 0, CROSSWALK_Z_DOUBLE[0] ?? 0]} />
    </group>
  )
}

function Sidewalk({ side }: { side: -1 | 1 }) {
  const texture = getSidewalkTexture()
  const x = side * SIDEWALK_CENTER_X
  return (
    <group>
      {/* body + slab top with tiled wet-concrete texture */}
      <mesh position={[x, 0.11, 0]}>
        <boxGeometry args={[SIDEWALK_WIDTH, 0.22, STREET_LENGTH]} />
        <meshStandardMaterial color="#0b0d19" roughness={0.65} metalness={0.35} />
      </mesh>
      <mesh position={[x, 0.228, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[SIDEWALK_WIDTH, STREET_LENGTH]} />
        <meshStandardMaterial map={texture} roughness={0.42} metalness={0.45} color="#dfe4f5" />
      </mesh>
      {/* raised curb */}
      <mesh position={[side * (ROAD_HALF + 0.14), 0.16, 0]}>
        <boxGeometry args={[0.3, 0.32, STREET_LENGTH]} />
        <meshStandardMaterial color="#1b2035" roughness={0.5} metalness={0.5} />
      </mesh>
      {/* thin cyan under-curb glow running the length of the street */}
      <mesh position={[side * (ROAD_HALF + 0.015), 0.036, 0]}>
        <boxGeometry args={[0.035, 0.035, STREET_LENGTH]} />
        <meshBasicMaterial color="#1aa9cf" toneMapped={false} />
      </mesh>
      {/* yellow tactile strip near the curb, in segments */}
      {Array.from({ length: 17 }, (_, i) => -120 + i * 15).map((z) => (
        <mesh key={z} position={[side * (ROAD_HALF + 0.95), 0.234, z]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.26, 6]} />
          <meshStandardMaterial color="#8f7426" roughness={0.6} metalness={0.25} transparent opacity={0.55} />
        </mesh>
      ))}
    </group>
  )
}

function EntranceArch() {
  const texture = useMemo(() => makeArchTexture(12), [])
  useEffect(() => () => texture.dispose(), [texture])

  const pillarX = 9.1
  const pillarH = 9.2
  const pillarBase = 0.24
  const beamY = 9.0
  const beamH = 2.15
  const signW = 16.4
  const signH = signW / 8

  return (
    <group position={[0, 0, ARCH_Z]}>
      {[-1, 1].map((side) => (
        <group key={side}>
          {/* pillar */}
          <mesh position={[side * pillarX, pillarBase + pillarH / 2, 0]}>
            <boxGeometry args={[0.85, pillarH, 0.85]} />
            <meshStandardMaterial color="#0b0f1f" roughness={0.45} metalness={0.62} />
          </mesh>
          {/* pillar foot + capital accent bands */}
          {[1.05, 8.1].map((y) => (
            <mesh key={y} position={[side * pillarX, y, 0]}>
              <boxGeometry args={[0.97, 0.11, 0.97]} />
              <meshBasicMaterial color="#c8ff3d" toneMapped={false} />
            </mesh>
          ))}
          {/* vertical neon tubes on front + back faces */}
          {[-1, 1].map((face) => (
            <mesh key={face} position={[side * (pillarX - 0.2), 4.7, face * 0.44]}>
              <boxGeometry args={[0.06, 5.6, 0.04]} />
              <meshBasicMaterial color={side === -1 ? '#2ee6ff' : '#ff2e88'} toneMapped={false} />
            </mesh>
          ))}
          {/* diagonal strut */}
          <mesh position={[side * (pillarX - 0.75), 8.3, 0]} rotation={[0, 0, side * 0.72]}>
            <boxGeometry args={[0.11, 2.0, 0.11]} />
            <meshStandardMaterial color="#1a2038" roughness={0.45} metalness={0.65} />
          </mesh>
        </group>
      ))}

      {/* main beam */}
      <mesh position={[0, beamY, 0]}>
        <boxGeometry args={[pillarX * 2 + 1.9, beamH, 0.6]} />
        <meshStandardMaterial color="#0a0d1c" roughness={0.42} metalness={0.62} />
      </mesh>
      {/* top truss rail + crown spires */}
      <mesh position={[0, beamY + beamH / 2 + 0.16, 0]}>
        <boxGeometry args={[pillarX * 2 + 2.3, 0.1, 0.5]} />
        <meshStandardMaterial color="#1a2038" roughness={0.4} metalness={0.7} />
      </mesh>
      {[-7.6, 0, 7.6].map((x) => (
        <mesh key={x} position={[x, beamY + beamH / 2 + 0.42, 0]}>
          <cylinderGeometry args={[0.07, 0.1, 0.55, 6]} />
          <meshStandardMaterial color="#2a3350" roughness={0.4} metalness={0.7} />
        </mesh>
      ))}
      {[-7.6, 7.6].map((x) => (
        <mesh key={x} position={[x, beamY + beamH / 2 + 0.74, 0]}>
          <sphereGeometry args={[0.12, 10, 8]} />
          <meshBasicMaterial color="#c8ff3d" toneMapped={false} />
        </mesh>
      ))}

      {/* wordmark on both faces, readable from inside and outside the street */}
      <mesh position={[0, beamY, 0.315]}>
        <planeGeometry args={[signW, signH]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
      <mesh position={[0, beamY, -0.315]} rotation={[0, Math.PI, 0]}>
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
      const z = d.landmark ? d.z : d.z + (i % 2 === 0 ? 3.5 : -3)
      const x = d.side * 2.4
      return {
        key: d.id,
        x,
        z,
        color: d.accent,
        scale: [7.5 + (i % 3), 15 + (i % 2) * 4] as [number, number],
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
      {/* landmark lime reflection pool on the end plaza */}
      <mesh position={[0, 0.021, LANDMARK_FRONT_Z + 9]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
        <planeGeometry args={[18, 24]} />
        <meshBasicMaterial
          map={getGlowTexture('#c8ff3d')}
          transparent
          opacity={0.24}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh position={[0, 0.021, LANDMARK_FRONT_Z + 14]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
        <planeGeometry args={[14, 18]} />
        <meshBasicMaterial
          map={getGlowTexture('#ff2e88')}
          transparent
          opacity={0.2}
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
      {/* dark, slightly damp asphalt base; the puddles live in PuddleMirror above it */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
        <planeGeometry args={[ROAD_HALF * 2, STREET_LENGTH]} />
        <meshStandardMaterial color="#0a0d1b" roughness={0.46} metalness={0.52} />
      </mesh>

      <RoadMarkings />
      <Sidewalk side={-1} />
      <Sidewalk side={1} />
      <EntranceArch />
      <NeonSpills devs={devs} />
      <PuddleMirror />

      {/* manhole covers */}
      {[
        [-2.2, 52],
        [2.6, 22],
        [-1.6, -22],
        [2.4, -58],
      ].map(([x, z]) => (
        <group key={`${x}-${z}`} position={[x, 0.019, z]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.55, 24]} />
            <meshStandardMaterial color="#1a1e2f" roughness={0.35} metalness={0.75} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]}>
            <ringGeometry args={[0.4, 0.46, 24]} />
            <meshBasicMaterial color="#2b3a63" transparent opacity={0.8} />
          </mesh>
        </group>
      ))}
    </group>
  )
}
