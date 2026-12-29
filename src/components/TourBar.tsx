import { useStreet } from '../lib/store'
import { Icon } from './Icons'

export function TourBar() {
  const phase = useStreet((s) => s.phase)
  const uiHidden = useStreet((s) => s.uiHidden)
  const tourStep = useStreet((s) => s.tourStep)
  const tourTotal = useStreet((s) => s.tourTotal)
  const tourCaption = useStreet((s) => s.tourCaption)
  const tourDuration = useStreet((s) => s.tourDuration)
  const stopTour = useStreet((s) => s.stopTour)
  const toggleUi = useStreet((s) => s.toggleUi)

  if (phase !== 'tour' || uiHidden) return null

  const total = Math.max(1, tourTotal)
  const active = Math.min(total, Math.max(1, tourStep))
  const pad = (n: number) => String(n).padStart(2, '0')

  return (
    <>
      <div className="tour-letterbox is-top">
        <span className="tour-letterbox-tag">AUTO TOUR // 自动巡游</span>
        <button type="button" className="tour-letterbox-hide" onClick={toggleUi} title="隐藏界面 (H)">
          <Icon name="eyeOff" size={15} />
          <span>隐藏界面</span>
          <kbd>H</kbd>
        </button>
      </div>
      <div className="tour-letterbox is-bottom" aria-hidden="true" />

      <section className="tour-bar" aria-label="自动巡游">
        <div className="tour-progress" aria-hidden="true">
          {Array.from({ length: total }, (_, i) => {
            const state = i < active - 1 ? 'is-done' : i === active - 1 ? 'is-active' : ''
            return (
              <span key={i} className={`tour-seg ${state}`}>
                {i === active - 1 && (
                  <span
                    key={`${active}-${tourCaption.slice(0, 12)}`}
                    className="tour-seg-fill"
                    style={{ animationDuration: `${Math.max(1, tourDuration)}s` }}
                  />
                )}
              </span>
            )
          })}
        </div>
        <div className="tour-bar-main">
          <div className="tour-counter">
            <span className="tour-counter-label">AUTO TOUR</span>
            <span className="tour-counter-num">
              {pad(active)}
              <i>/</i>
              {pad(total)}
            </span>
          </div>
          <p className="tour-caption" aria-live="polite" key={tourCaption}>
            {tourCaption || '正在进入夜街…'}
          </p>
          <button type="button" className="tour-exit" onClick={stopTour}>
            <Icon name="stop" size={14} />
            <span>退出巡游</span>
            <kbd>Esc</kbd>
          </button>
        </div>
      </section>
    </>
  )
}
