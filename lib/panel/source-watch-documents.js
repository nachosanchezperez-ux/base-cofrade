// HC-AUTOMATION-06 · Propuestas del vigía en el Panel: resumen puro de cada
// documento (`document_imports` con origen «vigia») para revisarlas y cerrarlas
// desde Automatizaciones sin entrar una a una en Ingesta estructurada.

import { madridToday } from '../integrity/model.js'

export const WATCH_DOCUMENT_STALE_DAYS = 14

const STATUS = {
  review: 'En revisión',
  applied: 'Aplicada',
  discarded: 'Descartada',
  staged: 'En lote',
}

const DAY = 86_400_000

// Prioridad según lo cerca que está el acto y lo que afecta a quien asiste:
// P0 hoy o mañana, suspensiones y cambios de los próximos 7 días · P1 próximos
// 7 días, igualás y ensayos de las próximas 3 semanas y demás cambios · P2 el resto.
export function watchPriority(facts = [], counts = {}, today) {
  const days = (fact) => Math.round((Date.parse(fact.f || fact.d) - Date.parse(today)) / DAY)
  const starts = (fact) => Math.round((Date.parse(fact.d) - Date.parse(today)) / DAY)
  const upcoming = facts.filter((fact) => fact.d && days(fact) >= 0)
  const next = upcoming.length ? upcoming.map((fact) => fact.d).sort()[0] : null
  const past = facts.length > 0 && !upcoming.length
  const nearest = upcoming.length ? Math.min(...upcoming.map(starts)) : null
  if (past) return { priority: 'P2', next, past }
  if (counts.cancelacion || (nearest !== null && (nearest <= 1 || (counts.rectificacion && nearest <= 7)))) return { priority: 'P0', next, past }
  if (counts.rectificacion || (nearest !== null && nearest <= 7) || upcoming.some((fact) => fact.k === 'iguala' && starts(fact) <= 21)) return { priority: 'P1', next, past }
  return { priority: 'P2', next, past }
}

export function summarizeWatchDocument(row = {}, now = new Date()) {
  const outcomes = Array.isArray(row.vigia?.outcomes) ? row.vigia.outcomes : []
  const counts = { nueva: 0, rectificacion: 0, cancelacion: 0 }
  for (const outcome of outcomes) if (outcome in counts) counts[outcome]++
  const created = row.created_at ? new Date(row.created_at) : null
  const ageDays = created ? Math.max(0, Math.floor((now - created) / DAY)) : null
  const open = row.status === 'review'
  const { priority, next, past } = watchPriority(row.vigia?.facts || [], counts, madridToday(now))
  return {
    id: row.id,
    priority,
    next,
    past,
    owner: String(row.source_title || '').replace(/^Vigía · /, '') || 'Sin entidad',
    title: row.src?.title || '',
    url: row.src?.url || row.vigia?.source || '',
    status: row.status,
    statusLabel: STATUS[row.status] || row.status || '—',
    open,
    records: outcomes.length,
    counts,
    applied: Number(row.applied) || 0,
    createdAt: row.created_at || null,
    ageDays,
    stale: open && ageDays !== null && ageDays >= WATCH_DOCUMENT_STALE_DAYS,
    href: `/panel/datos/ingestion/estructurada/${row.id}`,
  }
}

/** En revisión primero, por prioridad, acto más próximo y antigüedad de la propuesta; después las cerradas, recientes primero. */
export function splitWatchDocuments(rows = [], now = new Date()) {
  const all = rows.map((row) => summarizeWatchDocument(row, now))
  const open = all.filter((doc) => doc.open).sort((a, b) => a.priority.localeCompare(b.priority) || String(a.next || '9').localeCompare(String(b.next || '9')) || String(a.createdAt).localeCompare(String(b.createdAt)))
  const closed = all.filter((doc) => !doc.open).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
  return { open, closed }
}

export function countsLine(doc) {
  const parts = [`${doc.records} ${doc.records === 1 ? 'cita' : 'citas'}`]
  if (doc.counts.rectificacion) parts.push(`${doc.counts.rectificacion} rectificación${doc.counts.rectificacion === 1 ? '' : 'es'}`)
  if (doc.counts.cancelacion) parts.push(`${doc.counts.cancelacion} cancelación${doc.counts.cancelacion === 1 ? '' : 'es'}`)
  if (doc.applied) parts.push(`${doc.applied} publicadas`)
  return parts.join(' · ')
}
