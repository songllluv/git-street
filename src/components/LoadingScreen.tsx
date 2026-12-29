import { useStreet } from '../lib/store'
import { clamp } from '../lib/random'
import { BrandGlyph } from './Brand'

export function LoadingScreen() {
  const label = useStreet((s) => s.loadLabel)
  const progress = useStreet((s) => s.loadProgress)
  const shown = clamp(progress, 0.035, 1)
  const pct = Math.round(shown * 100)

  return (
    <div className="loading-screen" role="status" aria-live="polite">
      <div className="loading-grid" aria-hidden="true" />
      <div className="loading-scan" aria-hidden="true" />
      <div className="loading-inner">
        <div className="loading-mark">
          <BrandGlyph size={66} />
          <span className="loading-ring" aria-hidden="true" />
        </div>
        <p className="loading-kicker">GIT CITY PUBLIC SNAPSHOT</p>
        <h1 className="loading-title">NEON GIT STREET</h1>
        <p className="loading-cn">开源夜街</p>

        <div className="loading-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
          <span className="loading-bar-fill" style={{ transform: `scaleX(${shown})` }} />
        </div>
        <div className="loading-meta">
          <span className="loading-label">{label}</span>
          <span className="loading-pct">{String(pct).padStart(2, '0')}%</span>
        </div>
        <p className="loading-note">正在读取 Git City 公开城市快照并动态生成全城楼宇 · 无需登录，也无需 API 密钥</p>
      </div>
      <div className="loading-corner loading-corner-tl" aria-hidden="true" />
      <div className="loading-corner loading-corner-br" aria-hidden="true" />
    </div>
  )
}
