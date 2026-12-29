import { useMemo, type CSSProperties } from 'react'
import { useStreet } from '../lib/store'
import { useResolvedDeveloper } from '../lib/resolve'
import { formatCompact, formatDate, formatInt } from '../lib/format'
import { Icon } from './Icons'

export function InfoPanel() {
  const phase = useStreet((s) => s.phase)
  const selectedId = useStreet((s) => s.selectedId)
  const devs = useStreet((s) => s.devs)
  const city = useStreet((s) => s.city)
  const meta = useStreet((s) => s.meta)
  const uiHidden = useStreet((s) => s.uiHidden)
  const closeInspect = useStreet((s) => s.closeInspect)

  const dev = useResolvedDeveloper(selectedId)

  const { maxStars, topLogin, total } = useMemo(() => {
    if (city) {
      return { maxStars: Math.max(1, city.maxStars), topLogin: city.topLogin, total: city.total }
    }
    let top = devs[0]
    for (const d of devs) if (d && d.stars > (top?.stars ?? -1)) top = d
    return { maxStars: Math.max(1, top?.stars ?? 1), topLogin: top?.login ?? '', total: devs.length }
  }, [city, devs])

  if (phase !== 'inspect' || !dev || uiHidden) return null

  const generated = dev.kind === 'generated'
  const login = encodeURIComponent(dev.login)
  const profileUrl = `https://github.com/${login}`
  const reposUrl = `https://github.com/${login}?tab=repositories`
  const meter = Math.max(0.05, Math.min(1, dev.stars / maxStars))
  const snapshotDate = formatDate(meta?.generatedAt)
  const live = meta?.source === 'live'
  const numPad = generated ? 5 : 2
  const numLabel = String(dev.number).padStart(numPad, '0')

  const blurb = dev.landmark
    ? `Git City 的作者 @${dev.login} 以 ${formatInt(dev.stars)} 颗星、${formatInt(dev.repos)} 个公开仓库和 ${formatInt(dev.contributions)} 次年度贡献，把「总店」安在街尾，替整条夜街收束视线。`
    : generated
      ? `${dev.name} 以 ${formatInt(dev.stars)} 颗星、${formatInt(dev.repos)} 个公开仓库和 ${formatInt(dev.contributions)} 次年度贡献，在${dev.sideLabel}生成第 ${formatInt(dev.number)} 栋${dev.language === 'Unknown' ? '' : ` ${dev.language} `}楼，楼高 ${dev.height.toFixed(1)} m。`
      : `${dev.name} 以 ${formatInt(dev.stars)} 颗星、${formatInt(dev.repos)} 个公开仓库和 ${formatInt(dev.contributions)} 次年度贡献，成为夜街${dev.sideLabel}的第 ${dev.slot + 1} 栋${dev.language === 'Unknown' ? '' : ` ${dev.language} `}楼。`

  const stats: Array<{ label: string; value: string; unit?: string; highlight?: boolean }> = generated
    ? [
        { label: '星标总数', value: formatInt(dev.stars), unit: '★', highlight: true },
        { label: '公开仓库', value: formatInt(dev.repos), unit: '个' },
        { label: '年度贡献', value: formatInt(dev.contributions), unit: '次' },
        { label: '累计贡献', value: formatInt(dev.contributionsTotal), unit: '次' },
        { label: '关注者', value: formatInt(dev.followers), unit: '人' },
        { label: '近一年活跃', value: formatInt(dev.activeDays), unit: '/ 365 天' },
        { label: '成就徽章', value: formatInt(dev.achievements), unit: '枚' },
        { label: '楼宇高度', value: dev.height.toFixed(1), unit: 'm' },
      ]
    : [
        { label: '星标总数', value: formatInt(dev.stars), unit: '★', highlight: true },
        { label: '公开仓库', value: formatInt(dev.repos), unit: '个' },
        { label: '年度贡献', value: formatInt(dev.contributions), unit: '次' },
        { label: '关注者', value: formatInt(dev.followers), unit: '人' },
        { label: '近一年活跃', value: formatInt(dev.activeDays), unit: '/ 365 天' },
        { label: '语言多样性', value: formatInt(dev.languageDiversity), unit: '种' },
        { label: '成就徽章', value: formatInt(dev.achievements), unit: '枚' },
        {
          label: '街道位置',
          value: dev.landmark ? '街尾' : `${dev.sideLabel}${dev.slot + 1}`,
          unit: dev.landmark ? '地标' : '号楼',
        },
      ]

  const lot = dev.nativeLot
  const hasLot = Boolean(lot && lot.w > 0 && lot.d > 0)

  return (
    <aside
      key={dev.id}
      className={`info-panel ${generated ? 'is-generated' : ''}`}
      role="dialog"
      aria-label={`@${dev.login} 的楼栋档案`}
      style={{ '--accent': dev.accent, '--accent-soft': dev.accentSoft } as CSSProperties}
    >
      <div className="info-top">
        <div className="info-eyebrow">
          <span className="info-eyebrow-dot" />
          <span>BUILDING FILE</span>
          <span className="info-eyebrow-sep">/</span>
          <span>NO. {numLabel}</span>
        </div>
        <button
          type="button"
          className="icon-btn info-close"
          onClick={closeInspect}
          aria-label="关闭楼栋档案 (Esc)"
          title="关闭 (Esc)"
        >
          <Icon name="close" />
        </button>
      </div>

      <div className="info-heading">
        <p className="info-loc">
          <Icon name="pin" size={14} />
          {dev.landmark
            ? 'LANDMARK · 街尾地标'
            : generated
              ? `${dev.regionEn} · 第 ${formatInt(dev.number)} 栋`
              : `${dev.side === -1 ? 'WEST SIDE' : 'EAST SIDE'} · ${dev.sideLabel}第 ${dev.slot + 1} 栋`}
        </p>
        <h2 className="info-handle">@{dev.login}</h2>
        <p className="info-name">{dev.name}</p>
        <div className="info-chips">
          <span className="info-chip info-chip-lang">{dev.language}</span>
          {dev.landmark ? (
            <span className="info-chip info-chip-hq">GIT CITY 总店</span>
          ) : (
            <span className="info-chip">#{dev.shortLang}</span>
          )}
          {generated && <span className="info-chip info-chip-gen">生成楼宇</span>}
          {dev.customColor && <span className="info-chip info-chip-custom">自定义配色</span>}
          <span className="info-chip info-chip-ghost">★ {formatCompact(dev.stars)}</span>
        </div>
      </div>

      <div className="info-rank">
        <div className="info-rank-head">
          <span>全城星标榜</span>
          <strong>
            #{formatInt(dev.rank)} <span>/ {formatInt(total)}</span>
          </strong>
        </div>
        <div className="info-rank-bar" aria-hidden="true">
          <span style={{ transform: `scaleX(${meter})` }} />
        </div>
        <div className="info-rank-ticks" aria-hidden="true">
          <span>0</span>
          <span>
            星标相对 {dev.stars >= maxStars ? '榜首' : `#1 @${topLogin}`}
          </span>
          <span>{formatCompact(maxStars)}</span>
        </div>
      </div>

      <div className="info-stats">
        {stats.map((stat) => (
          <div key={stat.label} className={`info-stat ${stat.highlight ? 'is-highlight' : ''}`}>
            <span className="info-stat-label">{stat.label}</span>
            <span className="info-stat-value">
              {stat.value}
              {stat.unit && <small>{stat.unit}</small>}
            </span>
          </div>
        ))}
      </div>

      <p className="info-blurb">{blurb}</p>

      {generated && lot && (
        <p className="info-lot">
          <Icon name="pin" size={13} />
          <span>
            {hasLot
              ? `原生地块 · ${lot.downtown ? '市中心' : '城区外围'} · x ${formatInt(lot.x)}, z ${formatInt(lot.z)} · ${Math.round(lot.w)}×${Math.round(lot.d)} m`
              : '原生地块 · 尚未认领'}
          </span>
        </p>
      )}

      <div className="info-links">
        <a className="info-link is-primary" href={profileUrl} target="_blank" rel="noopener noreferrer">
          <Icon name="github" size={17} />
          <span>GitHub 主页</span>
          <Icon name="external" size={14} />
        </a>
        <a className="info-link" href={reposUrl} target="_blank" rel="noopener noreferrer">
          <Icon name="index" size={16} />
          <span>公开仓库列表</span>
          <Icon name="external" size={14} />
        </a>
      </div>

      <p className="info-note">
        {generated
          ? '该楼宇由 Git City 公开快照中的开发者指标动态生成；街区位置为重新排布，原生地块坐标来自快照。'
          : 'Git City 快照只提供开发者级数据，因此这里不展示仓库名、README 或具体项目链接。'}
      </p>

      <div className="info-footer">
        <button type="button" className="info-back" onClick={closeInspect}>
          <Icon name="arrowLeft" size={17} />
          <span>继续漫步</span>
          <kbd>Esc</kbd>
        </button>
        <span className="info-source">
          <span className={`source-dot ${live ? '' : 'is-amber'}`} />
          {live ? 'LIVE' : 'CACHE'} · {snapshotDate}
        </span>
      </div>
    </aside>
  )
}
