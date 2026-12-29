import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type UIEvent as ReactUIEvent,
} from 'react'
import { useStreet } from '../lib/store'
import { formatDate, formatInt } from '../lib/format'
import { intToHex } from '../data/curated'
import type { CityModel, Developer } from '../types'
import { Icon } from './Icons'

interface Group {
  key: string
  en: string
  cn: string
  range: string
  devs: Developer[]
}

interface RowInfo {
  id: number
  number: number
  login: string
  sub: string
  language: string
  stars: number
  accent: string
  generated: boolean
  landmark: boolean
}

/** Fixed row geometry for the virtualised full-city list. */
const ROW_H = 62
const ROW_STRIDE = 66
const OVERSCAN = 8

function regionLabel(col: number, row: number): string {
  if (col === 0) return row < 0 ? '北侧天际线' : '南侧街区'
  return col < 0 ? '西侧街区' : '东侧街区'
}

/** Lightweight row projection — generated rows are read straight from typed arrays. */
function rowInfo(id: number, city: CityModel | null, devs: Developer[]): RowInfo | null {
  if (id < devs.length) {
    const d = devs[id]
    if (!d) return null
    const distinctName = d.name && d.name.trim().toLowerCase() !== d.login.toLowerCase()
    return {
      id: d.id,
      number: d.number,
      login: d.login,
      sub: distinctName ? d.name : d.landmark ? 'Git City 总店' : `${d.sideLabel} · ${d.height.toFixed(0)} m`,
      language: d.language,
      stars: d.stars,
      accent: d.accent,
      generated: false,
      landmark: d.landmark,
    }
  }
  if (!city) return null
  const g = id - city.generatedBase
  if (g < 0 || g >= city.generatedCount) return null
  const li = city.langIdx[g]
  const language = li >= 0 ? (city.languages[li] ?? 'Unknown') : 'Unknown'
  const handle = city.login[g]
  const rawName = city.name[g]
  const displayName = rawName && rawName.trim() ? rawName.trim() : ''
  const distinctName = displayName.length > 0 && displayName.toLowerCase() !== handle.toLowerCase()
  return {
    id,
    number: id + 1,
    login: handle,
    sub: distinctName ? displayName : `${regionLabel(city.blockCol[g], city.blockRow[g])} · ${city.h[g].toFixed(0)} m`,
    language,
    stars: city.stars[g],
    accent: intToHex(city.accentHex[g]),
    generated: true,
    landmark: false,
  }
}

function IndexRow({
  info,
  current,
  onPick,
}: {
  info: RowInfo
  current: boolean
  onPick: (id: number) => void
}) {
  const num = String(info.number).padStart(info.generated ? 5 : 2, '0')
  return (
    <button
      type="button"
      className={`index-row ${info.generated ? 'is-generated' : ''} ${current ? 'is-current' : ''}`}
      style={{ '--accent': info.accent } as CSSProperties}
      onClick={() => onPick(info.id)}
    >
      <span className={`index-num ${info.generated ? 'is-wide' : ''}`}>{num}</span>
      <span className="index-main">
        <span className="index-login">@{info.login}</span>
        <span className="index-name">
          {info.sub}
          {info.landmark && <em className="index-hq">总店</em>}
        </span>
      </span>
      <span className="index-side">
        <span className="index-lang">{info.language}</span>
        <span className="index-stars">
          <Icon name="star" size={12} />
          {formatInt(info.stars)}
        </span>
      </span>
      <span className="index-go" aria-hidden="true">
        <Icon name="arrow" size={16} />
      </span>
    </button>
  )
}

