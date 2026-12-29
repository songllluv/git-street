import { create } from 'zustand'
import type { CityModel, Developer, Phase, SnapshotMeta, StreetData } from '../types'
import { resolveDeveloper } from '../data/snapshot'

export interface StreetState {
  phase: Phase
  selectedId: number | null
  hoveredId: number | null
  indexOpen: boolean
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
  setTourStep: (step: number, caption: string, total: number, duration: number) => void
  setHovered: (id: number | null) => void
  setPointerLocked: (locked: boolean) => void
  setIndexOpen: (open: boolean) => void
  toggleUi: () => void
  setUiHidden: (hidden: boolean) => void
  toggleSound: () => void
}

export const useStreet = create<StreetState>()((set, get) => ({
  phase: 'landing',
  selectedId: null,
  hoveredId: null,
  indexOpen: false,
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
    set({ phase: 'inspect', selectedId: id, indexOpen: false, hoveredId: null })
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
      resetToken: s.resetToken + 1,
    }))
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
    if (get().pointerLocked !== locked) set({ pointerLocked: locked, ...(locked ? {} : {}) })
  },

  setIndexOpen: (open) => {
    if (get().phase === 'landing' || get().phase === 'intro') return
    set({ indexOpen: open, hoveredId: null })
  },

  toggleUi: () => set((s) => ({ uiHidden: !s.uiHidden, indexOpen: false })),
  setUiHidden: (hidden) => set({ uiHidden: hidden }),
  toggleSound: () => set((s) => ({ soundOn: !s.soundOn })),
}))
