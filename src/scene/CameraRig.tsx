import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { useStreet } from '../lib/store'
import { lockRequest, playerPose, walkInput } from '../lib/controls'
import {
  ARCH_Z,
  EYE_HEIGHT,
  LANDMARK_FRONT_Z,
  LANDMARK_Z,
  WALK_START_Z,
  resolveDeveloper,
} from '../data/snapshot'
import { WALKER_RADIUS, resolveWalkCollision } from '../data/roads'
import { clamp, damp, easeInOutCubic, lerp } from '../lib/random'
import { formatInt } from '../lib/format'
import { generatedInspectMetrics } from '../lib/cameraMath'
import type { Developer, Phase } from '../types'

const INTRO_DURATION = 5.0
const WALK_SPEED = 7.4
const SPRINT_MULTIPLIER = 1.85
const LOOK_SENSITIVITY_X = 0.0031
const LOOK_SENSITIVITY_Y = 0.0026
const POINTER_SENSITIVITY_X = 0.00225
const POINTER_SENSITIVITY_Y = 0.002
const PITCH_LIMIT = 1.25
const START_PITCH = 0.075

interface TourStop {
  caption: string
  pos: [number, number, number]
  look: [number, number, number]
  duration: number
}

function buildTourStops(devs: Developer[], totalBuildings: number): TourStop[] {
  const stops: TourStop[] = []
  const karpathy = devs.find((d) => d.login === 'karpathy')
  const torvalds = devs.find((d) => d.login === 'torvalds')
  const landmark = devs.find((d) => d.landmark) ?? devs.find((d) => d.login === 'srizzon')

  stops.push({
    caption: `夜街入口 — 穿过霓虹门廊，${formatInt(totalBuildings)} 栋霓虹楼宇沿横平竖直的曼哈顿路网与北侧天际线铺开。`,
    pos: [0, 14.2, ARCH_Z + 27],
    look: [0, 12.5, -42],
    duration: 9,
  })

  if (karpathy) {
    stops.push({
      caption: `@karpathy — ${formatInt(karpathy.stars)} 颗星，西侧第一栋，${karpathy.language} 的黄色灯牌。`,
      pos: [-1.5, 9.6, karpathy.z + 22],
      look: [karpathy.x + karpathy.side * 4.6, clampHeight(karpathy), karpathy.z],
      duration: 10,
    })
  }

  if (torvalds) {
    stops.push({
      caption: `@torvalds — 东侧第一栋，${torvalds.language} 语言，${formatInt(torvalds.stars)} 颗星与 ${formatInt(torvalds.activeDays)} 个活跃日。`,
      pos: [1.5, 9.6, torvalds.z + 22],
      look: [torvalds.x + torvalds.side * 4.6, clampHeight(torvalds), torvalds.z],
      duration: 10,
    })
  }

  stops.push({
    caption: '街心 — 主语言灯牌、天桥与路边停靠的霓虹车影，把整条街拉成一条纵深的光带。',
    pos: [2.0, 6.6, 40],
    look: [-10.0, 11.5, -20],
    duration: 9,
  })

  stops.push({
    caption: '十字路口 — 大道与横街在方格路网里交汇，沿任何一条路走下去都能进入整座夜城与楼间小巷。',
    // Hover over the avenue × cross-street junction (x=37.2, z=20.4) and look
    // west down the cross-street canyon toward the main boulevard.
    pos: [36.3, 8.6, 20.4],
    look: [-16.0, 6.4, 20.4],
    duration: 10,
  })

  if (landmark) {
    stops.push({
      caption: `@${landmark.login} — 街尾的 Git City 总店，由作者 Samuel Rizzon 收束整条夜街。`,
      pos: [0, 11.4, LANDMARK_FRONT_Z + 32],
      look: [0, 26.0, LANDMARK_Z],
      duration: 12,
    })
  }

  return stops
}

function clampHeight(dev: Developer): number {
  return clamp(dev.height * 0.42, 10.5, 19)
}

