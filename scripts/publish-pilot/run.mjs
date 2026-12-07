#!/usr/bin/env node
// HC-PUBLISH-AUTO-01 · Piloto de publicación conectada.
//
// Toma 10 incorporaciones reales (scripts/publish-pilot/pilot-*.json), pide a la
// web las secciones donde la matriz dice que deben aparecer y comprueba que
// aparecen (o que no aparecen, cuando una regla de ámbito las excluye). Mide el
// tiempo de respuesta de cada página y calcula, con la matriz, cuánto tardaba
// cada sección en reflejar el cambio antes y después de HC-PUBLISH-AUTO-01.
//
// Solo lectura: peticiones GET públicas. Sin Supabase, sin IA, sin coste.
//
//   node scripts/publish-pilot/run.mjs [--base=https://hilocofrade.es] [--out=dir] [--fixture=archivo.json]

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { KINDS, SECTIONS, maxStaleness, revalidationPlan, sectionsOf } from '../../lib/publication/propagation-matrix.js'

const HERE = path.dirname(fileURLToPath(import.meta.url))

export function parseArgs(argv) {
  const args = { base: 'https://hilocofrade.es', out: 'publish-pilot', fixture: path.join(HERE, 'pilot-2026-12-07.json') }
  for (const raw of argv) {
    const [key, ...rest] = raw.replace(/^--/, '').split('=')
    if (key in args) args[key] = rest.join('=')
  }
  args.base = args.base.replace(/\/$/, '')
  return args
}

const tagsOfSections = (sections) => sections.flatMap((section) => SECTIONS[section]?.tags || [])

/** Retraso máximo (s) por sección antes (lo que el editor dejaba al día) y después (plan completo). */
export function stalenessReport(kind, beforeSections = []) {
  const before = maxStaleness(kind, tagsOfSections(beforeSections))
  // Una sección cuya ruta concreta ya se revalidaba también estaba al día.
  for (const section of beforeSections) if (section in before) before[section] = 0
  const after = maxStaleness(kind, revalidationPlan([kind]).tags)
  const stale = Object.entries(before).filter(([, seconds]) => seconds > 0)
  return {
    kind,
    sections: sectionsOf(kind).length,
    staleBefore: stale.length,
    maxBefore: Math.max(0, ...Object.values(before)),
    maxAfter: Math.max(0, ...Object.values(after)),
    staleSections: stale.map(([section, seconds]) => ({ section, seconds })),
  }
}

// Texto visible aproximado (sin etiquetas ni entidades), para buscar nombres.
export function visibleText(html = '') {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/\s+/g, ' ')
}

function contains(page, needle) {
  if (!page.text) page.text = visibleText(page.html)
  return page.html.includes(needle) || page.text.includes(needle)
}

// Para diagnosticar una ausencia: dónde aparece la palabra clave en la página.
function probe(page, word) {
  if (!word) return ''
  if (!page.text) page.text = visibleText(page.html)
  const at = page.text.indexOf(word)
  return at < 0 ? `«${word}» no figura en la página` : `…${page.text.slice(Math.max(0, at - 90), at + 110).trim()}…`
}

/** Evalúa una comprobación contra el HTML de la página. */
export function evaluateCheck(check, page) {
  if (!page || page.status !== 200) return { ...check, outcome: 'error', detail: page ? `HTTP ${page.status}` : 'sin respuesta' }
  const needles = [check.needle].flat().filter(Boolean)
  const found = needles.some((needle) => contains(page, needle))
  const expect = check.expect || 'present'
  if (expect === 'absent') return { ...check, found, outcome: found ? 'inesperado' : 'excluida' }
  if (found) return { ...check, found, outcome: 'ok' }
  if (check.new) return { ...check, found, outcome: 'pendiente-despliegue' }
  if (check.conditional) return { ...check, found, outcome: 'fuera-de-ventana', detail: check.conditional }
  // Si se buscaba un enlace, qué enlaces de ese tipo tiene la página.
  const prefix = needles.find((needle) => needle.startsWith('/'))?.split('/').slice(0, 2).join('/')
  const links = prefix ? [...new Set(page.html.match(new RegExp(`${prefix}/[a-z0-9-]+`, 'g')) || [])].slice(0, 8) : []
  return { ...check, found, outcome: 'falta', detail: [probe(page, check.probe), links.length ? `enlaces ${prefix}: ${links.join(' ')}` : ''].filter(Boolean).join(' · ') }
}

