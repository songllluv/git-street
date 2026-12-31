import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { useStreet } from '../lib/store'
import { formatCompact, formatInt } from '../lib/format'
import {
  MAP_POIS,
  drawMapOverlay,
  heroTeleportPose,
  paintStaticCity,
  pickMapHover,
  poseForMapClick,
  type MapHover,
  type MapPoi,
} from '../lib/cityMap'
import type { Developer } from '../types'
import { Icon } from './Icons'

/**
 * Night City Grid: a top-down map of the walkable city with click-to-teleport.
 *
 * The static layer (blocks, generated towers in accent colours, curated heroes,
 * landmark, boulevard, POIs, compass) is pre-rendered to an offscreen canvas;
 * each animation frame blits it and draws the live player marker + hover
 * reticle. Walking never re-renders this component because the player pose is
 * read from the non-reactive `playerPose` object in CameraRig.
 */
export function CityMap() {
  const mapOpen = useStreet((s) => s.mapOpen)
  const phase = useStreet((s) => s.phase)
  const devs = useStreet((s) => s.devs)
  const city = useStreet((s) => s.city)
  const setMapOpen = useStreet((s) => s.setMapOpen)

  const open = mapOpen && phase !== 'landing' && phase !== 'intro'

  const [size, setSize] = useState(0)
  const [hover, setHover] = useState<MapHover | null>(null)
  const [hoverHero, setHoverHero] = useState<number | null>(null)
  const fitRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const sizeRef = useRef(0)
  sizeRef.current = size
  const hoverRef = useRef<MapHover | null>(null)
  const hoverHeroRef = useRef<number | null>(null)
  hoverHeroRef.current = hoverHero

  // Fit the square map to whatever space the stage offers.
  useEffect(() => {
    if (!open) return
    const fit = fitRef.current
    if (!fit) return
    const measure = () => {
      const rect = fit.getBoundingClientRect()
      const next = Math.max(180, Math.floor(Math.min(rect.width, rect.height)))
      setSize((prev) => (prev === next ? prev : next))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(fit)
    return () => observer.disconnect()
  }, [open])

  // Reset transient hover state whenever the map closes.
  useEffect(() => {
    if (open) return
    hoverRef.current = null
    setHover(null)
    setHoverHero(null)
  }, [open])

  // Cache the static city once per open / resize; animate the overlay per frame.
  useEffect(() => {
    if (!open || size <= 0) return
    const canvas = canvasRef.current
    if (!canvas) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const staticCanvas = document.createElement('canvas')
    paintStaticCity(staticCanvas, size, dpr, devs, city)
    canvas.width = Math.round(size * dpr)
    canvas.height = Math.round(size * dpr)
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    let raf = 0
    const draw = (time: number) => {
      raf = requestAnimationFrame(draw)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, size, size)
      ctx.drawImage(staticCanvas, 0, 0, size, size)
      drawMapOverlay(ctx, size, hoverRef.current, hoverHeroRef.current, devs, time)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [open, size, devs, city])

  const eventToHover = useCallback(
    (e: ReactPointerEvent<HTMLCanvasElement> | ReactMouseEvent<HTMLCanvasElement>): MapHover | null => {
      const canvas = canvasRef.current
      const s = sizeRef.current
      if (!canvas || s <= 0) return null
      const rect = canvas.getBoundingClientRect()
      const px = ((e.clientX - rect.left) / rect.width) * s
      const py = ((e.clientY - rect.top) / rect.height) * s
      if (px < 0 || py < 0 || px > s || py > s) return null
      return pickMapHover(px, py, s, useStreet.getState().devs)
    },
    [],
  )

  const onPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const next = eventToHover(e)
    const prev = hoverRef.current
    const same =
      next === prev ||
      (!!next &&
        !!prev &&
        Math.abs(next.px - prev.px) < 0.5 &&
        Math.abs(next.py - prev.py) < 0.5 &&
        next.heroId === prev.heroId &&
        next.poiId === prev.poiId)
    hoverRef.current = next
    if (!same) setHover(next)
  }

  const onPointerLeave = () => {
    hoverRef.current = null
    setHover(null)
  }

  const onCanvasClick = (e: ReactMouseEvent<HTMLCanvasElement>) => {
    const hit = eventToHover(e)
    if (!hit) return
    const store = useStreet.getState()
    if (hit.heroId !== null) {
      const dev = store.devs[hit.heroId]
      if (dev) {
        const pose = heroTeleportPose(dev)
        store.teleportTo(pose.x, pose.z, pose.yaw, pose.pitch)
      }
      return
    }
    if (hit.poiId) {
      const poi = MAP_POIS.find((p) => p.id === hit.poiId)
      if (poi) {
        store.teleportTo(poi.x, poi.z, poi.yaw, poi.pitch)
        return
      }
    }
    const pose = poseForMapClick(hit.worldX, hit.worldZ)
    store.teleportTo(hit.worldX, hit.worldZ, pose.yaw, pose.pitch)
  }

  const goPoi = (poi: MapPoi) => {
    useStreet.getState().teleportTo(poi.x, poi.z, poi.yaw, poi.pitch)
  }

  const goHero = (dev: Developer) => {
    const pose = heroTeleportPose(dev)
    useStreet.getState().teleportTo(pose.x, pose.z, pose.yaw, pose.pitch)
  }

  const openDossier = (dev: Developer) => {
    useStreet.getState().inspect(dev.id)
  }

  if (!open) return null

  const hoverHeroId = hover?.heroId ?? hoverHero
  const readoutHero = hoverHeroId !== null ? devs[hoverHeroId] : undefined
  const readoutPoi = hover?.poiId ? MAP_POIS.find((p) => p.id === hover.poiId) : undefined
  const totalBuildings = city?.total ?? devs.length
  const generatedCount = city?.generatedCount ?? 0

  return (
    <>
      <div className="map-backdrop" onClick={() => setMapOpen(false)} aria-hidden="true" />
      <section className="city-map-panel" role="dialog" aria-modal="true" aria-label="夜城地图与传送">
        <header className="map-head">
          <div className="map-head-main">
            <p className="index-kicker">
              <span className="index-kicker-dot" />
              NIGHT CITY GRID // {formatInt(totalBuildings)} BUILDINGS
            </p>
            <h2 className="index-title map-title">夜城地图</h2>
            <p className="index-lead">
              可步行路网一览：点击地图任意位置、路口标记或右侧楼宇，立刻传送到那里。绿色箭头是当前位置与朝向。
            </p>
          </div>
          <button
            type="button"
            className="icon-btn index-close"
            onClick={() => setMapOpen(false)}
            aria-label="关闭地图 (Esc)"
            title="关闭 (Esc / Tab)"
          >
            <Icon name="close" />
          </button>
        </header>

        <div className="map-body">
          <div className="map-stage">
            <div className="map-fit" ref={fitRef}>
              <div
                className="map-canvas-wrap"
                style={size > 0 ? { width: size, height: size } : undefined}
              >
                <canvas
                  ref={canvasRef}
                  className="map-canvas"
                  style={size > 0 ? { width: size, height: size } : undefined}
                  onPointerMove={onPointerMove}
                  onPointerLeave={onPointerLeave}
                  onClick={onCanvasClick}
                  role="img"
                  aria-label="夜城俯视地图：点击任意位置传送到那里；点击楼宇或路口标记会传到对应地点。"
                />
                {hover && (
                  <div className="map-readout" role="status">
                    <Icon name="pin" size={13} />
                    {readoutHero ? (
                      <span>
                        传送到 <strong>@{readoutHero.login}</strong> 楼前
                      </span>
                    ) : readoutPoi ? (
                      <span>
                        传送到 <strong>{readoutPoi.label}</strong>
                      </span>
                    ) : (
                      <span>
                        传送到{' '}
                        <strong>
                          X {Math.round(hover.worldX)} · Z {Math.round(hover.worldZ)}
                        </strong>
                      </span>
                    )}
                    <em>左键传送</em>
                  </div>
                )}
              </div>
            </div>
          </div>

          <aside className="map-side" aria-label="传送点">
            <section className="map-section">
              <h3 className="map-section-title">
                <span className="map-section-en">QUICK TRAVEL</span>
                <span>快速传送</span>
              </h3>
              <div className="map-poi-grid">
                {MAP_POIS.map((poi) => (
                  <button
                    key={poi.id}
                    type="button"
                    className="map-poi"
                    onClick={() => goPoi(poi)}
                    title={`传送到${poi.label}`}
                  >
                    <span className="map-poi-mark" aria-hidden="true" />
                    <span className="map-poi-text">
                      <strong>{poi.label}</strong>
                      <small>{poi.sub}</small>
                    </span>
                  </button>
                ))}
              </div>
            </section>

            <section className="map-section">
              <h3 className="map-section-title">
                <span className="map-section-en">STREET FRONT</span>
                <span>街面楼宇</span>
                <em>{devs.length} 栋</em>
              </h3>
              <div className="map-heroes">
                {devs.map((dev) => (
                  <div
                    key={dev.id}
                    className={`map-hero ${hoverHero === dev.id ? 'is-hot' : ''}`}
                    style={{ '--accent': dev.accent } as CSSProperties}
                    onMouseEnter={() => setHoverHero(dev.id)}
                    onMouseLeave={() => setHoverHero((h) => (h === dev.id ? null : h))}
                  >
                    <button
                      type="button"
                      className="map-hero-go"
                      onClick={() => goHero(dev)}
                      title={`传送到 @${dev.login} 楼前`}
                    >
                      <span className="map-hero-num">{String(dev.number).padStart(2, '0')}</span>
                      <span className="map-hero-main">
                        <span className="map-hero-login">@{dev.login}</span>
                        <span className="map-hero-meta">
                          {dev.landmark ? 'Git City 总店' : dev.language} · {formatCompact(dev.stars)} ★
                        </span>
                      </span>
                      <Icon name="pin" size={13} />
                    </button>
                    <button
                      type="button"
                      className="map-hero-info"
                      onClick={() => openDossier(dev)}
                      title={`查看 @${dev.login} 的楼宇档案`}
                      aria-label={`查看 @${dev.login} 的楼宇档案`}
                    >
                      <Icon name="arrow" size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </section>

            <div className="map-legend" aria-label="图例">
              <span>
                <i className="map-legend-dot is-player" /> 当前位置
              </span>
              <span>
                <i className="map-legend-dot is-hero" /> 街面楼宇
              </span>
              <span>
                <i className="map-legend-dot is-poi" /> 传送点
              </span>
              <span>
                <i className="map-legend-dot is-gen" /> 生成楼宇
              </span>
              {generatedCount > 0 && (
                <span className="map-legend-note">
                  可步行范围 ±640 m · 当前快照生成 {formatInt(generatedCount)} 栋
                </span>
              )}
            </div>
          </aside>
        </div>

        <footer className="map-foot">
          <span className="map-foot-keys">
            <kbd>Tab</kbd> 开关地图
          </span>
          <span className="map-foot-keys">
            <kbd>Esc</kbd> 关闭
          </span>
          <span className="map-foot-tip">落在楼体或车辆上会自动滑到最近的可站立点。</span>
        </footer>
      </section>
    </>
  )
}