function freeLook(out: THREE.Vector3, p: THREE.Vector3, yaw: number, pitch: number): void {
  const cp = Math.cos(pitch)
  out.set(p.x - Math.sin(yaw) * cp * 10, p.y + Math.sin(pitch) * 10, p.z - Math.cos(yaw) * cp * 10)
}

function inspectPose(
  dev: Developer,
  orbitYaw: number,
  orbitPitch: number,
  outPos: THREE.Vector3,
  outLook: THREE.Vector3,
): void {
  let lookX: number
  let lookY: number
  let lookZ: number
  let baseX: number
  let baseY: number
  let baseZ: number
  let pitchScale = 15

  if (dev.kind === 'generated') {
    // Stand outside the city along the radial from the street origin and look
    // back inward, so the lit city forms the backdrop behind the tower.
    const metrics = generatedInspectMetrics(dev.height)
    const len = Math.hypot(dev.x, dev.z) || 1
    const dirX = dev.x / len
    const dirZ = dev.z / len
    lookX = dev.x
    lookY = metrics.lookY
    lookZ = dev.z
    baseX = dev.x + dirX * metrics.radius
    baseY = metrics.cameraY
    baseZ = dev.z + dirZ * metrics.radius
    pitchScale = metrics.radius * 0.22
  } else if (dev.landmark) {
    lookX = 2.4
    lookY = 23.5
    lookZ = dev.z + 1.5
    baseX = 0
    baseY = 11.6
    baseZ = LANDMARK_FRONT_Z + 33
  } else {
    lookX = dev.x + dev.side * 4.6 - dev.side * 2.7
    lookY = clampHeight(dev)
    lookZ = dev.z
    baseX = dev.side * 0.65
    baseY = clamp(7.6 + dev.height * 0.12, 8.6, 13.4)
    baseZ = dev.z + 25
  }

  const ox = baseX - lookX
  const oz = baseZ - lookZ
  const c = Math.cos(orbitYaw)
  const s = Math.sin(orbitYaw)
  const rx = ox * c + oz * s
  const rz = -ox * s + oz * c

  outPos.set(lookX + rx, baseY + orbitPitch * pitchScale, lookZ + rz)
  outLook.set(lookX, lookY, lookZ)
}

