import { useEffect, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { useStreet } from '../lib/store'
import { useResolvedDeveloper } from '../lib/resolve'
import { setTouchForward, setTouchStrafe } from '../lib/controls'
import { formatInt } from '../lib/format'
import { Brand } from './Brand'
import { Icon, type IconName } from './Icons'

function TouchPad() {
  useEffect(
    () => () => {
      setTouchForward(0)
      setTouchStrafe(0)
    },
    [],
  )

  const hold = (setter: (value: number) => void, value: number) => ({
    onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => {
      e.preventDefault()
      try {
        e.currentTarget.setPointerCapture(e.pointerId)
      } catch {
        /* ignore */
      }
      setter(value)
    },
    onPointerUp: () => setter(0),
    onPointerCancel: () => setter(0),
    onLostPointerCapture: () => setter(0),
    onContextMenu: (e: ReactMouseEvent) => e.preventDefault(),
  })

  return (
    <div className="touch-pad" aria-label="触屏移动">
      <button type="button" className="tp-btn tp-up" aria-label="向前走" {...hold(setTouchForward, 1)}>
        <Icon name="up" />
      </button>
      <button type="button" className="tp-btn tp-left" aria-label="向左平移" {...hold(setTouchStrafe, -1)}>
        <Icon name="left" />
      </button>
      <span className="tp-center" aria-hidden="true">
        <Icon name="walk" size={16} />
      </span>
      <button type="button" className="tp-btn tp-right" aria-label="向右平移" {...hold(setTouchStrafe, 1)}>
        <Icon name="right" />
      </button>
      <button type="button" className="tp-btn tp-down" aria-label="向后退" {...hold(setTouchForward, -1)}>
        <Icon name="down" />
      </button>
    </div>
  )
}

interface TopButton {
  key: string
  icon: IconName
  label: string
  kbd: string
  onClick: () => void
  active?: boolean
  pressed?: boolean
  title: string
}

export function Hud() {
  const phase = useStreet((s) => s.phase)
  const uiHidden = useStreet((s) => s.uiHidden)
  const indexOpen = useStreet((s) => s.indexOpen)
  const mapOpen = useStreet((s) => s.mapOpen)
  const pointerLocked = useStreet((s) => s.pointerLocked)
  const soundOn = useStreet((s) => s.soundOn)
  const hoveredId = useStreet((s) => s.hoveredId)
  const selectedId = useStreet((s) => s.selectedId)
  const devs = useStreet((s) => s.devs)
  const city = useStreet((s) => s.city)
  const skipIntro = useStreet((s) => s.skipIntro)
  const setIndexOpen = useStreet((s) => s.setIndexOpen)
  const setMapOpen = useStreet((s) => s.setMapOpen)
  const startTour = useStreet((s) => s.startTour)
  const stopTour = useStreet((s) => s.stopTour)
  const resetWalk = useStreet((s) => s.resetWalk)
  const toggleUi = useStreet((s) => s.toggleUi)
  const setUiHidden = useStreet((s) => s.setUiHidden)
  const toggleSound = useStreet((s) => s.toggleSound)

  const hoveredDev = useResolvedDeveloper(hoveredId)
  const selectedDev = useResolvedDeveloper(selectedId)
  const totalBuildings = city?.total ?? devs.length

  if (phase === 'landing') return null

  if (phase === 'intro') {
    return (
      <div className="intro-hud">
        <div className="intro-caption">
          <span className="intro-caption-line" />
          <span>正在降落 · DESCENDING TO STREET LEVEL</span>
        </div>
        <button type="button" className="skip-btn" onClick={skipIntro}>
          <span>跳过开场</span>
          <kbd>Space</kbd>
          <Icon name="skip" size={16} />
        </button>
      </div>
    )
  }

  if (uiHidden) {
    return (
      <button type="button" className="restore-ui" onClick={() => setUiHidden(false)}>
        <Icon name="eye" size={17} />
        <span>显示界面</span>
        <kbd>H</kbd>
      </button>
    )
  }

  const handleTour = () => {
    if (phase === 'tour') {
      stopTour()
      return
    }
    startTour()
  }

  const handleIndex = () => {
    setIndexOpen(!indexOpen)
  }

  const handleMap = () => {
    setMapOpen(!mapOpen)
  }

  const modeLabel =
    phase === 'free'
      ? '自由漫步 · FREE WALK'
      : phase === 'inspect'
        ? `楼栋特写 · @${selectedDev?.login ?? '—'}`
        : '自动巡游 · AUTO TOUR'
  const modeIcon: IconName = phase === 'free' ? 'walk' : phase === 'inspect' ? 'pin' : 'play'

  const buttons: TopButton[] = [
    {
      key: 'map',
      icon: 'map',
      label: '地图',
      kbd: 'Tab',
      onClick: handleMap,
      active: mapOpen,
      pressed: mapOpen,
      title: '打开或关闭夜城地图与传送 (Tab)',
    },
    {
      key: 'index',
      icon: 'index',
      label: '楼栋索引',
      kbd: 'I',
      onClick: handleIndex,
      active: indexOpen,
      pressed: indexOpen,
      title: '打开或关闭楼栋索引 (I)',
    },
    {
      key: 'tour',
      icon: phase === 'tour' ? 'stop' : 'play',
      label: phase === 'tour' ? '停止巡游' : '自动巡游',
      kbd: 'T',
      onClick: handleTour,
      active: phase === 'tour',
      pressed: phase === 'tour',
      title: phase === 'tour' ? '退出自动巡游 (Esc)' : '沿着夜街自动巡游 (T)',
    },
    {
      key: 'sound',
      icon: soundOn ? 'sound' : 'mute',
      label: soundOn ? '音效开' : '音效关',
      kbd: 'M',
      onClick: toggleSound,
      active: soundOn,
      pressed: soundOn,
      title: soundOn ? '关闭环境音 (M)' : '开启环境音 (M)',
    },
    {
      key: 'reset',
      icon: 'reset',
      label: '回到街口',
      kbd: 'R',
      onClick: resetWalk,
      title: '回到街口并退出当前模式 (R)',
    },
    {
      key: 'hide',
      icon: 'eyeOff',
      label: '隐藏界面',
      kbd: 'H',
      onClick: toggleUi,
      title: '隐藏全部界面，方便录屏 (H)',
    },
  ]

  return (
    <>
      <header className="topbar">
        <button type="button" className="brand-button" onClick={resetWalk} title="回到夜街入口">
          <Brand subtitle="开源夜街" />
        </button>

        <div className="topbar-mode" aria-live="polite">
          <Icon name={modeIcon} size={15} />
          <span>{modeLabel}</span>
        </div>

        <nav className="topbar-actions" aria-label="夜街控制">
          {buttons.map((btn) => (
            <button
              key={btn.key}
              type="button"
              className={`top-btn ${btn.active ? 'is-active' : ''}`}
              onClick={btn.onClick}
              title={btn.title}
              aria-label={btn.title}
              aria-pressed={btn.pressed}
            >
              <Icon name={btn.icon} size={17} />
              <span className="top-btn-label">{btn.label}</span>
              <kbd>{btn.kbd}</kbd>
            </button>
          ))}
        </nav>
      </header>

      {phase === 'free' && hoveredDev && !indexOpen && (
        <div className="hover-card" role="status" aria-hidden="true">
          <span className={`hover-card-num ${hoveredDev.kind === 'generated' || hoveredDev.number >= 100 ? 'is-wide' : ''}`}>
            {String(hoveredDev.number).padStart(hoveredDev.kind === 'generated' || hoveredDev.number >= 100 ? 5 : 2, '0')}
          </span>
          <span className="hover-card-body">
            <strong>@{hoveredDev.login}</strong>
            <span>
              {hoveredDev.name} · {hoveredDev.language} · {formatInt(hoveredDev.stars)} ★
            </span>
          </span>
          <span className="hover-card-cta">
            点击查看 <Icon name="click" size={15} />
          </span>
        </div>
      )}

      {phase === 'free' && (
        <>
          <div className={`crosshair ${pointerLocked ? 'is-visible' : ''}`} aria-hidden="true" />
          {!pointerLocked && !indexOpen && !hoveredDev && (
            <div className="lock-hint">
              <Icon name="click" size={14} />
              <span>点击画面锁定鼠标 · 鼠标环视</span>
              <kbd>Esc</kbd>
              <span>释放</span>
            </div>
          )}
          <TouchPad />
          <div className="dock">
            <div className="dock-hints" aria-label="操作提示">
              <div className="dock-hint">
                <span className="dock-keys">
                  <kbd>W</kbd>
                  <kbd>A</kbd>
                  <kbd>S</kbd>
                  <kbd>D</kbd>
                </span>
                <span>移动</span>
              </div>
              <div className="dock-hint">
                <kbd>Shift</kbd>
                <span>疾跑</span>
              </div>
              <div className="dock-hint">
                <Icon name="drag" size={16} />
                <span>鼠标环视</span>
              </div>
              <div className="dock-hint">
                <Icon name="click" size={16} />
                <span>点击楼栋</span>
              </div>
            </div>
            <span className="dock-sep" aria-hidden="true" />
            <div className="dock-actions">
              <button type="button" className="dock-btn is-primary" onClick={handleTour}>
                <Icon name="play" size={15} />
                <span>自动巡游</span>
              </button>
              <button type="button" className="dock-btn" onClick={() => setMapOpen(true)} title="打开夜城地图与传送 (Tab)">
                <Icon name="map" size={16} />
                <span>地图</span>
              </button>
              <button type="button" className="dock-btn" onClick={() => setIndexOpen(true)}>
                <Icon name="index" size={16} />
                <span>{formatInt(totalBuildings)} 栋楼</span>
              </button>
            </div>
          </div>
        </>
      )}

      {phase === 'inspect' && (
        <div className="inspect-hint">
          <Icon name="drag" size={15} />
          <span>拖拽环视楼宇</span>
          <span className="inspect-hint-sep" aria-hidden="true" />
          <kbd>Esc</kbd>
          <span>返回夜街</span>
        </div>
      )}
    </>
  )
}
