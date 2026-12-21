// HC-AUTOMATION-06 · Propuestas del vigía en el Panel: resumen puro de cada
// documento (`document_imports` con origen «vigia») para revisarlas y cerrarlas
// desde Automatizaciones sin entrar una a una en Ingesta estructurada.

export const WATCH_DOCUMENT_STALE_DAYS = 14

const STATUS = {
  review: 'En revisión',
  applied: 'Aplicada',
  discarded: 'Descartada',
  staged: 'En lote',
}

const DAY = 86_400_000

export function summarizeWatchDocument(row = {}, now = new Date()) {
  const outcomes = Array.isArray(row.vigia?.outcomes) ? row.vigia.outcomes : []
  const counts = { nueva: 0, rectificacion: 0, cancelacion: 0 }
  for (const outcome of outcomes) if (outcome in counts) counts[outcome]++
  const created = row.created_at ? new Date(row.created_at) : null
  const ageDays = created ? Math.max(0, Math.floor((now - created) / DAY)) : null
  const open = row.status === 'review'
  return {
    id: row.id,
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

/** En revisión primero (las más antiguas arriba: son las que caducan antes); después las cerradas, recientes primero. */
export function splitWatchDocuments(rows = [], now = new Date()) {
  const all = rows.map((row) => summarizeWatchDocument(row, now))
  const open = all.filter((doc) => doc.open).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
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
