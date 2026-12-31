import { useEffect } from 'react'
import { fetchStreetData } from './data/snapshot'
import { useStreet } from './lib/store'
import { ambientAudio } from './lib/audio'
import { StreetScene } from './scene/Scene'
import { LoadingScreen } from './components/LoadingScreen'
import { Landing } from './components/Landing'
import { Hud } from './components/Hud'
import { InfoPanel } from './components/InfoPanel'
import { IndexDrawer } from './components/IndexDrawer'
import { CityMap } from './components/CityMap'
import { TourBar } from './components/TourBar'

export default function App() {
  const ready = useStreet((s) => s.ready)
  const phase = useStreet((s) => s.phase)
  const devs = useStreet((s) => s.devs)
  const uiHidden = useStreet((s) => s.uiHidden)
  const soundOn = useStreet((s) => s.soundOn)

  // Load Git City's public snapshot once: 17 curated street heroes + the full generated city.
  useEffect(() => {
    let cancelled = false
    fetchStreetData({
      onStep: (label, progress) => {
        if (!cancelled) useStreet.getState().setLoading(label, progress)
      },
    })
      .then((data) => {
        if (cancelled) return
        const store = useStreet.getState()
        store.setData(data)
        // ?skip=1 jumps straight to street level (handy for demos and screenshots)
        const skip = new URLSearchParams(window.location.search).get('skip') === '1'
        if (skip) {
          useStreet.setState({ phase: 'free', ready: true, loadProgress: 1 })
        } else {
          store.setReady()
        }
      })
      .catch((error) => {
        // fetchStreetData already falls back to bundled rows; this is a last resort.
        console.error('[Git Street] Could not start the street.', error)
        useStreet.setState({ ready: true, loadProgress: 1 })
      })
    return () => {
      cancelled = true
    }
  }, [])

  // Generative ambience follows the sound toggle (which is always a user click).
  useEffect(() => {
    if (soundOn) void ambientAudio.start()
    else ambientAudio.stop()
  }, [soundOn])

  useEffect(() => () => ambientAudio.stop(), [])

  // Global keyboard shortcuts.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
      const target = e.target as HTMLElement | null
      const tag = target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || target?.isContentEditable) return

      const s = useStreet.getState()

      if (e.code === 'Escape') {
        if (s.uiHidden) {
          s.setUiHidden(false)
          return
        }
        if (s.mapOpen) {
          s.setMapOpen(false)
          return
        }
        if (s.indexOpen) {
          s.setIndexOpen(false)
          return
        }
        if (s.phase === 'inspect') {
          s.closeInspect()
          return
        }
        if (s.phase === 'tour') {
          s.stopTour()
          return
        }
        if (s.phase === 'intro') {
          s.skipIntro()
        }
        return
      }

      if (s.phase === 'landing') {
        if ((e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') && s.ready) {
          e.preventDefault()
          s.enterStreet()
        }
        return
      }

      if (s.phase === 'intro') {
        if (e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter') {
          e.preventDefault()
          s.skipIntro()
        }
        return
      }

      if (e.code === 'KeyH') {
        e.preventDefault()
        s.toggleUi()
        return
      }

      if (s.uiHidden) return

      // While the map is open, only Tab (close) and the Esc / H handlers above apply.
      if (s.mapOpen) {
        if (e.code === 'Tab') {
          e.preventDefault()
          s.setMapOpen(false)
        }
        return
      }

      if (e.code === 'Tab') {
        e.preventDefault()
        s.setMapOpen(true)
        return
      }

      if (e.code === 'Space') {
        e.preventDefault()
        if (s.phase === 'free') s.startTour()
        else if (s.phase === 'tour') s.stopTour()
        else if (s.phase === 'inspect') s.closeInspect()
        return
      }

      if (e.code === 'KeyI') {
        e.preventDefault()
        s.setIndexOpen(!s.indexOpen)
        return
      }

      if (e.code === 'KeyT') {
        if (s.phase === 'tour') s.stopTour()
        else s.startTour()
        return
      }

      if (e.code === 'KeyR') {
        s.resetWalk()
        return
      }

      if (e.code === 'KeyM') {
        s.toggleSound()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <div className={`app ${uiHidden ? 'is-ui-hidden' : ''}`} data-phase={phase}>
      <div className="scene-layer">{devs.length > 0 && <StreetScene devs={devs} />}</div>
      <div className="crt-overlay" aria-hidden="true" />

      {!ready && <LoadingScreen />}
      {ready && <Landing />}
      {ready && <Hud />}
      {ready && <InfoPanel />}
      {ready && <IndexDrawer />}
      {ready && <CityMap />}
      {ready && <TourBar />}
    </div>
  )
}
