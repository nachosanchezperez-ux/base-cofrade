// Fecha de cambio de una ficha de Hermandad en el sitemap.
//
// La ficha muestra sus cultos, salidas e igualás/ensayos. Cuando cambia uno de
// ellos, la página cambia aunque la fila de la Hermandad no se toque; si el
// sitemap no lo refleja, IndexNow y los buscadores no se enteran (igualás de
// Écija del 24/11/2026). Solo cuentan los hijos publicados, y nunca una fecha
// futura.

function time(value) {
  const parsed = Date.parse(value || '')
  return Number.isFinite(parsed) ? parsed : null
}

// rows: [{ brotherhoodId, updatedAt }] → Map(brotherhoodId → ISO más reciente)
export function latestChildUpdates(rows = [], { now = Date.now() } = {}) {
  const latest = new Map()
  for (const row of rows) {
    const id = row?.brotherhoodId
    const value = time(row?.updatedAt)
    if (!id || value === null || value > now) continue
    if (!latest.has(id) || value > latest.get(id)) latest.set(id, value)
  }
  return new Map([...latest].map(([id, value]) => [id, new Date(value).toISOString()]))
}

export function freshestUpdatedAt(ownUpdatedAt, childUpdatedAt) {
  const own = time(ownUpdatedAt)
  const child = time(childUpdatedAt)
  if (own === null) return child === null ? (ownUpdatedAt || null) : childUpdatedAt
  if (child === null || child <= own) return ownUpdatedAt
  return childUpdatedAt
}
