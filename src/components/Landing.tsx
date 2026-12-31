import type { CSSProperties } from 'react'
import { useStreet } from '../lib/store'
import { formatDate, formatInt } from '../lib/format'
import { Brand } from './Brand'
import { Icon } from './Icons'

export function Landing() {
  const phase = useStreet((s) => s.phase)
  const ready = useStreet((s) => s.ready)
  const meta = useStreet((s) => s.meta)
  const devs = useStreet((s) => s.devs)
  const city = useStreet((s) => s.city)
  const soundOn = useStreet((s) => s.soundOn)
  const enterStreet = useStreet((s) => s.enterStreet)
  const toggleSound = useStreet((s) => s.toggleSound)

  if (phase !== 'landing') return null

  const live = meta?.source === 'live'
  const buildingCount = city?.total ?? devs.length
  const generatedCount = city?.generatedCount ?? 0
  const totalDevs = meta?.totalDevelopers ?? buildingCount
  const languages = city?.languageStats ?? []
  const generated = formatDate(meta?.generatedAt)

  return (
    <div className="landing">
      <div className="landing-shade" aria-hidden="true" />

      <header className="landing-top">
        <Brand />
        <div className="landing-top-right">
          <span className={`source-pill ${live ? 'is-live' : 'is-fallback'}`} title="数据来源：Git City 公开城市快照">
            <span className="source-dot" />
            {live ? 'LIVE SNAPSHOT' : 'OFFLINE SNAPSHOT'}
          </span>
          <button
            type="button"
            className={`icon-btn ${soundOn ? 'is-active' : ''}`}
            onClick={toggleSound}
            aria-pressed={soundOn}
            aria-label={soundOn ? '关闭环境音' : '开启环境音'}
            title={soundOn ? '关闭环境音 (M)' : '开启环境音 (M)'}
          >
            <Icon name={soundOn ? 'sound' : 'mute'} />
          </button>
        </div>
      </header>

      <main className="hero">
        <p className="hero-kicker">
          <span className="hero-kicker-line" />
          OPEN SOURCE AFTER DARK · 赛博夜街
        </p>

        <h1 className="hero-title" aria-label="Neon Git Street 开源夜街">
          <span className="hero-title-line">NEON GIT</span>
          <span className="hero-title-line hero-title-accent">
            STREET
            <span className="hero-title-cursor" aria-hidden="true" />
          </span>
        </h1>

        <div className="hero-cn">
          <span className="hero-cn-bar" aria-hidden="true" />
          <span className="hero-cn-text">开源夜街</span>
          <span className="hero-cn-sub">VOL. 01 / 2026</span>
        </div>

        <p className="hero-lead">
          {generatedCount > 0
            ? `把 Git City 的公开城市快照，铺成一座可以走进去的夜街。横平竖直的曼哈顿式路网连通大道、横街与楼间小巷，${devs.length} 栋手工霓虹楼宇守住街面，其余 ${formatInt(generatedCount)} 位开发者按星标与贡献动态生成整座城市——星标是楼高，仓库是面宽，主语言灯牌与图标点亮街角。`
            : `把 Git City 的公开城市快照，铺成一座可以走进去的夜街。横平竖直的曼哈顿式路网连通大道、横街与楼间小巷，${devs.length} 位开发者化作霓虹楼宇，星标是楼高，仓库是面宽，主语言灯牌与图标点亮街角——从街口一路走到 Git City 总店。`}
        </p>

        <div className="hero-stats" aria-label="夜街数据概览">
          <div className="hero-stat">
            <span className="hero-stat-num">{formatInt(buildingCount)}</span>
            <span className="hero-stat-label">栋霓虹楼宇</span>
          </div>
          <div className="hero-stat">
            <span className="hero-stat-num">{formatInt(totalDevs)}</span>
            <span className="hero-stat-label">位开发者快照</span>
          </div>
          <div className="hero-stat">
            <span className="hero-stat-num">{languages.length}</span>
            <span className="hero-stat-label">种主语言灯牌</span>
          </div>
          <div className="hero-stat">
            <span className="hero-stat-num hero-stat-live">
              <span className={`source-dot ${live ? '' : 'is-amber'}`} />
              {live ? 'LIVE' : 'CACHE'}
            </span>
            <span className="hero-stat-label">{live ? '直连公开快照' : '离线回退数据'}</span>
          </div>
        </div>

        <div className="hero-actions">
          <button type="button" className="hero-cta" onClick={enterStreet} disabled={!ready}>
            <span className="hero-cta-label">走进夜街</span>
            <span className="hero-cta-en">ENTER THE STREET</span>
            <Icon name="arrow" size={22} />
          </button>
          <div className="hero-enter-hint">
            <kbd>Enter</kbd>
            <span>或点击按钮开始</span>
          </div>
        </div>

        <ul className="hero-controls" aria-label="进入后的操作方式">
          <li>
            <Icon name="walk" size={16} />
            <span>WASD 漫步</span>
          </li>
          <li>
            <Icon name="drag" size={16} />
            <span>鼠标环视 · 点击锁定</span>
          </li>
          <li>
            <Icon name="up" size={16} />
            <span>Shift 疾跑</span>
          </li>
          <li>
            <Icon name="click" size={16} />
            <span>点击楼栋看档案</span>
          </li>
        </ul>
      </main>

      <aside className="landing-card" aria-label="快照信息">
        <div className="landing-card-head">
          <span>SNAPSHOT // CITY-V2</span>
          <span className={`landing-card-badge ${live ? 'is-live' : 'is-fallback'}`}>{live ? 'LIVE' : 'FALLBACK'}</span>
        </div>
        <dl className="landing-card-rows">
          <div>
            <dt>DATA SOURCE</dt>
            <dd>Git City 公开存储桶</dd>
          </div>
          <div>
            <dt>DEVELOPERS</dt>
            <dd>{formatInt(totalDevs)}</dd>
          </div>
          <div>
            <dt>BUILDINGS</dt>
            <dd>{formatInt(buildingCount)}</dd>
          </div>
          <div>
            <dt>GENERATED</dt>
            <dd>{generated}</dd>
          </div>
          <div>
            <dt>ACCESS</dt>
            <dd>无需登录 · 0 API 配额</dd>
          </div>
        </dl>
        <div className="landing-card-langs">
          {languages.slice(0, 10).map((stat) => (
            <span key={stat.language} className="lang-chip" style={{ '--chip': stat.accent } as CSSProperties}>
              {stat.language}
            </span>
          ))}
          {languages.length > 10 && <span className="lang-chip lang-chip-more">+{languages.length - 10}</span>}
        </div>
        <p className="landing-card-note">数据来自 Git City 公开快照，仅包含开发者级指标，不含仓库名称或 README。</p>
      </aside>

      <div className="landing-rail" aria-hidden="true">
        <span>EST. 2026</span>
        <span className="landing-rail-line" />
        <span>WALK · LOOK · CLICK</span>
      </div>
    </div>
  )
}
