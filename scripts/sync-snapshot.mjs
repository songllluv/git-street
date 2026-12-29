/**
 * Refresh the small offline fallback from Git City's public city snapshot.
 *
 *   npm run sync
 *
 * The site normally reads the live snapshot straight from Git City's public
 * storage bucket in the browser (no key, no API quota). This script only bakes
 * the selected 17 developers into src/data/fallback.json so the street still
 * opens if that request fails or the snapshot format changes.
 */
import { writeFile, mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'

const SNAPSHOT_URL =
  'https://kxuhnbmureteruqbiubi.supabase.co/storage/v1/object/public/city-data/city-v2.json'

/** Must mirror CURATED in src/data/curated.ts (order is the street order). */
const CURATED = {
  west: [
    'karpathy',
    'donnemartin',
    'mattpocock',
    'ruanyf',
    'sindresorhus',
    'sharkdp',
    'snailclimb',
    '2dust',
  ],
  east: ['torvalds', 'vinta', 'trekhleb', 'ruvnet', 'getify', 'yangshun', 'rasbt', 'tiangolo'],
  landmark: 'srizzon',
}

const __dirname = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(__dirname, '../src/data/fallback.json')

async function main() {
  console.log('Fetching Git City public snapshot…')
  const res = await fetch(SNAPSHOT_URL)
  if (!res.ok) throw new Error(`Snapshot request failed: HTTP ${res.status}`)
  let buf = Buffer.from(await res.arrayBuffer())
  if (buf[0] === 0x1f && buf[1] === 0x8b) buf = gunzipSync(buf)
  const json = JSON.parse(buf.toString('utf8'))
  if (json.v !== 2 || !json.c) throw new Error('Unexpected snapshot format')

  const c = json.c
  const index = new Map()
  for (let i = 0; i < c.login.length; i += 1) index.set(c.login[i], i)

  const pick = (login) => {
    const i = index.get(login)
    if (i === undefined) throw new Error(`Curated developer not found in snapshot: ${login}`)
    return {
      login: c.login[i],
      name: c.name[i] ?? null,
      stars: c.total_stars[i] ?? 0,
      repos: c.public_repos[i] ?? 0,
      contributions: c.contributions[i] ?? 0,
      followers: c.followers[i] ?? 0,
      language: c.primary_language[i] ?? null,
      activeDays: c.active_days_last_year[i] ?? 0,
      languageDiversity: c.language_diversity[i] ?? 0,
      achievements: Array.isArray(c.achievements[i]) ? c.achievements[i].length : 0,
    }
  }

  const payload = {
    source: 'Git City public city snapshot (city-v2.json)',
    snapshotGeneratedAt: json.generated_at ?? null,
    snapshotTotalDevelopers: json.n ?? json.stats?.total_developers ?? null,
    syncedAt: new Date().toISOString(),
    rows: {
      ...Object.fromEntries(CURATED.west.map((l) => [l, pick(l)])),
      ...Object.fromEntries(CURATED.east.map((l) => [l, pick(l)])),
      [CURATED.landmark]: pick(CURATED.landmark),
    },
  }

  await mkdir(dirname(OUT), { recursive: true })
  await writeFile(OUT, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
  console.log(`Wrote ${Object.keys(payload.rows).length} developers to src/data/fallback.json`)
  console.log(`Snapshot generated_at: ${payload.snapshotGeneratedAt}`)

  const top = Array.from({ length: c.login.length }, (_, i) => i)
    .sort((a, b) => c.total_stars[b] - c.total_stars[a])
    .slice(0, 20)
    .map((i) => `${c.login[i]} (${c.total_stars[i].toLocaleString('en-US')})`)
  console.log(`Top 20 by stars right now:\n  ${top.join('\n  ')}`)
}

main().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
