export function musicAccompanimentPeriodHasStarted(period = {}, referenceDate = new Date()) {
  const referenceDay = referenceDate.toISOString().slice(0, 10)
  const exactStart = String(period.date_from || '').trim()

  if (exactStart) return exactStart <= referenceDay

  const startYear = Number.parseInt(String(period.year_from || ''), 10)
  if (!Number.isFinite(startYear)) return true

  return startYear <= referenceDate.getUTCFullYear()
}

export function futureMusicAccompanimentPeriodIds(periods = [], referenceDate = new Date()) {
  return new Set(
    periods
      .filter((period) => !musicAccompanimentPeriodHasStarted(period, referenceDate))
      .map((period) => period.id)
      .filter(Boolean)
  )
}

// Ficha de Hermandad (8/12/2026): un acompañamiento firmado para una temporada
// que aún no ha empezado se anuncia aparte («Desde 2027»), sin sustituir al vigente.
export function upcomingAccompanimentLabel(period = {}) {
  const year = Number.parseInt(String(period.year_from || String(period.date_from || '').slice(0, 4)), 10)
  return Number.isFinite(year) ? `Desde ${year}` : 'Próximamente'
}

// Agrupa por etiqueta («Desde 2027») conservando el orden de aparición.
export function groupUpcomingAccompaniments(items = []) {
  const groups = new Map()
  for (const item of items) {
    const label = item?.desde || 'Próximamente'
    if (!groups.has(label)) groups.set(label, [])
    groups.get(label).push(item)
  }
  return [...groups].map(([label, groupItems]) => ({ label, items: groupItems }))
}
