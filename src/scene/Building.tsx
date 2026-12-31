import { useEffect, useMemo } from 'react'
import type { ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import type { Developer } from '../types'
import { useStreet } from '../lib/store'
import { lockRequest } from '../lib/controls'
import { clamp, mulberry32 } from '../lib/random'
import {
  crownHeightFor,
  disposeBuildingTextures,
  getGlowTexture,
  makeBuildingTextures,
} from './textures'

const MAIN_SIGN_ASPECT = 224 / 1024
const BLADE_W = 1.45
const BLADE_H = 5.8
const BILLBOARD_ASPECT = 320 / 1024

interface Props {
  dev: Developer
}

/**
 * One developer = one building. Built in local space with the facade facing
 * +Z, then rotated to face the street (west side looks +X, east side looks -X,
 * the landmark at the end looks back down the street towards +Z).
 */
export function Building({ dev }: Props) {
  const textures = useMemo(() => makeBuildingTextures(dev, 12), [dev])
  useEffect(() => () => disposeBuildingTextures(textures), [textures])

  const selected = useStreet((s) => s.selectedId === dev.id)
  const rng = useMemo(() => mulberry32(dev.seed ^ 0x45d9f3b), [dev.seed])

  const crownH = crownHeightFor(dev)
  const hasCrown = crownH > 0.01
  const mainH = dev.height - crownH
  const w = dev.width
  const d = dev.depth
  const h = dev.height
  const accent = dev.accent

  const yaw = dev.side === -1 ? Math.PI / 2 : dev.side === 1 ? -Math.PI / 2 : 0

  // crown (setback top)
  const crownW = dev.landmark ? w * 0.66 : w * 0.7
  const crownD = dev.landmark ? d * 0.66 : d * 0.72
  const crownZ = -d * 0.06
  const crownFrontZ = crownZ + crownD / 2

  // main facade sign
  const signW = w * (dev.landmark ? 0.82 : 0.78)
  const signH = signW * MAIN_SIGN_ASPECT
  const signY = 4.5 + signH / 2
  const signZ = d / 2 + 0.12

  // vertical blade sign(s)
  const bladeX = dev.slot % 2 === 0 ? w / 2 - 1.05 : -w / 2 + 1.05
  const bladeY = clamp(mainH * 0.68, 10.6, mainH - BLADE_H / 2 - 1.4)
  const bladeZ = d / 2 + 0.3 + BLADE_W / 2
  const blades = dev.landmark
    ? [
        { x: bladeX, y: bladeY },
        { x: -bladeX, y: Math.max(13.5, bladeY - 8.5) },
      ]
    : [{ x: bladeX, y: bladeY }]

  // rooftop billboard
  const billboardW = hasCrown
    ? dev.landmark
      ? 15.2
      : Math.min(w * 0.95, crownW * 1.08)
    : Math.min(w * 0.95, 11.2)
  const billboardH = billboardW * BILLBOARD_ASPECT
  const billboardPost = 0.55
  const billboardBase = h + billboardPost
  const billboardY = billboardBase + billboardH / 2
  const billboardZ = hasCrown ? crownZ + crownD * 0.22 : d * 0.12

  // facade neon edge strips
  const edgeH = Math.max(2, mainH - 7.6)
  const edgeY = 7.3 + edgeH / 2

  // roof clutter
  const antennaH = 2.6 + ((dev.seed >>> 3) % 5) * 0.55
  const antennaX = -w / 2 + 0.55
  const antennaZ = -d * 0.28
  const acX = w / 2 - 0.85
  const acZ = d * 0.2

  // a couple of protruding balconies for depth on the facade
  const balconies = useMemo(() => {
    const list: Array<{ x: number; y: number; width: number }> = []
    const count = 2 + Math.floor(rng() * 2)
    for (let i = 0; i < count; i += 1) {
      const y = 9 + i * 4.6 + rng() * 1.8
      if (y > mainH - 3.4) continue
      const bw = w * (0.26 + rng() * 0.12)
      const x = (rng() < 0.5 ? -1 : 1) * (w * 0.26)
      list.push({ x: clamp(x, -w / 2 + bw / 2 + 0.4, w / 2 - bw / 2 - 0.4), y, width: bw })
    }
    return list
  }, [rng, mainH, w])

  // Keep the hit target close to the tower shell so generated towers behind and
  // above the street frontage stay pickable (the rooftop billboard is visual only).
  const hitHeight = h + 0.6
  const hitY = hitHeight / 2

  const handlePointerOver = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    const s = useStreet.getState()
    // Pointer-locked aim/hover/click is resolved from screen centre in CityInteraction.
    if (s.phase !== 'free' || s.pointerLocked) return
    s.setHovered(dev.id)
  }

  const handlePointerOut = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    const s = useStreet.getState()
    if (s.pointerLocked) return
    if (s.hoveredId === dev.id) s.setHovered(null)
  }

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation()
    if (event.delta > 8) return
    // The click that acquires pointer lock only enters look mode, never opens a tower.
    if (lockRequest.pending) return
    const s = useStreet.getState()
    if (s.phase === 'free' && !s.pointerLocked) s.inspect(dev.id)
  }

  return (
    <group position={[dev.x, 0, dev.z]} rotation={[0, yaw, 0]}>
      {/* main tower shell */}
      <mesh position={[0, mainH / 2, 0]}>
        <boxGeometry args={[w, mainH, d]} />
        <meshStandardMaterial color="#0a0d1c" roughness={0.6} metalness={0.5} />
      </mesh>

      {/* window + shopfront facades */}
      <mesh position={[0, mainH / 2, d / 2 + 0.016]}>
        <planeGeometry args={[w, mainH]} />
        <meshBasicMaterial map={textures.facade} toneMapped={false} />
      </mesh>
      <mesh position={[-w / 2 - 0.016, mainH / 2, 0]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[d, mainH]} />
        <meshBasicMaterial map={textures.facade} toneMapped={false} />
      </mesh>
      <mesh position={[w / 2 + 0.016, mainH / 2, 0]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[d, mainH]} />
        <meshBasicMaterial map={textures.facade} toneMapped={false} />
      </mesh>

      {/* setback crown */}
      {hasCrown && (
        <group>
          <mesh position={[0, mainH + crownH / 2, crownZ]}>
            <boxGeometry args={[crownW, crownH, crownD]} />
            <meshStandardMaterial color="#111528" roughness={0.42} metalness={0.68} />
          </mesh>
          {/* crown light slits */}
          {[-0.26, 0, 0.26].map((offset) => (
            <mesh
              key={offset}
              position={[crownW * offset, mainH + crownH * 0.52, crownFrontZ + 0.035]}
            >
              <boxGeometry args={[0.1, crownH * 0.52, 0.05]} />
              <meshBasicMaterial color={accent} toneMapped={false} />
            </mesh>
          ))}
          {/* crown roof line */}
          <mesh position={[0, h, crownFrontZ - 0.06]}>
            <boxGeometry args={[crownW + 0.12, 0.09, 0.09]} />
            <meshBasicMaterial color={accent} toneMapped={false} />
          </mesh>
          {/* crown side fins */}
          <mesh position={[crownW / 2 + 0.03, mainH + crownH * 0.5, crownZ]}>
            <boxGeometry args={[0.06, crownH * 0.7, 0.7]} />
            <meshBasicMaterial color={accent} toneMapped={false} />
          </mesh>
          <mesh position={[-crownW / 2 - 0.03, mainH + crownH * 0.5, crownZ]}>
            <boxGeometry args={[0.06, crownH * 0.7, 0.7]} />
            <meshBasicMaterial color={accent} toneMapped={false} />
          </mesh>
        </group>
      )}

      {/* neon edges on the facade */}
      <group>
        <mesh position={[-w / 2 + 0.075, edgeY, d / 2 + 0.075]}>
          <boxGeometry args={[0.075, edgeH, 0.075]} />
          <meshBasicMaterial color={accent} toneMapped={false} />
        </mesh>
        <mesh position={[w / 2 - 0.075, edgeY, d / 2 + 0.075]}>
          <boxGeometry args={[0.075, edgeH, 0.075]} />
          <meshBasicMaterial color={accent} toneMapped={false} />
        </mesh>
        <mesh position={[0, mainH, d / 2 + 0.07]}>
          <boxGeometry args={[w + 0.1, 0.09, 0.09]} />
          <meshBasicMaterial color={accent} toneMapped={false} />
        </mesh>
        {/* shop base strip */}
        <mesh position={[0, 0.32, d / 2 + 0.07]}>
          <boxGeometry args={[w * 0.82, 0.055, 0.06]} />
          <meshBasicMaterial color={accent} toneMapped={false} />
        </mesh>
      </group>

      {/* awning */}
      <mesh position={[0, 4.05, d / 2 + 0.46]}>
        <boxGeometry args={[w * 0.86, 0.14, 0.92]} />
        <meshStandardMaterial color="#0b0f1f" roughness={0.5} metalness={0.55} />
      </mesh>
      <mesh position={[0, 3.985, d / 2 + 0.94]}>
        <boxGeometry args={[w * 0.86, 0.055, 0.06]} />
        <meshBasicMaterial color={accent} toneMapped={false} />
      </mesh>
      <mesh position={[0, 3.99, d / 2 + 0.07]}>
        <boxGeometry args={[w * 0.86, 0.045, 0.045]} />
        <meshBasicMaterial color={accent} toneMapped={false} />
      </mesh>

      {/* facade sign board */}
      <mesh position={[0, signY, signZ - 0.075]}>
        <boxGeometry args={[signW + 0.16, signH + 0.16, 0.1]} />
        <meshStandardMaterial color="#05060d" roughness={0.4} metalness={0.5} />
      </mesh>
      <mesh position={[0, signY, signZ]}>
        <planeGeometry args={[signW, signH]} />
        <meshBasicMaterial map={textures.main} toneMapped={false} />
      </mesh>

      {/* balconies */}
      {balconies.map((b, i) => (
        <group key={i} position={[b.x, b.y, d / 2 + 0.22]}>
          <mesh>
            <boxGeometry args={[b.width, 0.14, 0.46]} />
            <meshStandardMaterial color="#0d1120" roughness={0.5} metalness={0.6} />
          </mesh>
          <mesh position={[0, 0.11, 0.23]}>
            <boxGeometry args={[b.width, 0.06, 0.05]} />
            <meshBasicMaterial color={accent} toneMapped={false} />
          </mesh>
        </group>
      ))}

      {/* vertical blade signs (double-sided so they read from both ends of the street) */}
      {blades.map((blade, i) => (
        <group key={i}>
          <mesh position={[blade.x, blade.y, bladeZ]}>
            <boxGeometry args={[0.13, BLADE_H + 0.2, BLADE_W + 0.2]} />
            <meshStandardMaterial color="#070912" roughness={0.45} metalness={0.6} />
          </mesh>
          <mesh position={[blade.x + 0.072, blade.y, bladeZ]} rotation={[0, Math.PI / 2, 0]}>
            <planeGeometry args={[BLADE_W, BLADE_H]} />
            <meshBasicMaterial map={textures.blade} toneMapped={false} />
          </mesh>
          <mesh position={[blade.x - 0.072, blade.y, bladeZ]} rotation={[0, -Math.PI / 2, 0]}>
            <planeGeometry args={[BLADE_W, BLADE_H]} />
            <meshBasicMaterial map={textures.blade} toneMapped={false} />
          </mesh>
          {/* mounting brackets */}
          {[-1, 1].map((dir) => (
            <mesh
              key={dir}
              position={[blade.x, blade.y + dir * (BLADE_H / 2 - 0.55), d / 2 + 0.28]}
            >
              <boxGeometry args={[0.14, 0.14, 0.62]} />
              <meshStandardMaterial color="#161c31" roughness={0.5} metalness={0.6} />
            </mesh>
          ))}
        </group>
      ))}

      {/* rooftop billboard */}
      <group>
        {[-1, 1].map((dir) => (
          <mesh key={dir} position={[dir * billboardW * 0.3, h + billboardPost / 2, billboardZ - 0.08]}>
            <boxGeometry args={[0.13, billboardPost + 0.1, 0.13]} />
            <meshStandardMaterial color="#1b2138" roughness={0.45} metalness={0.6} />
          </mesh>
        ))}
        <mesh position={[0, billboardY, billboardZ]}>
          <boxGeometry args={[billboardW + 0.2, billboardH + 0.2, 0.18]} />
          <meshStandardMaterial color="#05060d" roughness={0.4} metalness={0.55} />
        </mesh>
        <mesh position={[0, billboardY, billboardZ + 0.1]}>
          <planeGeometry args={[billboardW, billboardH]} />
          <meshBasicMaterial map={textures.billboard} toneMapped={false} />
        </mesh>
      </group>

      {/* roof clutter: antenna + AC unit */}
      <group>
        <mesh position={[antennaX, mainH + antennaH / 2, antennaZ]}>
          <cylinderGeometry args={[0.035, 0.06, antennaH, 6]} />
          <meshStandardMaterial color="#2a3350" roughness={0.45} metalness={0.7} />
        </mesh>
        <mesh position={[antennaX, mainH + antennaH + 0.09, antennaZ]}>
          <sphereGeometry args={[0.11, 10, 8]} />
          <meshBasicMaterial color="#ff4d6d" toneMapped={false} />
        </mesh>
        <mesh position={[antennaX + 0.22, mainH + antennaH * 0.72, antennaZ]}>
          <boxGeometry args={[0.42, 0.04, 0.04]} />
          <meshStandardMaterial color="#2a3350" roughness={0.45} metalness={0.7} />
        </mesh>
        <mesh position={[acX, mainH + 0.3, acZ]}>
          <boxGeometry args={[1.0, 0.6, 0.75]} />
          <meshStandardMaterial color="#141a2d" roughness={0.55} metalness={0.5} />
        </mesh>
        <mesh position={[acX, mainH + 0.605, acZ]}>
          <boxGeometry args={[0.66, 0.02, 0.5]} />
          <meshStandardMaterial color="#26304b" roughness={0.4} metalness={0.65} />
        </mesh>
      </group>

      {/* landmark halo */}
      {dev.landmark && (
        <group>
          <mesh position={[0, 34, -d / 2 - 3.2]}>
            <torusGeometry args={[16.5, 0.24, 8, 72]} />
            <meshBasicMaterial color={accent} toneMapped={false} />
          </mesh>
          <mesh position={[0, 34, -d / 2 - 3.6]}>
            <torusGeometry args={[22.5, 0.13, 8, 72]} />
            <meshBasicMaterial color="#ff2e88" toneMapped={false} transparent opacity={0.42} />
          </mesh>
          {/* soft steady backdrop halo (kept dim so bloom never sparkles on the 总店) */}
          <sprite position={[0, 32, -d / 2 - 2.2]} scale={[54, 54, 1]}>
            <spriteMaterial
              map={getGlowTexture('#c8ff3d')}
              blending={THREE.AdditiveBlending}
              transparent
              opacity={0.16}
              depthWrite={false}
              toneMapped={false}
            />
          </sprite>
        </group>
      )}

      {/* invisible click / hover target */}
      <mesh
        position={[0, hitY, 0]}
        onPointerOver={handlePointerOver}
        onPointerOut={handlePointerOut}
        onClick={handleClick}
      >
        <boxGeometry args={[w + 0.5, hitHeight, d + 0.5]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>

      {/* selection beacon: a thin ground ring under the inspected building */}
      {selected && (
        <mesh position={[0, 0.03, d / 2 + 2.2]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[3.2, 3.38, 48]} />
          <meshBasicMaterial color={accent} toneMapped={false} transparent opacity={0.75} />
        </mesh>
      )}
    </group>
  )
}
