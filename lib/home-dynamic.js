// Portada dinámica (Tarea 2 · fase 2, 07/12/2026): piezas puras para los
// bloques «Cambios musicales» y «Estrenos». Reutilizan los datos ya publicados
// (la página de cambios musicales 2027 y la cronología de cada Hermandad); no
// crean contenido nuevo.

function time(value) {
  const ms = Date.parse(String(value || ''))
  return Number.isFinite(ms) ? ms : 0
}

// Los últimos cambios de banda anunciados para 2027 (lo más reciente primero).
export function latestMusicChanges(changes = [], limit = 4) {
  return (Array.isArray(changes) ? changes : [])
    .filter((change) => change?.brotherhoodName && (change.newBandDisplayName || change.newBandName))
    .map((change, index) => ({ change, index }))
    .sort((a, b) => time(b.change.updatedAt || b.change.createdAt) - time(a.change.updatedAt || a.change.createdAt) || a.index - b.index)
    .slice(0, limit)
    .map(({ change }) => ({
      id: change.id,
      brotherhood: change.brotherhoodName,
      brotherhoodHref: change.brotherhoodHref || '',
      // La jornada se lee antes que el nombre largo del paso.
      where: change.day || change.position || change.stepName || '',
      day: change.day || '',
      band: change.newBandDisplayName || change.newBandName,
      bandHref: change.newBandHref || '',
      previous: change.previousBandDisplayName || change.previousBandName || '',
    }))
}

// Estrenos de la Hermandad: el año manda («2027» = anunciado para la próxima
// Semana Santa); dentro del año, lo último publicado primero. Una Hermandad
// no ocupa más de dos huecos para que el bloque no lo acapare una sola.
export function homeReleaseCards(rows = [], { limit = 6, perBrotherhood = 2 } = {}) {
  const sorted = (Array.isArray(rows) ? rows : [])
    .filter((row) => row?.title && row.brotherhoodSlug)
    .map((row, index) => ({ row, index }))
    .sort((a, b) => (Number(b.row.year) || 0) - (Number(a.row.year) || 0)
      || time(b.row.createdAt) - time(a.row.createdAt)
      || a.index - b.index)
  const perOwner = new Map()
  const cards = []
  for (const { row } of sorted) {
    const used = perOwner.get(row.brotherhoodSlug) || 0
    if (used >= perBrotherhood) continue
    perOwner.set(row.brotherhoodSlug, used + 1)
    cards.push({
      id: row.id,
      title: row.title,
      year: Number(row.year) || null,
      brotherhood: row.brotherhoodName || '',
      // La ficha de la Hermandad, en su apartado de estrenos (en la calle).
      href: `/hermandades/${row.brotherhoodSlug}#estrenos-recientes`,
      color: row.color || '#112339',
      photo: row.photo?.src ? row.photo : null,
    })
    if (cards.length >= limit) break
  }
  return cards
}
