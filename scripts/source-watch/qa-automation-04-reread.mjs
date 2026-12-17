// Temporal HC-AUTOMATION-04 · relectura de Jesús Despojado tras la primera
// ejecución real: ¿los identificadores coinciden con los ya guardados? Solo lectura.
import { mkdir, writeFile } from 'node:fs/promises'
const { createFetcher, readSource } = await import('@/lib/source-watch/run')
const { extractProposals } = await import('@/lib/source-watch/extract')
const { classifyOutcome } = await import('@/lib/source-watch/circuit')
const { parseFeed } = await import('@/lib/source-watch/feeds')

const stored = new Set(['babe2935221638d5', '51de06a3092126f6', 'b52e93414445bafe', '1113a4951b63bc63', '4efadca31ed1638d', 'a043be7f98579ebc', 'f42e82548ee43ca9', '84cfdb7f88d86ead'])
const today = new Date().toISOString().slice(0, 10)
const owner = { id: null, type: 'brotherhood', name: 'Jesús Despojado' }
const fetcher = createFetcher()
const report = { today, channels: [] }

const read = await readSource({ origin: 'https://jesusdespojado.org', host: 'jesusdespojado.org', url: 'https://jesusdespojado.org', owner }, { get: fetcher.get, today })
const rss = await fetcher.get('https://jesusdespojado.org/feed/', 'application/rss+xml')
const rssItems = rss?.ok ? parseFeed(rss.body) : []
for (const [channel, items] of [[read.channel || read.status, read.items], ['rss', rssItems]]) {
  const proposals = items.flatMap((item) => extractProposals(item, owner, { today })).filter((p) => p.record && /igual|ensayo|calendario/i.test(p.title))
  const outcomes = proposals.map((p) => classifyOutcome(p, { status: 'ready' }, stored).outcome)
  report.channels.push({ channel, items: items.length, proposals: proposals.length, guids: [...new Set(proposals.map((p) => p.sourceUrl))], matches: proposals.filter((p) => stored.has(p.id)).length, outcomes })
}
console.log(JSON.stringify(report, null, 2))
await mkdir('qa-automation-04', { recursive: true })
await writeFile('qa-automation-04/reread.json', JSON.stringify(report, null, 2))
