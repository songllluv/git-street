import { create } from 'zustand'
import type { CityModel, Developer, Phase, SnapshotMeta, StreetData } from '../types'
import { resolveDeveloper } from '../data/snapshot'
import { CITY_BOUND_X, CITY_BOUND_Z, WALKER_RADIUS, resolveWalkCollision } from '../data/roads'

/** One-shot teleport request consumed by CameraRig on the next frame. */
export interface TeleportTarget {
  /** monotonically increasing id so repeated teleports to the same spot still apply */
  token: number
  x: number
  z: number
  yaw: number
  pitch: number
}

export interface StreetState {
  phase: Phase
  selectedId: number | null
  hoveredId: number | null
  indexOpen: boolean
  /** city map / teleport overlay */
  mapOpen: boolean
  uiHidden: boolean
  soundOn: boolean
  /** true while the canvas owns the pointer for 3D mouse-look */
  pointerLocked: boolean

  /** 17 handcrafted street-front buildings */
  devs: Developer[]
  /** full 95k-row generated city model (compact typed arrays) */
  city: CityModel | null
  meta: SnapshotMeta | null
  ready: boolean
  loadLabel: string
  loadProgress: number

  /** incremented to ask the camera rig to jump back to the street entrance */
  resetToken: number
  /** incremented when the visitor skips the intro */
  skipIntroToken: number
  /** latest teleport request; CameraRig snaps to it whenever the token changes */
  teleportToken: number
  teleport: TeleportTarget | null

  tourStep: number
  tourTotal: number
  tourCaption: string
  tourDuration: number

  setLoading: (label: string, progress: number) => void
  setData: (data: StreetData) => void
  setReady: () => void
  enterStreet: () => void
  finishIntro: () => void
  skipIntro: () => void
  inspect: (id: number) => void
  closeInspect: () => void
  startTour: () => void
  stopTour: () => void
  resetWalk: () => void
  /** close any overlay and warp the walker to (x, z) looking along yaw / pitch */
  teleportTo: (x: number, z: number, yaw?: number, pitch?: number) => void
  setTourStep: (step: number, caption: string, total: number, duration: number) => void
  setHovered: (id: number | null) => void
  setPointerLocked: (locked: boolean) => void
  setIndexOpen: (open: boolean) => void
  setMapOpen: (open: boolean) => void
  toggleUi: () => void
  setUiHidden: (hidden: boolean) => void
  toggleSound: () => void
}

export const useStreet = create<StreetState>()((set, get) => ({
  phase: 'landing',
  selectedId: null,
  hoveredId: null,
  indexOpen: false,
  mapOpen: false,
  uiHidden: false,
  soundOn: false,
  pointerLocked: false,

  devs: [],
  city: null,
  meta: null,
  ready: false,
  loadLabel: '准备街道',
  loadProgress: 0.04,

  resetToken: 0,
  skipIntroToken: 0,
  teleportToken: 0,
  teleport: null,

  tourStep: 0,
  tourTotal: 6,
  tourCaption: '',
  tourDuration: 9,

  setLoading: (label, progress) => set({ loadLabel: label, loadProgress: progress }),
  setData: (data) => set({ devs: data.devs, city: data.city, meta: data.meta }),
  setReady: () => set({ ready: true, loadProgress: 1 }),

  enterStreet: () => {
    if (get().phase === 'landing') set({ phase: 'intro', indexOpen: false })
  },

  finishIntro: () => {
    if (get().phase === 'intro') set({ phase: 'free' })
  },

  skipIntro: () => {
    if (get().phase !== 'intro') return
    set((s) => ({ phase: 'free', skipIntroToken: s.skipIntroToken + 1 }))
  },

  inspect: (id) => {
    const { devs, city, phase } = get()
    if (phase !== 'free' && phase !== 'inspect' && phase !== 'tour') return
    if (!resolveDeveloper(id, city, devs)) return
    set({ phase: 'inspect', selectedId: id, indexOpen: false, mapOpen: false, hoveredId: null })
  },

  closeInspect: () => {
    if (get().phase === 'inspect') set({ phase: 'free', selectedId: null, hoveredId: null })
  },

  startTour: () => {
    const { phase } = get()
    if (phase !== 'free' && phase !== 'inspect') return
    set({
      phase: 'tour',
      selectedId: null,
      hoveredId: null,
      indexOpen: false,
      mapOpen: false,
      tourStep: 0,
      tourCaption: '',
    })
  },

  stopTour: () => {
    if (get().phase === 'tour') set({ phase: 'free', selectedId: null, hoveredId: null })
  },

  resetWalk: () => {
    const { phase } = get()
    if (phase !== 'free' && phase !== 'inspect' && phase !== 'tour') return
    set((s) => ({
      phase: 'free',
      selectedId: null,
      hoveredId: null,
      indexOpen: false,
      mapOpen: false,
      resetToken: s.resetToken + 1,
    }))
  },

  teleportTo: (x, z, yaw = 0, pitch = 0) => {
    const s = get()
    if (s.phase === 'landing' || s.phase === 'intro') return
    // Never drop the walker inside a tower, a parked car or outside the roam bounds:
    // push the landing point out of every overlap and settle on the nearest free spot.
    let px = Math.max(-CITY_BOUND_X + 0.5, Math.min(CITY_BOUND_X - 0.5, x))
    let pz = Math.max(-CITY_BOUND_Z + 0.5, Math.min(CITY_BOUND_Z - 0.5, z))
    const out = { x: px, z: pz }
    const radius = WALKER_RADIUS + 0.08
    for (let pass = 0; pass < 5; pass += 1) {
      resolveWalkCollision(s.city, s.devs, px, pz, radius, out)
      const moved = Math.abs(out.x - px) > 1e-3 || Math.abs(out.z - pz) > 1e-3
      px = out.x
      pz = out.z
      if (!moved) break
    }
    const token = s.teleportToken + 1
    set({
      phase: 'free',
      selectedId: null,
      hoveredId: null,
      indexOpen: false,
      mapOpen: false,
      teleportToken: token,
      teleport: { token, x: px, z: pz, yaw, pitch },
    })
  },

  setTourStep: (step, caption, total, duration) => {
    const s = get()
    if (s.tourStep === step && s.tourCaption === caption && s.tourTotal === total && s.tourDuration === duration) return
    set({ tourStep: step, tourCaption: caption, tourTotal: total, tourDuration: duration })
  },

  setHovered: (id) => {
    if (get().hoveredId !== id) set({ hoveredId: id })
  },

  setPointerLocked: (locked) => {
    if (get().pointerLocked !== locked) set({ pointerLocked: locked })
  },

  setIndexOpen: (open) => {
    if (get().phase === 'landing' || get().phase === 'intro') return
    set((s) => ({ indexOpen: open, mapOpen: open ? false : s.mapOpen, hoveredId: null }))
  },

  setMapOpen: (open) => {
    const { phase } = get()
    if (phase === 'landing' || phase === 'intro') return
    set({ mapOpen: open, indexOpen: false, hoveredId: null })
  },

  toggleUi: () => set((s) => ({ uiHidden: !s.uiHidden, indexOpen: false, mapOpen: false })),
  setUiHidden: (hidden) => set((s) => ({ uiHidden: hidden, mapOpen: hidden ? false : s.mapOpen })),
  toggleSound: () => set((s) => ({ soundOn: !s.soundOn })),
}))
