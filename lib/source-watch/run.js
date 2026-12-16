// HC-AUTOMATION-02 · Núcleo del vigía de fuentes, compartido por el piloto
// (scripts/source-watch/pilot.mjs, solo lectura) y la ruta programada
// (app/api/cron/source-watch). Un solo código para leer fuentes, detectar
// cambios y pasarlos por el motor de Ingesta estructurada.

import { parseStructuredIngest } from '../ingest/structured/contract.js'
import { contentHash, extractProposals, toIngestDocument } from './extract.js'
import { bloggerFeedUrl, discoverFeedLinks, parseFeed, parseWordPressPosts, robotsAllows } from './feeds.js'

export const WATCH_AGENT = 'HiloCofradeBot/0.2 (+https://hilocofrade.es; vigia de fuentes, solo lectura)'
export const WATCH_TIMEOUT_MS = 10_000
export const WATCH_CONCURRENCY = 3
export const WATCH_LOOKBACK_DAYS = 60

// ── Registro de fuentes: las webs oficiales que Hilo ya tiene (sin tabla nueva) ──
export async function loadWatchSources(client) {
  const { data, error } = await client
    .from('entity_social_links')
    .select('url, entity_id, entities!inner(name, entity_type, status)')
    .eq('platform', 'website')
    .eq('is_public', true)
    .in('entities.entity_type', ['brotherhood', 'band'])
    .eq('entities.status', 'published')
    .limit(500)
  if (error) throw new Error(`No se pudo leer el registro de fuentes: ${error.message}`)
  return groupSourcesByOrigin(data || [])
}

export function groupSourcesByOrigin(links = []) {
  const byOrigin = new Map()
  for (const link of links) {
    let origin
    try { origin = new URL(link.url).origin } catch { continue }
    const current = byOrigin.get(origin)
    const owner = { id: link.entity_id, type: link.entities?.entity_type, name: link.entities?.name }
    // Si una web la comparten Hermandad y banda (p. ej. su sección musical), manda la Hermandad.
    if (!current || (current.owner.type !== 'brotherhood' && owner.type === 'brotherhood')) {
      byOrigin.set(origin, { origin, url: link.url, owner, shared: current ? [current.owner.name] : [] })
    } else if (current.owner.name !== owner.name) current.shared.push(owner.name)
  }
  return [...byOrigin.values()].sort((a, b) => a.origin.localeCompare(b.origin))
}

// ── Peticiones: agente identificado, tiempo máximo y recuento por web ──────────
export function createFetcher({ agent = WATCH_AGENT, timeoutMs = WATCH_TIMEOUT_MS, fetchImpl = globalThis.fetch } = {}) {
  const stats = { requests: 0, bytes: 0, hosts: {} }
  async function get(target, accept = '*/*') {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    const started = Date.now()
    stats.requests++
    try { const host = new URL(target).host; stats.hosts[host] = (stats.hosts[host] || 0) + 1 } catch {}
    try {
      const response = await fetchImpl(target, { headers: { 'user-agent': agent, accept }, redirect: 'follow', signal: controller.signal, cache: 'no-store' })
      const body = response.ok ? await response.text() : ''
      stats.bytes += body.length
      return { ok: response.ok, status: response.status, body, type: response.headers.get('content-type') || '', ms: Date.now() - started, finalUrl: response.url }
    } catch (cause) {
      return { ok: false, status: cause?.name === 'AbortError' ? 'timeout' : 'network', body: '', ms: Date.now() - started }
    } finally {
      clearTimeout(timer)
    }
  }
  return { get, stats }
}

