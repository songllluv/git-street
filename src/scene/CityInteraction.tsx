import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { useStreet } from '../lib/store'
import { lockRequest } from '../lib/controls'
import { CityPicker } from './cityPicker'

const TAP_SLOP = 7

interface DownState {
  active: boolean
  id: number
  x: number
  y: number
  moved: number
  /** pointer lock state at the moment of pressing */
  locked: boolean
}

/**
 * Picking for the GPU-instanced city.
 *
 * R3F only knows about the 17 handcrafted hero buildings, so generated towers
 * are hovered and tapped here with a CPU ray–AABB pass over the chunks near
 * the camera.
 *
 * In free-roam with pointer lock the crosshair sits in the middle of the
 * screen: hover and click both raycast from screen centre and inspect hero or
 * generated towers alike. Without pointer lock (touch, drag fallback) the
 * normal cursor position is used, taps inspect generated towers and hero taps
 * stay with R3F's own click handler.
 */
export function CityInteraction() {
  const gl = useThree((s) => s.gl)
  const camera = useThree((s) => s.camera)
  const city = useStreet((s) => s.city)
  const curated = useStreet((s) => s.devs)

  const picker = useMemo(() => {
    if (!city || city.generatedCount === 0 || curated.length === 0) return null
    return new CityPicker(city, curated)
  }, [city, curated])

  const ndc = useRef(new THREE.Vector2(0, 0))
  const centerNdc = useMemo(() => new THREE.Vector2(0, 0), [])
  const raycaster = useRef(new THREE.Raycaster())
  const inside = useRef(false)
  const down = useRef<DownState>({ active: false, id: -1, x: 0, y: 0, moved: 0, locked: false })

  const pickAt = (coords: THREE.Vector2) => {
    if (!picker || !city) return null
    raycaster.current.setFromCamera(coords, camera)
    const ray = raycaster.current.ray
    return picker.pick(
      { x: ray.origin.x, y: ray.origin.y, z: ray.origin.z },
      { x: ray.direction.x, y: ray.direction.y, z: ray.direction.z },
      camera.position.x,
      camera.position.z,
    )
  }

  useEffect(() => {
    if (!picker || !city) return
    const el = gl.domElement

    const setNdc = (clientX: number, clientY: number) => {
      const rect = el.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return
      ndc.current.x = ((clientX - rect.left) / rect.width) * 2 - 1
      ndc.current.y = -((clientY - rect.top) / rect.height) * 2 + 1
    }

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      if (down.current.active) return
      const store = useStreet.getState()
      inside.current = true
      down.current = {
        active: true,
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        moved: 0,
        locked: store.pointerLocked && e.pointerType === 'mouse',
      }
      setNdc(e.clientX, e.clientY)
    }

    const onPointerMove = (e: PointerEvent) => {
      inside.current = true
      setNdc(e.clientX, e.clientY)
      if (down.current.active && e.pointerId === down.current.id) {
        // Pointer-locked mouse movement reports movementX/Y instead of a moving position.
        const moved = down.current.locked
          ? down.current.moved + Math.hypot(e.movementX || 0, e.movementY || 0)
          : Math.hypot(e.clientX - down.current.x, e.clientY - down.current.y)
        if (moved > down.current.moved) down.current.moved = moved
      }
    }

    const finishPointer = (e: PointerEvent, cancelled: boolean) => {
      if (!down.current.active || e.pointerId !== down.current.id) return
      const wasLocked = down.current.locked
      const wasTap = !cancelled && down.current.moved <= TAP_SLOP
      down.current.active = false
      down.current.id = -1
      if (!wasTap) return
      // The press that asked for pointer lock only enters look mode; ignore it
      // even if `pointerlockchange` has not arrived yet.
      if (lockRequest.pending) return
      const store = useStreet.getState()
      if (store.phase !== 'free' || store.indexOpen) return
      if (wasLocked) {
        const hit = pickAt(centerNdc)
        if (!hit) return
        store.inspect(hit.kind === 'generated' ? city.generatedBase + hit.index : hit.index)
        return
      }
      // The click that acquired pointer lock only enters 3D look mode; it must
      // not also open the building that happened to be under the cursor.
      if (document.pointerLockElement === el) return
      setNdc(e.clientX, e.clientY)
      const hit = pickAt(ndc.current)
      // Hero taps keep flowing through R3F's click handler; generated towers are ours.
      if (hit && hit.kind === 'generated') {
        store.inspect(city.generatedBase + hit.index)
      }
    }

    const onPointerUp = (e: PointerEvent) => finishPointer(e, false)
    const onPointerCancel = (e: PointerEvent) => finishPointer(e, true)

    const onPointerLeave = () => {
      inside.current = false
      const store = useStreet.getState()
      if (store.phase === 'free' && store.hoveredId !== null) {
        const hovered = store.hoveredId
        if (hovered >= city.generatedBase) store.setHovered(null)
      }
    }

    el.addEventListener('pointerdown', onPointerDown)
    el.addEventListener('pointermove', onPointerMove)
    el.addEventListener('pointerup', onPointerUp)
    el.addEventListener('pointercancel', onPointerCancel)
    el.addEventListener('pointerleave', onPointerLeave)

    return () => {
      el.removeEventListener('pointerdown', onPointerDown)
      el.removeEventListener('pointermove', onPointerMove)
      el.removeEventListener('pointerup', onPointerUp)
      el.removeEventListener('pointercancel', onPointerCancel)
      el.removeEventListener('pointerleave', onPointerLeave)
      inside.current = false
      down.current.active = false
    }
  }, [gl, city, picker, camera, centerNdc])

  useFrame(() => {
    if (!picker || !city) return
    const store = useStreet.getState()
    if (store.phase !== 'free' || store.indexOpen) return
    if (down.current.active) return
    const locked = store.pointerLocked
    if (!locked && !inside.current) return

    const hit = pickAt(locked ? centerNdc : ndc.current)
    let next: number | null = null
    if (hit) {
      next = hit.kind === 'generated' ? city.generatedBase + hit.index : hit.index
    }
    store.setHovered(next)
  })

  return null
}