export function IndexDrawer() {
  const phase = useStreet((s) => s.phase)
  const indexOpen = useStreet((s) => s.indexOpen)
  const devs = useStreet((s) => s.devs)
  const city = useStreet((s) => s.city)
  const meta = useStreet((s) => s.meta)
  const selectedId = useStreet((s) => s.selectedId)
  const setIndexOpen = useStreet((s) => s.setIndexOpen)
  const inspect = useStreet((s) => s.inspect)

  const [query, setQuery] = useState('')
  const [scrollTop, setScrollTop] = useState(0)
  const [viewportH, setViewportH] = useState(640)
  const [virtTop, setVirtTop] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  const virtRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const generatedCount = city?.generatedCount ?? 0
  const totalBuildings = city?.total ?? devs.length
  const trimmed = query.trim().toLowerCase()

  const groups = useMemo<Group[]>(() => {
    const west = devs.filter((d) => d.side === -1)
    const east = devs.filter((d) => d.side === 1)
    const landmark = devs.filter((d) => d.landmark)
    return [
      { key: 'west', en: 'WEST SIDE', cn: '西侧楼群', range: '01 — 08', devs: west },
      { key: 'east', en: 'EAST SIDE', cn: '东侧楼群', range: '09 — 16', devs: east },
      { key: 'landmark', en: 'LANDMARK', cn: '街尾地标', range: '17', devs: landmark },
    ].filter((g) => g.devs.length > 0)
  }, [devs])

  // Full-snapshot search: login, display name and primary language, ranked by global stars.
  const results = useMemo<number[] | null>(() => {
    if (!trimmed) return null
    const out: number[] = []
    for (const d of devs) {
      if (
        d.login.toLowerCase().includes(trimmed) ||
        d.name.toLowerCase().includes(trimmed) ||
        d.language.toLowerCase().includes(trimmed)
      ) {
        out.push(d.id)
      }
    }
    if (city && city.generatedCount > 0) {
      const { login, name, langIdx, languages, generatedBase, generatedCount: count } = city
      for (let g = 0; g < count; g += 1) {
        const handle = login[g]
        if (handle.toLowerCase().includes(trimmed)) {
          out.push(generatedBase + g)
          continue
        }
        const nm = name[g]
        if (nm && nm.toLowerCase().includes(trimmed)) {
          out.push(generatedBase + g)
          continue
        }
        const li = langIdx[g]
        if (li >= 0) {
          const lang = languages[li]
          if (lang && lang.toLowerCase().includes(trimmed)) out.push(generatedBase + g)
        }
      }
    }
    const rankOf = (id: number): number => {
      if (id < devs.length) return devs[id]?.rank ?? 0
      return city ? city.rank[id - city.generatedBase] : 0
    }
    out.sort((a, b) => rankOf(a) - rankOf(b))
    return out
  }, [trimmed, city, devs])

  const virtualCount = results ? results.length : generatedCount

  const measure = useCallback(() => {
    const list = listRef.current
    if (!list) return
    setViewportH(list.clientHeight)
    const virt = virtRef.current
    if (virt) {
      const top = virt.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop
      setVirtTop(top)
    } else {
      setVirtTop(0)
    }
  }, [])

  // Reset transient state whenever the drawer closes.
  useEffect(() => {
    if (!indexOpen) {
      setQuery('')
      setScrollTop(0)
    }
  }, [indexOpen])

  // Re-measure after the query (and therefore the layout above the virtual list) changes.
  useLayoutEffect(() => {
    if (!indexOpen) return
    measure()
  }, [indexOpen, query, results, generatedCount, measure])

  useEffect(() => {
    if (!indexOpen) return
    const list = listRef.current
    if (!list) return
    const observer = new ResizeObserver(() => measure())
    observer.observe(list)
    return () => observer.disconnect()
  }, [indexOpen, measure])

  if (!indexOpen || phase === 'landing' || phase === 'intro') return null

  const live = meta?.source === 'live'
  const hasGenerated = generatedCount > 0

  const changeQuery = (value: string) => {
    setQuery(value)
    setScrollTop(0)
    if (listRef.current) listRef.current.scrollTop = 0
  }

  const onSearchKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      if (query) changeQuery('')
      else setIndexOpen(false)
    } else if (e.key === 'Enter' && results && results.length > 0) {
      e.preventDefault()
      inspect(results[0])
    }
  }

  const onScroll = (e: ReactUIEvent<HTMLDivElement>) => {
    setScrollTop(e.currentTarget.scrollTop)
  }

  // Windowed slice of the active virtual list.
  const localTop = Math.max(0, scrollTop - virtTop)
  const start = Math.max(0, Math.floor(localTop / ROW_STRIDE) - OVERSCAN)
  const end = Math.min(virtualCount, Math.ceil((localTop + viewportH) / ROW_STRIDE) + OVERSCAN)
  const virtualRows: ReactNode[] = []
  if (virtualCount > 0 && end > start) {
    for (let i = start; i < end; i += 1) {
      const id = results ? results[i] : city ? city.generatedBase + i : -1
      const info = rowInfo(id, city, devs)
      if (!info) continue
      virtualRows.push(
        <div key={id} className="index-vrow" style={{ top: i * ROW_STRIDE, height: ROW_H }}>
          <IndexRow info={info} current={selectedId === id} onPick={inspect} />
        </div>,
      )
    }
  }

  const autoFocusSearch = typeof window !== 'undefined' && window.innerWidth > 860

  return (
    <>
      <div className="drawer-backdrop" onClick={() => setIndexOpen(false)} aria-hidden="true" />
      <aside className="index-drawer" role="dialog" aria-modal="true" aria-label="夜街楼栋索引">
        <div className="index-head">
          <div className="index-head-main">
            <p className="index-kicker">
              <span className="index-kicker-dot" />
              STREET INDEX // {formatInt(totalBuildings)} BUILDINGS
            </p>
            <h2 className="index-title">夜街楼栋索引</h2>
            <p className="index-lead">
              {hasGenerated
                ? `${devs.length} 栋手工街面楼宇 + ${formatInt(generatedCount)} 栋由快照动态生成的全城楼宇。搜索用户名、姓名或主语言，点击任意一栋即可检视。`
                : '按星标、主语言与影响力挑选的 16 位开发者，加上街尾的 Git City 总店。'}
            </p>
            <div className="index-search">
              <Icon name="search" size={16} />
              <input
                ref={inputRef}
                className="index-search-input"
                type="search"
                value={query}
                onChange={(e) => changeQuery(e.target.value)}
                onKeyDown={onSearchKeyDown}
                placeholder={
                  hasGenerated
                    ? `搜索 ${formatInt(totalBuildings)} 栋楼宇：用户名、姓名或主语言…`
                    : '搜索楼宇：用户名、姓名或主语言…'
                }
                aria-label="搜索楼栋"
                autoFocus={autoFocusSearch}
                spellCheck={false}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
              />
              {query && (
                <button
                  type="button"
                  className="index-search-clear"
                  onClick={() => {
                    changeQuery('')
                    inputRef.current?.focus()
                  }}
                  aria-label="清空搜索"
                  title="清空搜索"
                >
                  <Icon name="close" size={14} />
                </button>
              )}
            </div>
          </div>
          <button
            type="button"
            className="icon-btn index-close"
            onClick={() => setIndexOpen(false)}
            aria-label="关闭楼栋索引 (Esc)"
            title="关闭 (Esc)"
          >
            <Icon name="close" />
          </button>
        </div>

        <div className="index-list" ref={listRef} onScroll={onScroll}>
          {results === null ? (
            <>
              {groups.map((group) => (
                <section key={group.key} className="index-group" aria-label={`${group.cn} ${group.en}`}>
                  <div className="index-group-head">
                    <span className="index-group-title">
                      <span className="index-group-en">{group.en}</span>
                      <span className="index-group-cn">{group.cn}</span>
                    </span>
                    <span className="index-group-range">{group.range}</span>
                  </div>
                  <div className="index-rows">
                    {group.devs.map((dev) => {
                      const info = rowInfo(dev.id, city, devs)
                      if (!info) return null
                      return <IndexRow key={dev.id} info={info} current={selectedId === dev.id} onPick={inspect} />
                    })}
                  </div>
                </section>
              ))}

              {hasGenerated && (
                <section className="index-group index-group-generated" aria-label="全城生成楼宇">
                  <div className="index-group-head">
                    <span className="index-group-title">
                      <span className="index-group-en">GENERATED CITY</span>
                      <span className="index-group-cn">全城生成楼宇</span>
                    </span>
                    <span className="index-group-range">
                      {String(devs.length + 1).padStart(2, '0')} — {formatInt(totalBuildings)} · 按星标
                    </span>
                  </div>
                  <div className="index-virtual" ref={virtRef} style={{ height: virtualCount * ROW_STRIDE }}>
                    {virtualRows}
                  </div>
                </section>
              )}
            </>
          ) : (
            <section className="index-group index-group-results" aria-label="搜索结果">
              <div className="index-group-head">
                <span className="index-group-title">
                  <span className="index-group-en">SEARCH RESULTS</span>
                  <span className="index-group-cn">
                    {results.length > 0 ? `找到 ${formatInt(results.length)} 栋` : '没有匹配的楼栋'}
                  </span>
                </span>
                <span className="index-group-range">按全城星标</span>
              </div>
              {results.length > 0 ? (
                <div className="index-virtual" ref={virtRef} style={{ height: virtualCount * ROW_STRIDE }}>
                  {virtualRows}
                </div>
              ) : (
                <p className="index-empty">
                  没有找到与 “{query.trim()}” 匹配的开发者。试试 GitHub 用户名、姓名或主语言（如 Rust、TypeScript）。
                </p>
              )}
            </section>
          )}
        </div>

        <div className="index-foot">
          <span className={`source-pill ${live ? 'is-live' : 'is-fallback'}`}>
            <span className="source-dot" />
            {live ? 'LIVE' : 'FALLBACK'}
          </span>
          <span className="index-foot-text">
            {live
              ? `Git City 公开快照 · ${formatInt(totalBuildings)} 栋楼宇 · ${formatInt(meta?.totalDevelopers ?? totalBuildings)} 位开发者 · 生成于 ${formatDate(meta?.generatedAt)}`
              : `离线回退 · 仅 ${devs.length} 栋手工楼宇（快照记录 ${formatInt(meta?.totalDevelopers ?? 0)} 位开发者）`}
          </span>
        </div>
      </aside>
    </>
  )
}