export function CameraRig() {
  const { camera, gl } = useThree()
  const devs = useStreet((s) => s.devs)
  const city = useStreet((s) => s.city)
  const totalBuildings = city?.total ?? devs.length
  const stops = useMemo(() => buildTourStops(devs, totalBuildings), [devs, totalBuildings])
  const stopsRef = useRef(stops)
  stopsRef.current = stops

  const pos = useRef(new THREE.Vector3(0, 21.2, 122))
  const look = useRef(new THREE.Vector3(-1.2, 11.6, -36))
  const desiredPos = useRef(new THREE.Vector3())
  const desiredLook = useRef(new THREE.Vector3())
  const targetPos = useRef(new THREE.Vector3())
  const targetLook = useRef(new THREE.Vector3())

  const freePos = useRef(new THREE.Vector3(0, EYE_HEIGHT, WALK_START_Z))
  const vel = useRef(new THREE.Vector2())
  const yaw = useRef(0)
  const pitch = useRef(START_PITCH)
  const targetYaw = useRef(0)
  const targetPitch = useRef(START_PITCH)
  const returning = useRef(false)

  const introT = useRef(0)
  const introFromPos = useRef(new THREE.Vector3())
  const introFromLook = useRef(new THREE.Vector3())
  const introToLook = useRef(new THREE.Vector3())

  const orbitYaw = useRef(0)
  const orbitPitch = useRef(0)
  const orbitTargetYaw = useRef(0)
  const orbitTargetPitch = useRef(0)

  const tourStopIndex = useRef(-1)
  const tourElapsed = useRef(0)

  const prevPhase = useRef<Phase>('landing')
  const prevSelected = useRef<number | null>(null)
  const lastResetToken = useRef(0)
  const lastSkipToken = useRef(0)
  const lastTeleportToken = useRef(0)
  const keys = useRef(new Set<string>())
  const drag = useRef({ active: false, id: -1, x: 0, y: 0 })
  const collisionOut = useRef({ x: 0, z: 0 })

  // ── input wiring: pointer-lock FPS look + touch/drag fallback ─────────────
  useEffect(() => {
    const el = gl.domElement
    el.style.touchAction = 'none'
    let fallbackDrag = false
    const lockAvailable = typeof el.requestPointerLock === 'function'

    const setCursor = (value: string) => {
      el.style.cursor = value
    }

    const refreshCursor = () => {
      if (drag.current.active) {
        setCursor('grabbing')
        return
      }
      const s = useStreet.getState()
      if (s.indexOpen || s.mapOpen) {
        setCursor('default')
      } else if (s.phase === 'free') {
        if (s.pointerLocked) setCursor('none')
        else if (s.hoveredId !== null) setCursor('pointer')
        else setCursor(fallbackDrag ? 'grab' : 'pointer')
      } else if (s.phase === 'inspect') {
        setCursor('grab')
      } else {
        setCursor('default')
      }
    }

    const requestLock = () => {
      if (!lockAvailable || document.pointerLockElement === el) return
      const s = useStreet.getState()
      if (s.phase !== 'free' || s.indexOpen || s.mapOpen) return
      // Suppress picking for the press that is about to acquire pointer lock.
      lockRequest.pending = true
      try {
        const result = el.requestPointerLock() as unknown as Promise<void> | undefined
        if (result && typeof result.catch === 'function') {
          result.catch(() => {
            fallbackDrag = true
            refreshCursor()
          })
        }
      } catch {
        fallbackDrag = true
        refreshCursor()
      }
    }

    const unsubscribe = useStreet.subscribe((state, prev) => {
      if (
        state.hoveredId !== prev.hoveredId ||
        state.phase !== prev.phase ||
        state.indexOpen !== prev.indexOpen ||
        state.mapOpen !== prev.mapOpen ||
        state.pointerLocked !== prev.pointerLocked
      ) {
        refreshCursor()
      }
      // Opening the map pauses walking and drops any held movement keys.
      if (state.mapOpen && !prev.mapOpen) {
        keys.current.clear()
        vel.current.set(0, 0)
      }
      // Release the mouse whenever free-roam ends or a UI panel opens.
      if (
        state.pointerLocked &&
        (state.phase !== 'free' || state.indexOpen || state.mapOpen) &&
        document.pointerLockElement === el
      ) {
        document.exitPointerLock()
      }
    })
    refreshCursor()

    const onLockChange = () => {
      const locked = document.pointerLockElement === el
      useStreet.getState().setPointerLocked(locked)
      if (!locked) keys.current.clear()
      refreshCursor()
    }
    const onLockError = () => {
      fallbackDrag = true
      refreshCursor()
    }

    const onPointerDown = (e: PointerEvent) => {
      const phase = useStreet.getState().phase
      if (phase === 'landing' || phase === 'intro') return
      if (e.pointerType === 'mouse' && e.button !== 0) return
      if (drag.current.active) return
      // A new press always starts from a clean slate (covers cancelled presses
      // that never produced a click to clear the flag).
      lockRequest.pending = false
      if (phase === 'free' && e.pointerType === 'mouse') {
        if (document.pointerLockElement === el) return
        if (!fallbackDrag && lockAvailable) {
          const s = useStreet.getState()
          if (!s.indexOpen && !s.mapOpen) {
            requestLock()
            return
          }
        }
      }
      drag.current.active = true
      drag.current.id = e.pointerId
      drag.current.x = e.clientX
      drag.current.y = e.clientY
      try {
        el.setPointerCapture(e.pointerId)
      } catch {
        /* older browsers */
      }
      refreshCursor()
    }

    const onPointerMove = (e: PointerEvent) => {
      if (!drag.current.active || e.pointerId !== drag.current.id) return
      const dx = e.clientX - drag.current.x
      const dy = e.clientY - drag.current.y
      drag.current.x = e.clientX
      drag.current.y = e.clientY
      const phase = useStreet.getState().phase
      if (phase === 'free') {
        // Drag fallback (touch / browsers without pointer lock): full 360° yaw.
        targetYaw.current -= dx * LOOK_SENSITIVITY_X
        targetPitch.current = clamp(targetPitch.current - dy * LOOK_SENSITIVITY_Y, -PITCH_LIMIT, PITCH_LIMIT)
      } else if (phase === 'inspect') {
        orbitTargetYaw.current = clamp(orbitTargetYaw.current - dx * 0.0024, -0.42, 0.42)
        orbitTargetPitch.current = clamp(orbitTargetPitch.current + dy * 0.002, -0.26, 0.38)
      }
    }

    const endDrag = (e: PointerEvent) => {
      if (e.pointerId !== drag.current.id) return
      drag.current.active = false
      drag.current.id = -1
      try {
        el.releasePointerCapture(e.pointerId)
      } catch {
        /* already released */
      }
      refreshCursor()
    }

    const onMouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement !== el) return
      if (useStreet.getState().phase !== 'free') return
      const dx = e.movementX || 0
      const dy = e.movementY || 0
      if (dx === 0 && dy === 0) return
      targetYaw.current -= dx * POINTER_SENSITIVITY_X
      targetPitch.current = clamp(targetPitch.current - dy * POINTER_SENSITIVITY_Y, -PITCH_LIMIT, PITCH_LIMIT)
    }

    const MOVE_CODES = new Set([
      'KeyW',
      'KeyA',
      'KeyS',
      'KeyD',
      'ArrowUp',
      'ArrowDown',
      'ArrowLeft',
      'ArrowRight',
    ])

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      // Movement is paused while the city map overlay is open.
      if (useStreet.getState().mapOpen) return
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        keys.current.add(e.code)
        return
      }
      if (!MOVE_CODES.has(e.code)) return
      keys.current.add(e.code)
      if (useStreet.getState().phase === 'free') e.preventDefault()
    }
    const onKeyUp = (e: KeyboardEvent) => {
      keys.current.delete(e.code)
    }
    const onBlur = () => {
      keys.current.clear()
      drag.current.active = false
    }

    // The lock-acquiring press is done once its click has bubbled past every
    // canvas pick handler (window bubble listeners run last).
    const onWindowClick = () => {
      lockRequest.pending = false
    }
    const onCancelLockRequest = () => {
      lockRequest.pending = false
    }

    el.addEventListener('pointerdown', onPointerDown)
    el.addEventListener('pointermove', onPointerMove)
    el.addEventListener('pointerup', endDrag)
    el.addEventListener('pointercancel', endDrag)
    el.addEventListener('lostpointercapture', endDrag)
    document.addEventListener('mousemove', onMouseMove)
    document.addEventListener('pointerlockchange', onLockChange)
    document.addEventListener('pointerlockerror', onLockError)
    window.addEventListener('click', onWindowClick)
    window.addEventListener('pointercancel', onCancelLockRequest)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)

    return () => {
      unsubscribe()
      lockRequest.pending = false
      el.removeEventListener('pointerdown', onPointerDown)
      el.removeEventListener('pointermove', onPointerMove)
      el.removeEventListener('pointerup', endDrag)
      el.removeEventListener('pointercancel', endDrag)
      el.removeEventListener('lostpointercapture', endDrag)
      document.removeEventListener('mousemove', onMouseMove)
      document.removeEventListener('pointerlockchange', onLockChange)
      document.removeEventListener('pointerlockerror', onLockError)
      window.removeEventListener('click', onWindowClick)
      window.removeEventListener('pointercancel', onCancelLockRequest)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
      if (document.pointerLockElement === el) document.exitPointerLock()
    }
  }, [gl])

  // Dev-only teleport helper for automated QA of the walkable city.
  useEffect(() => {
    if (!import.meta.env.DEV) return
    ;(window as unknown as { __gitStreetTeleport?: unknown }).__gitStreetTeleport = (
      x: number,
      z: number,
      y = 0,
      p = 0,
    ) => {
      freePos.current.set(x, EYE_HEIGHT, z)
      yaw.current = y
      pitch.current = p
      targetYaw.current = y
      targetPitch.current = p
      vel.current.set(0, 0)
      // Snap straight to the pose so QA screenshots don't depend on frame rate.
      pos.current.set(x, EYE_HEIGHT, z)
      freeLook(look.current, pos.current, y, p)
      returning.current = false
    }
    return () => {
      delete (window as unknown as { __gitStreetTeleport?: unknown }).__gitStreetTeleport
    }
  }, [])

  // ── per-frame camera direction ────────────────────────────────────────────
  useFrame((state, rawDelta) => {
    if (import.meta.env.DEV) {
      ;(window as unknown as { __gitStreetScene?: unknown }).__gitStreetScene = state.scene
    }
    const dt = Math.min(rawDelta, 0.05)
    // Wall-clock step for timelines (intro / tour), so slow devices do not stretch them.
    const timelineDt = Math.min(rawDelta, 0.25)
    const t = state.clock.elapsedTime
    const store = useStreet.getState()
    const phase = store.phase
    const prev = prevPhase.current
    let fovTarget = 50

    // token driven resets
    if (store.resetToken !== lastResetToken.current) {
      lastResetToken.current = store.resetToken
      freePos.current.set(0, EYE_HEIGHT, WALK_START_Z)
      yaw.current = 0
      pitch.current = START_PITCH
      targetYaw.current = 0
      targetPitch.current = START_PITCH
      vel.current.set(0, 0)
      orbitTargetYaw.current = 0
      orbitTargetPitch.current = 0
      returning.current = true
    }
    if (store.skipIntroToken !== lastSkipToken.current) {
      lastSkipToken.current = store.skipIntroToken
      freePos.current.set(0, EYE_HEIGHT, WALK_START_Z)
      yaw.current = 0
      pitch.current = START_PITCH
      targetYaw.current = 0
      targetPitch.current = START_PITCH
      vel.current.set(0, 0)
      returning.current = true
    }

    // phase transitions
    if (phase !== prev) {
      prevPhase.current = phase

      if (prev === 'landing' && phase === 'intro') {
        introT.current = 0
        introFromPos.current.copy(pos.current)
        introFromLook.current.copy(look.current)
        freePos.current.set(0, EYE_HEIGHT, WALK_START_Z)
        yaw.current = 0
        pitch.current = START_PITCH
        targetYaw.current = 0
        targetPitch.current = START_PITCH
        vel.current.set(0, 0)
      }

      if (prev === 'intro' && phase === 'free') {
        // a normal intro lands exactly on the walk pose; a skipped intro glides down
        if (introT.current < 0.999) returning.current = true
      }

      if (phase === 'free' && prev !== 'intro' && prev !== 'landing') {
        returning.current = true
      }
      if (phase !== 'free') keys.current.clear()

      if (phase === 'inspect') {
        orbitYaw.current = 0
        orbitPitch.current = 0
        orbitTargetYaw.current = 0
        orbitTargetPitch.current = 0
      }

      if (phase === 'tour') {
        tourStopIndex.current = -1
        tourElapsed.current = 0
      }
    }

    // Map / quick-travel teleports: snap straight to the requested pose so the
    // jump lands on the very next frame, regardless of frame rate or phase.
    const teleport = store.teleport
    if (teleport && teleport.token !== lastTeleportToken.current) {
      lastTeleportToken.current = teleport.token
      freePos.current.set(teleport.x, EYE_HEIGHT, teleport.z)
      yaw.current = teleport.yaw
      pitch.current = clamp(teleport.pitch, -PITCH_LIMIT, PITCH_LIMIT)
      targetYaw.current = yaw.current
      targetPitch.current = pitch.current
      vel.current.set(0, 0)
      orbitTargetYaw.current = 0
      orbitTargetPitch.current = 0
      returning.current = false
      pos.current.set(teleport.x, EYE_HEIGHT, teleport.z)
      freeLook(look.current, pos.current, yaw.current, pitch.current)
    }

    // Switching towers from the index while already inspecting resets the orbit.
    if (phase === 'inspect' && store.selectedId !== prevSelected.current) {
      orbitYaw.current = 0
      orbitPitch.current = 0
      orbitTargetYaw.current = 0
      orbitTargetPitch.current = 0
    }
    prevSelected.current = store.selectedId

    if (phase === 'landing') {
      pos.current.set(Math.sin(t * 0.11) * 2.8, 21.2 + Math.sin(t * 0.19) * 0.9, 122 + Math.cos(t * 0.09) * 1.4)
      look.current.set(-1.2 + Math.sin(t * 0.07) * 1.2, 11.6 + Math.sin(t * 0.13) * 0.4, -36)
      fovTarget = 46
    } else if (phase === 'intro') {
      introT.current = Math.min(1, introT.current + timelineDt / INTRO_DURATION)
      const e = easeInOutCubic(introT.current)
      const arc = Math.sin(Math.PI * e)

      freeLook(introToLook.current, freePos.current, 0, START_PITCH)
      pos.current.lerpVectors(introFromPos.current, freePos.current, e)
      pos.current.x += arc * -3.0
      pos.current.y += arc * 2.4
      look.current.lerpVectors(introFromLook.current, introToLook.current, e)
      fovTarget = lerp(46, 60, e)

      if (introT.current >= 1) {
        // land cleanly on the walk pose
        pos.current.copy(freePos.current)
        look.current.copy(introToLook.current)
        store.finishIntro()
      }
    } else if (phase === 'free') {
      const k = keys.current
      let fwd =
        (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) -
        (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) +
        walkInput.touchForward
      let strafe =
        (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) -
        (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) +
        walkInput.touchStrafe
      // The map overlay pauses walking while it is open.
      if (store.mapOpen) {
        fwd = 0
        strafe = 0
      }
      fwd = clamp(fwd, -1, 1)
      strafe = clamp(strafe, -1, 1)

      const sprint = k.has('ShiftLeft') || k.has('ShiftRight')
      const moveSpeed = WALK_SPEED * (sprint ? SPRINT_MULTIPLIER : 1)

      // First-person movement relative to the current look yaw.
      yaw.current = damp(yaw.current, targetYaw.current, 22, dt)
      pitch.current = damp(pitch.current, targetPitch.current, 22, dt)
      const sy = Math.sin(yaw.current)
      const cy = Math.cos(yaw.current)
      let wishX = -sy * fwd + cy * strafe
      let wishZ = -cy * fwd - sy * strafe
      const wishLen = Math.hypot(wishX, wishZ)
      if (wishLen > 1) {
        wishX /= wishLen
        wishZ /= wishLen
      }
      vel.current.x = damp(vel.current.x, wishX * moveSpeed, 11, dt)
      vel.current.y = damp(vel.current.y, wishZ * moveSpeed, 11, dt)

      // Roam the entire grid; towers are solid, roads / alleys / gaps stay open.
      const nx = freePos.current.x + vel.current.x * dt
      const nz = freePos.current.z + vel.current.y * dt
      resolveWalkCollision(store.city, store.devs, nx, nz, WALKER_RADIUS, collisionOut.current)
      freePos.current.x = collisionOut.current.x
      freePos.current.z = collisionOut.current.z

      // Keep the eye line perfectly level while walking: no head-bob, so the
      // view never sways or pulses on its own (only the player moves it).
      desiredPos.current.set(freePos.current.x, freePos.current.y, freePos.current.z)
      freeLook(desiredLook.current, desiredPos.current, yaw.current, pitch.current)

      const lambda = returning.current ? 3.6 : 30
      pos.current.x = damp(pos.current.x, desiredPos.current.x, lambda, dt)
      pos.current.y = damp(pos.current.y, desiredPos.current.y, lambda, dt)
      pos.current.z = damp(pos.current.z, desiredPos.current.z, lambda, dt)
      look.current.x = damp(look.current.x, desiredLook.current.x, lambda, dt)
      look.current.y = damp(look.current.y, desiredLook.current.y, lambda, dt)
      look.current.z = damp(look.current.z, desiredLook.current.z, lambda, dt)

      if (returning.current && pos.current.distanceTo(desiredPos.current) < 0.08) {
        returning.current = false
      }
      fovTarget = 60
    } else if (phase === 'inspect') {
      const dev = resolveDeveloper(store.selectedId, store.city, store.devs)
      if (dev) {
        orbitYaw.current = damp(orbitYaw.current, orbitTargetYaw.current, 8, dt)
        orbitPitch.current = damp(orbitPitch.current, orbitTargetPitch.current, 8, dt)
        inspectPose(dev, orbitYaw.current, orbitPitch.current, targetPos.current, targetLook.current)
        const lambda = 2.35
        pos.current.x = damp(pos.current.x, targetPos.current.x, lambda, dt)
        pos.current.y = damp(pos.current.y, targetPos.current.y, lambda, dt)
        pos.current.z = damp(pos.current.z, targetPos.current.z, lambda, dt)
        look.current.x = damp(look.current.x, targetLook.current.x, lambda, dt)
        look.current.y = damp(look.current.y, targetLook.current.y, lambda, dt)
        look.current.z = damp(look.current.z, targetLook.current.z, lambda, dt)
        fovTarget = dev.kind === 'generated' ? generatedInspectMetrics(dev.height).fov : 48
      } else {
        fovTarget = 48
      }
    } else if (phase === 'tour') {
      const list = stopsRef.current
      if (list.length > 0) {
        if (tourStopIndex.current === -1) {
          tourStopIndex.current = 0
          tourElapsed.current = 0
          const first = list[0]
          store.setTourStep(1, first.caption, list.length, first.duration)
        }
        tourElapsed.current += timelineDt
        let stop = list[tourStopIndex.current]
        if (tourElapsed.current >= stop.duration) {
          tourElapsed.current = 0
          tourStopIndex.current = (tourStopIndex.current + 1) % list.length
          stop = list[tourStopIndex.current]
          store.setTourStep(tourStopIndex.current + 1, stop.caption, list.length, stop.duration)
        }
        targetPos.current.set(stop.pos[0], stop.pos[1], stop.pos[2])
        targetLook.current.set(stop.look[0], stop.look[1], stop.look[2])
        const lambda = 1.85
        pos.current.x = damp(pos.current.x, targetPos.current.x, lambda, dt)
        pos.current.y = damp(pos.current.y, targetPos.current.y, lambda, dt)
        pos.current.z = damp(pos.current.z, targetPos.current.z, lambda, dt)
        look.current.x = damp(look.current.x, targetLook.current.x, lambda, dt)
        look.current.y = damp(look.current.y, targetLook.current.y, lambda, dt)
        look.current.z = damp(look.current.z, targetLook.current.z, lambda, dt)
      }
      fovTarget = 50
    }

    camera.position.copy(pos.current)
    camera.lookAt(look.current)

    // Read-only pose for DOM widgets (city map marker / view cone).
    playerPose.x = pos.current.x
    playerPose.z = pos.current.z
    const fdx = look.current.x - pos.current.x
    const fdz = look.current.z - pos.current.z
    const fl = Math.hypot(fdx, fdz) || 1
    playerPose.dirX = fdx / fl
    playerPose.dirZ = fdz / fl
    playerPose.visible = phase !== 'landing'

    const cam = camera as THREE.PerspectiveCamera
    if (Math.abs(cam.fov - fovTarget) > 0.02) {
      cam.fov = damp(cam.fov, fovTarget, 3.2, dt)
      cam.updateProjectionMatrix()
    }

    // Tiny read-only snapshot for debugging / automated QA (dev server only).
    if (import.meta.env.DEV) {
      ;(window as unknown as { __gitStreet?: unknown }).__gitStreet = {
        phase: store.phase,
        selectedId: store.selectedId,
        pos: [pos.current.x, pos.current.y, pos.current.z],
        look: [look.current.x, look.current.y, look.current.z],
        targetPos: [targetPos.current.x, targetPos.current.y, targetPos.current.z],
        fov: cam.fov,
        yaw: yaw.current,
        pitch: pitch.current,
        returning: returning.current,
        pointerLocked: store.pointerLocked,
        freePos: [freePos.current.x, freePos.current.y, freePos.current.z],
      }
    }
  })

  return null
}