async function fetchPage(base, route) {
  const started = Date.now()
  try {
    const response = await fetch(`${base}${route}`, { headers: { 'user-agent': 'HiloCofrade-PublishPilot/1.0' }, signal: AbortSignal.timeout(30000) })
    const html = await response.text()
    return { status: response.status, html, ms: Date.now() - started, bytes: Buffer.byteLength(html), cache: response.headers.get('x-vercel-cache') || '' }
  } catch (error) {
    return { status: 0, html: '', ms: Date.now() - started, bytes: 0, cache: '', error: error instanceof Error ? error.message : String(error) }
  }
}

const OUTCOME_LABEL = {
  ok: '✅ aparece',
  excluida: '✅ no aparece (regla de ámbito)',
  'pendiente-despliegue': '🕓 conexión nueva (aún no desplegada en esta URL)',
  'fuera-de-ventana': '◐ fuera de la ventana de la sección',
  falta: '❌ no aparece',
  inesperado: '❌ aparece cuando no debería',
  error: '⚠️ error al cargar',
}

const duration = (seconds) => (!seconds ? '0' : seconds >= 3600 ? `${Math.round(seconds / 3600)} h` : `${Math.round(seconds / 60)} min`)

export function renderPilotMarkdown({ base, results, pages, staleness }) {
  const lines = ['# Piloto HC-PUBLISH-AUTO-01 · publicación conectada', '', `Web revisada: ${base}`, '']
  const all = results.flatMap((record) => record.checks)
  const count = (outcome) => all.filter((check) => check.outcome === outcome).length
  lines.push(`**${results.length} incorporaciones · ${all.length} apariciones comprobadas:** ${count('ok') + count('excluida')} correctas, ${count('pendiente-despliegue')} conexiones nuevas pendientes de despliegue, ${count('fuera-de-ventana')} fuera de ventana, ${count('falta') + count('inesperado')} incidencias, ${count('error')} errores.`, '')
  for (const record of results) {
    lines.push(`## ${record.name}`, '', `Tipo: ${KINDS[record.kind].label} · \`${record.id}\``, '')
    lines.push('| Sección | Página | Resultado | Nota |', '|---|---|---|---|')
    for (const check of record.checks) lines.push(`| ${SECTIONS[check.section].label} | \`${check.path}\` | ${OUTCOME_LABEL[check.outcome]} | ${String(check.detail || check.conditional || '').replace(/\|/g, '/')} |`)
    lines.push('')
  }
  lines.push('## Retraso al guardar (según la matriz)', '')
  lines.push('| Tipo | Secciones | Antes: secciones sin refrescar | Antes: retraso máximo | Después |', '|---|---|---|---|---|')
  for (const row of staleness) lines.push(`| ${KINDS[row.kind].label} | ${row.sections} | ${row.staleBefore}${row.staleSections.length ? ` (${row.staleSections.map((item) => SECTIONS[item.section].label).join(', ')})` : ''} | ${duration(row.maxBefore)} | ${duration(row.maxAfter)} |`)
  lines.push('')
  lines.push('## Páginas', '', '| Página | HTTP | Tiempo | Peso | Caché Vercel |', '|---|---|---|---|---|')
  for (const [route, page] of pages) lines.push(`| \`${route}\` | ${page.status} | ${page.ms} ms | ${Math.round(page.bytes / 1024)} KB | ${page.cache} |`)
  lines.push('')
  return lines.join('\n')
}

export async function runPilot(args) {
  const fixture = JSON.parse(await readFile(args.fixture, 'utf8'))
  const routes = [...new Set(fixture.records.flatMap((record) => record.checks.map((check) => check.path)))]
  const pages = new Map()
  for (const route of routes) pages.set(route, await fetchPage(args.base, route))
  const results = fixture.records.map((record) => ({ ...record, checks: record.checks.map((check) => evaluateCheck(check, pages.get(check.path))) }))
  const kinds = [...new Set(Object.keys(KINDS))]
  const staleness = kinds.map((kind) => stalenessReport(kind, fixture.before?.[kind] || []))
  return { base: args.base, results, pages, staleness }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const report = await runPilot(args)
  await mkdir(args.out, { recursive: true })
  const markdown = renderPilotMarkdown(report)
  await writeFile(path.join(args.out, 'publish-pilot.md'), markdown)
  await writeFile(path.join(args.out, 'publish-pilot.json'), `${JSON.stringify({ ...report, pages: Object.fromEntries([...report.pages].map(([route, page]) => [route, { ...page, html: undefined }])) }, null, 2)}\n`)
  console.log(markdown)
  const failures = report.results.flatMap((record) => record.checks).filter((check) => ['falta', 'inesperado'].includes(check.outcome))
  return failures.length ? 1 : 0
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().then((code) => { process.exitCode = code }, (error) => { console.error(error); process.exitCode = 2 })
}
