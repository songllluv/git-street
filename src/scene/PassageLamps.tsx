import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { PASSAGE_LAMPS, type LampSpec } from '../data/lamps'
import { getGlowTexture } from './textures'

const LAMP_COLOR = '#ffbf6e'

interface LampGeometry {
  pole: THREE.BufferGeometry
  collar: THREE.BufferGeometry
  band: THREE.BufferGeometry
  arm: THREE.BufferGeometry
  housing: THREE.BufferGeometry
  glow: THREE.BufferGeometry
  halo: THREE.BufferGeometry
  pool: THREE.BufferGeometry
}

function createGeometry(): LampGeometry {
  const pole = new THREE.CylinderGeometry(0.085, 0.125, 1, 7)
  pole.translate(0, 0.5, 0)
  const arm = new THREE.BoxGeometry(1, 0.085, 0.085)
  arm.translate(0.5, 0, 0)
  return {
    pole,
    collar: new THREE.CylinderGeometry(0.19, 0.24, 0.32, 8),
    band: new THREE.CylinderGeometry(0.1, 0.1, 0.09, 8),
    arm,
    housing: new THREE.BoxGeometry(1.0, 0.15, 0.36),
    glow: new THREE.PlaneGeometry(0.84, 0.24).rotateX(-Math.PI / 2),
    halo: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    pool: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
  }
}

interface LampSlot {
  x: number
  y: number
  z: number
  yaw: number
  sx: number
  sy: number
  sz: number
}

function headLocalX(lamp: LampSpec): number {
  return lamp.armLen - 0.12 * lamp.size
}

/** Pre-compute the per-instance transforms for each of the eight lamp meshes. */
function buildSlots(lamps: LampSpec[]) {
  const pole: LampSlot[] = []
  const collar: LampSlot[] = []
  const band: LampSlot[] = []
  const arm: LampSlot[] = []
  const housing: LampSlot[] = []
  const glow: LampSlot[] = []
  const halo: LampSlot[] = []
  const pool: LampSlot[] = []

  for (const lamp of lamps) {
    const { x, z, yaw, baseY, poleH, armLen, size } = lamp
    const c = Math.cos(yaw)
    const s = Math.sin(yaw)
    const along = headLocalX(lamp)
    const hx = x + c * along
    const hz = z - s * along

    pole.push({ x, y: baseY, z, yaw: 0, sx: size, sy: poleH, sz: size })
    collar.push({ x, y: baseY + 0.16 * size, z, yaw: 0, sx: size, sy: size, sz: size })
    band.push({ x, y: baseY + poleH * 0.5, z, yaw: 0, sx: size, sy: size, sz: size })
    arm.push({ x, y: baseY + poleH + 0.03, z, yaw, sx: armLen, sy: size, sz: size })
    housing.push({ x: hx, y: baseY + poleH, z: hz, yaw, sx: size, sy: size, sz: size })
    glow.push({ x: hx, y: baseY + poleH - 0.079 * size, z: hz, yaw, sx: size, sy: 1, sz: size })
    halo.push({
      x: hx,
      y: baseY + poleH - 0.06 * size,
      z: hz,
      yaw,
      sx: 4.3 * size,
      sy: 1,
      sz: 3.2 * size,
    })
    const pw = 1.6 + armLen * 2.2
    // Light pool sits on the asphalt under the lamp head, below the puddle mirror.
    pool.push({ x: hx, y: 0.024, z: hz, yaw, sx: pw, sy: 1, sz: pw * 1.6 })
  }

  return { pole, collar, band, arm, housing, glow, halo, pool }
}

type SlotKey = 'pole' | 'collar' | 'band' | 'arm' | 'housing' | 'glow' | 'halo' | 'pool'

function applySlots(mesh: THREE.InstancedMesh | null, slots: LampSlot[]): void {
  if (!mesh) return
  const dummy = new THREE.Object3D()
  for (let i = 0; i < slots.length; i += 1) {
    const s = slots[i]
    dummy.position.set(s.x, s.y, s.z)
    dummy.rotation.set(0, s.yaw, 0)
    dummy.scale.set(s.sx, s.sy, s.sz)
    dummy.updateMatrix()
    mesh.setMatrixAt(i, dummy.matrix)
  }
  mesh.instanceMatrix.needsUpdate = true
  mesh.computeBoundingSphere()
}

/**
 * Every street lamp in the city rendered with eight GPU-instanced meshes:
 * main boulevard lamps, avenue / cross-street lamps and the staggered lamps
 * that light both halves of every service alley.
 */
export function PassageLamps() {
  const geometry = useMemo(() => createGeometry(), [])
  useEffect(() => () => {
    for (const g of Object.values(geometry)) g.dispose()
  }, [geometry])

  const slots = useMemo(() => buildSlots(PASSAGE_LAMPS), [])
  const count = PASSAGE_LAMPS.length
  const glowTex = useMemo(() => getGlowTexture(LAMP_COLOR), [])

  const refs = {
    pole: useRef<THREE.InstancedMesh>(null),
    collar: useRef<THREE.InstancedMesh>(null),
    band: useRef<THREE.InstancedMesh>(null),
    arm: useRef<THREE.InstancedMesh>(null),
    housing: useRef<THREE.InstancedMesh>(null),
    glow: useRef<THREE.InstancedMesh>(null),
    halo: useRef<THREE.InstancedMesh>(null),
    pool: useRef<THREE.InstancedMesh>(null),
  }

  useLayoutEffect(() => {
    for (const key of Object.keys(refs) as SlotKey[]) {
      applySlots(refs[key].current, slots[key])
    }
    // refs are stable objects created once per render; slots never change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slots])

  return (
    <group name="PassageLamps">
      <instancedMesh ref={refs.pole} args={[geometry.pole, undefined, count]} frustumCulled={false}>
        <meshStandardMaterial color="#161c30" roughness={0.4} metalness={0.72} />
      </instancedMesh>
      <instancedMesh ref={refs.collar} args={[geometry.collar, undefined, count]} frustumCulled={false}>
        <meshStandardMaterial color="#222b45" roughness={0.42} metalness={0.7} />
      </instancedMesh>
      <instancedMesh ref={refs.band} args={[geometry.band, undefined, count]} frustumCulled={false}>
        <meshBasicMaterial color="#2ee6ff" toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={refs.arm} args={[geometry.arm, undefined, count]} frustumCulled={false}>
        <meshStandardMaterial color="#1b2238" roughness={0.42} metalness={0.72} />
      </instancedMesh>
      <instancedMesh ref={refs.housing} args={[geometry.housing, undefined, count]} frustumCulled={false}>
        <meshStandardMaterial color="#141a2c" roughness={0.4} metalness={0.72} />
      </instancedMesh>
      <instancedMesh ref={refs.glow} args={[geometry.glow, undefined, count]} frustumCulled={false} renderOrder={2}>
        <meshBasicMaterial color="#ffe3b2" toneMapped={false} side={THREE.DoubleSide} />
      </instancedMesh>
      <instancedMesh ref={refs.halo} args={[geometry.halo, undefined, count]} frustumCulled={false} renderOrder={3}>
        <meshBasicMaterial
          map={glowTex}
          transparent
          opacity={0.42}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </instancedMesh>
      <instancedMesh ref={refs.pool} args={[geometry.pool, undefined, count]} frustumCulled={false} renderOrder={2}>
        <meshBasicMaterial
          map={glowTex}
          transparent
          opacity={0.13}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </instancedMesh>
    </group>
  )
}