// ── Lectura de los canales públicos de una web (WordPress, RSS/Atom) ──────────
export async function readSource(source, { get, today, lookbackDays = WATCH_LOOKBACK_DAYS }) {
  const result = { ...source, status: '', channel: '', items: [], requests: 0, ms: 0, httpStatus: null }
  const started = Date.now()
  const robots = await get(`${source.origin}/robots.txt`, 'text/plain'); result.requests++
  const allowed = (pathName) => !robots.ok || robotsAllows(robots.body, pathName)
  if (robots.status === 'timeout' || robots.status === 'network') {
    result.status = `inaccesible (${robots.status})`
    result.httpStatus = robots.status
    result.ms = Date.now() - started
    return result
  }

  if (allowed('/wp-json/')) {
    const wp = await get(`${source.origin}/wp-json/wp/v2/posts?per_page=15&_fields=id,date,date_gmt,modified_gmt,link,title,content`, 'application/json'); result.requests++
    if (wp.ok && /json/.test(wp.type)) {
      try { result.items = parseWordPressPosts(JSON.parse(wp.body)); result.channel = 'wordpress' } catch {}
    }
  }
  if (!result.items.length && allowed('/feed/')) {
    const feed = await get(`${source.origin}/feed/`, 'application/rss+xml, application/xml'); result.requests++
    if (feed.ok && /<(rss|feed)[\s>]/i.test(feed.body)) { result.items = parseFeed(feed.body); result.channel = 'rss' }
  }
  if (!result.items.length && allowed('/')) {
    const home = await get(source.url, 'text/html'); result.requests++
    if (!home.ok) {
      result.status = `inaccesible (HTTP ${home.status})`
      result.httpStatus = home.status
    } else {
      const base = home.finalUrl || source.origin
      // HC-AUTOMATION-03: Blogger primero por su RSS de entradas; si no, el canal que anuncie la web.
      const blogger = bloggerFeedUrl(home.body, base)
      const [feedUrl] = blogger ? [blogger] : discoverFeedLinks(home.body, base)
      if (feedUrl && allowed(new URL(feedUrl).pathname)) {
        const feed = await get(feedUrl, 'application/rss+xml, application/atom+xml, application/xml'); result.requests++
        if (feed.ok) { result.items = parseFeed(feed.body); result.channel = blogger ? 'blogger' : 'rss' }
        if (blogger && !result.items.length) {
          const [announced] = discoverFeedLinks(home.body, base).filter((link) => link !== blogger)
          if (announced && allowed(new URL(announced).pathname)) {
            const fallback = await get(announced, 'application/rss+xml, application/atom+xml, application/xml'); result.requests++
            if (fallback.ok) { result.items = parseFeed(fallback.body); result.channel = 'rss' }
          }
        }
      }
    }
  }
  if (!allowed('/') && !result.items.length) result.status = 'excluida por robots.txt'
  if (!result.status) result.status = result.items.length ? 'ok' : 'sin canal público legible'
  const since = new Date(Date.parse(today) - lookbackDays * 86400000).toISOString().slice(0, 10)
  result.items = result.items.filter((item) => !item.published || item.published >= since)
  result.ms = Date.now() - started
  return result
}

export async function readSources(sources, options) {
  const read = []
  const concurrency = options.concurrency || WATCH_CONCURRENCY
  for (let index = 0; index < sources.length; index += concurrency) {
    if (options.deadline && Date.now() > options.deadline) break
    read.push(...await Promise.all(sources.slice(index, index + concurrency).map((source) => readSource(source, options))))
  }
  return read
}

// ── Cambios frente al punto de control (checkpoint) ───────────────────────────
// state: { [guid]: hash }. Solo las publicaciones nuevas o cambiadas generan
// propuestas, salvo force.
export function detectChanges(read, state = {}, { today, force = false } = {}) {
  const nextState = { ...state }
  const counts = { items: 0, new: 0, modified: 0, unchanged: 0 }
  const proposals = []
  for (const source of read) {
    for (const item of source.items) {
      counts.items++
      const hash = contentHash(item)
      const previous = state[item.guid]
      const change = !previous ? 'new' : previous !== hash ? 'modified' : 'unchanged'
      counts[change]++
      nextState[item.guid] = hash
      if (change === 'unchanged' && !force) continue
      for (const proposal of extractProposals(item, source.owner, { today })) proposals.push({ ...proposal, detected: change, origin: source.origin })
    }
  }
  return { counts, proposals, nextState }
}

export function groupByOrigin(proposals = []) {
  const groups = new Map()
  for (const proposal of proposals.filter((entry) => entry.record)) {
    if (!groups.has(proposal.origin)) groups.set(proposal.origin, [])
    groups.get(proposal.origin).push(proposal)
  }
  return groups
}

// ── Motor de Ingesta estructurada (el mismo del Panel) ────────────────────────
// engine = { resolveStructuredReferences, computeStructuredReview } (inyectado:
// el módulo del Panel es solo de servidor).
export async function reviewGroup(client, origin, group, engine, { document = toIngestDocument(group) } = {}) {
  const text = JSON.stringify(document)
  const parsed = parseStructuredIngest(text)
  if (parsed.errors.length) return { origin, group, text, error: parsed.errors.join(' · ') }
  try {
    const resolutions = await engine.resolveStructuredReferences(client, parsed.records)
    const review = await engine.computeStructuredReview(client, { document: parsed.document, records: parsed.records, resolutions }, {})
    return { origin, group, text, parsed, resolutions, review }
  } catch (cause) {
    return { origin, group, text, error: cause instanceof Error ? cause.message : String(cause) }
  }
}
