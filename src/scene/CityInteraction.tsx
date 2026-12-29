import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { useStreet } from '../lib/store'
import { CityPicker } from './cityPicker'

const TAP_SLOP = 7

interface DownState {
  active: boolean
  id: number
  x: number
  y: number
  moved: number
}

/**
 * Picking for the GPU-instanced city.
 *
 * R3F only knows about the 17 handcrafted hero buildings, so generated towers
 * are hovered and tapped here with a CPU ray–AABB pass over the chunks near
 * the camera. Hover refreshes every frame while the pointer rests on the
 * canvas (so walking changes the hovered tower under a still cursor). A short
 * pointerdown → pointerup without movement counts as a tap; hero taps stay
 * with R3F's own click handler.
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
  const raycaster = useRef(new THREE.Raycaster())
  const inside = useRef(false)
  const down = useRef<DownState>({ active: false, id: -1, x: 0, y: 0, moved: 0 })

  const pickAtPointer = () => {
    if (!picker || !city) return null
    raycaster.current.setFromCamera(ndc.current, camera)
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
      inside.current = true
      down.current = { active: true, id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 }
      setNdc(e.clientX, e.clientY)
    }

    const onPointerMove = (e: PointerEvent) => {
      inside.current = true
      setNdc(e.clientX, e.clientY)
      if (down.current.active && e.pointerId === down.current.id) {
        const moved = Math.hypot(e.clientX - down.current.x, e.clientY - down.current.y)
        if (moved > down.current.moved) down.current.moved = moved
      }
    }

    const finishPointer = (e: PointerEvent, cancelled: boolean) => {
      if (!down.current.active || e.pointerId !== down.current.id) return
      const wasTap = !cancelled && down.current.moved <= TAP_SLOP
      down.current.active = false
      down.current.id = -1
      if (!wasTap) return
      const store = useStreet.getState()
      if (store.phase !== 'free' || store.indexOpen) return
      setNdc(e.clientX, e.clientY)
      const hit = pickAtPointer()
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
  }, [gl, city, picker, camera])

  useFrame(() => {
    if (!picker || !city) return
    const store = useStreet.getState()
    if (store.phase !== 'free' || store.indexOpen) return
    if (!inside.current || down.current.active) return

    const hit = pickAtPointer()
    let next: number | null = null
    if (hit) {
      next = hit.kind === 'generated' ? city.generatedBase + hit.index : hit.index
    }
    store.setHovered(next)
  })

  return null
}
