// HC-AUTOMATION-01 · Lectura de canales públicos de una web oficial.
// Solo formatos abiertos que la propia web publica: RSS/Atom y la API pública
// de WordPress. Nada de rascar páginas ni de saltarse restricciones.

import { stripHtml } from './extract.js'

function decode(value = '') {
  return String(value).replace(/^<!\[CDATA\[/, '').replace(/\]\]>$/, '').trim()
}

function tag(block, name) {
  const match = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}>`, 'i'))
  return match ? decode(match[1]) : ''
}

// Entidades básicas: Atom de Blogger envía el HTML escapado (&lt;p&gt;…).
function unescapeXml(value = '') {
  return String(value)
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

// Enlace de la entrada en Atom: el «alternate» (Blogger pone antes replies,
// edit y self) y con comillas simples o dobles.
function atomAlternate(block = '') {
  const links = [...block.matchAll(/<link\b[^>]*>/gi)].map((match) => match[0])
  const href = (text) => text.match(/href=["']([^"']+)["']/i)?.[1] || ''
  const alternate = links.find((text) => /rel=["']alternate["']/i.test(text)) || links.find((text) => !/rel=/i.test(text))
  return alternate ? href(alternate) : ''
}

function isoDay(value) {
  const time = Date.parse(value)
  return Number.isNaN(time) ? '' : new Date(time).toISOString().slice(0, 10)
}

export function parseFeed(xml = '') {
  const items = []
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) || []
  for (const block of blocks) {
    const url = tag(block, 'link') || atomAlternate(block)
    const rawBody = tag(block, 'content:encoded') || tag(block, 'content') || tag(block, 'description') || tag(block, 'summary')
    // HTML escapado (Atom type='html', RSS de Blogger): se desescapa antes de limpiar etiquetas.
    const body = /&lt;\/?[a-z]/i.test(rawBody) ? unescapeXml(rawBody) : rawBody
    items.push({
      guid: tag(block, 'guid') || tag(block, 'id') || url,
      url: stripHtml(url),
      title: stripHtml(unescapeXml(tag(block, 'title'))),
      text: stripHtml(body).slice(0, 6000),
      published: isoDay(tag(block, 'pubDate') || tag(block, 'published') || tag(block, 'updated') || tag(block, 'dc:date')),
    })
  }
  return items.filter((item) => item.url && item.title)
}

export function parseWordPressPosts(json) {
  if (!Array.isArray(json)) return []
  return json.map((post) => ({
    guid: `wp:${post.id}`,
    url: post.link || '',
    title: stripHtml(post.title?.rendered || ''),
    text: stripHtml(post.content?.rendered || post.excerpt?.rendered || '').slice(0, 6000),
    published: isoDay(post.date_gmt ? `${post.date_gmt}Z` : post.date),
    modified: post.modified_gmt || post.modified || '',
  })).filter((item) => item.url && item.title)
}

// Blogger publica sus entradas en /feeds/posts/default (Atom). Se pide en RSS y
// con las últimas 15, como la API de WordPress.
export function bloggerFeedUrl(html = '', origin = '') {
  if (!/blogger\.com|blogspot\.|\/feeds\/posts\/default|content=["']blogger["']/i.test(html)) return ''
  try { return new URL('/feeds/posts/default?alt=rss&max-results=15', origin).href } catch { return '' }
}

export function discoverFeedLinks(html = '', origin = '') {
  const links = []
  for (const match of html.matchAll(/<link[^>]+>/gi)) {
    const tagText = match[0]
    if (!/rel=["']alternate["']/i.test(tagText) || !/application\/(rss|atom)\+xml/i.test(tagText)) continue
    const href = tagText.match(/href=["']([^"']+)["']/i)?.[1]
    if (!href || /comments\/feed/i.test(href)) continue
    try { links.push(new URL(href, origin).href) } catch {}
  }
  return [...new Set(links)]
}

// robots.txt mínimo: grupos «User-agent: *» y el nuestro; Disallow por prefijo.
export function robotsAllows(robotsText = '', path = '/', agent = 'hilocofradebot') {
  const lines = String(robotsText).split(/\r?\n/).map((line) => line.replace(/#.*/, '').trim()).filter(Boolean)
  const groups = []
  let current = null
  for (const line of lines) {
    const [rawKey, ...rest] = line.split(':')
    const key = rawKey.trim().toLowerCase()
    const value = rest.join(':').trim()
    if (key === 'user-agent') {
      if (!current || current.rules.length) { current = { agents: [], rules: [] }; groups.push(current) }
      current.agents.push(value.toLowerCase())
    } else if (current && (key === 'disallow' || key === 'allow')) {
      current.rules.push({ allow: key === 'allow', path: value })
    }
  }
  const own = groups.filter((group) => group.agents.some((name) => name !== '*' && agent.includes(name)))
  const applicable = own.length ? own : groups.filter((group) => group.agents.includes('*'))
  let verdict = { allow: true, length: -1 }
  for (const rule of applicable.flatMap((group) => group.rules)) {
    if (!rule.path) continue
    if (path.startsWith(rule.path) && rule.path.length > verdict.length) verdict = { allow: rule.allow, length: rule.path.length }
  }
  return verdict.allow
}
