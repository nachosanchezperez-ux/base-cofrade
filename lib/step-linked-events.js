import { councilViaCrucisEditions, councilNextEdition } from './via-crucis-consejo.js'

// Canonical image slugs verified against the published brotherhood-image relations.
// A designation concerns the image, not every paso of the hermandad.
const councilImageSlugByYear = Object.freeze({
  "1976": "cristo-misericordias-santa-cruz",
  "1977": "santisimo-cristo-fundacion-negritos",
  "1978": "santisimo-cristo-expiracion-cachorro",
  "1979": "nuestro-padre-jesus-del-gran-poder-sevilla",
  "1980": "santisimo-cristo-amor-sevilla",
  "1981": "nuestro-padre-jesus-pasion-sevilla",
  "1982": "santisimo-cristo-vera-cruz-sevilla",
  "1983": "nuestro-padre-jesus-nazareno-silencio-sevilla",
  "1984": "santisimo-cristo-caridad-santa-marta-sevilla",
  "1985": "santisimo-cristo-de-la-misericordia",
  "1986": "santisimo-cristo-yacente-santo-entierro-sevilla",
  "1987": "nuestro-padre-jesus-del-gran-poder-sevilla",
  "1988": "maria-santisima-soledad-san-lorenzo-sevilla",
  "1989": "santisimo-cristo-salud-san-bernardo",
  "1990": "nuestro-padre-jesus-silencio-amargura",
  "1991": "cristo-de-la-sangre",
  "1992": "nuestro-padre-jesus-tres-caidas-san-isidoro-sevilla",
  "1993": "nuestro-padre-jesus-cautivo-santa-genoveva",
  "1994": "nuestro-padre-jesus-nazareno-la-o-sevilla",
  "1995": "nuestro-padre-jesus-penas-san-roque",
  "1996": "santisimo-cristo-descendimiento-quinta-angustia",
  "1997": "nuestro-padre-jesus-sentencia-macarena",
  "1998": "santisimo-cristo-providencia-servitas-sevilla",
  "1999": "santisimo-cristo-de-burgos-sevilla",
  "2000": "nuestro-padre-jesus-salud-buen-viaje-san-esteban",
  "2001": "santisimo-cristo-calvario-sevilla",
  "2002": "nuestro-padre-jesus-descendido-cruz-sagrada-mortaja",
  "2003": "santisimo-cristo-buena-muerte-estudiantes-sevilla",
  "2004": "nuestro-padre-jesus-penas-san-vicente",
  "2005": "nuestro-padre-jesus-penas-estrella-sevilla",
  "2006": "santisimo-cristo-tres-caidas-esperanza-triana",
  "2007": "nuestro-padre-jesus-cruz-hombro-valle",
  "2008": "santisimo-cristo-buen-fin-sevilla",
  "2009": "nuestro-padre-jesus-salud-gitanos-sevilla",
  "2010": "santisimo-cristo-salud-carreteria",
  "2011": "nuestro-padre-jesus-soberano-poder-san-gonzalo",
  "2012": "nuestro-padre-jesus-salud-candelaria-sevilla",
  "2014": "santisimo-cristo-expiracion-museo-sevilla",
  "2015": "santisimo-cristo-de-la-humildad-y-paciencia",
  "2016": "santisimo-cristo-cinco-llagas-trinidad-sevilla",
  "2017": "senor-oracion-huerto-monte-sion-sevilla",
  "2018": "nuestro-padre-jesus-cautivo-ante-pilato-torreblanca",
  "2019": "santisimo-cristo-conversion-buen-ladron-montserrat",
  "2020": "nuestro-padre-jesus-salud-gitanos-sevilla",
  "2021": "santisimo-cristo-corona-sevilla",
  "2022": "nuestro-padre-jesus-soberano-poder-prendimiento-panaderos",
  "2023": "santisimo-cristo-almas-javieres-sevilla",
  "2024": "nuestro-padre-jesus-redencion-beso-judas",
  "2025": "santisimo-cristo-yacente-santo-entierro-sevilla",
  "2026": "santisimo-cristo-buena-muerte-hiniesta",
  "2027": "santisimo-cristo-exaltacion-sevilla"
})

const imageRoles = new Set(['processional_image', 'presiding_image', 'secondary_image', 'titular', 'titular_procesional', 'titular procesional', 'titular_trasladada', 'imagen titular'])
const stepRoles = new Set(['processional_step', 'paso_procesional', 'processional_support'])
const statusLabels = {
  held: 'Celebrado',
  announced: 'Anunciado',
  cancelled: 'Cancelado',
  canceled: 'Cancelado',
  suspended: 'Suspendido',
  postponed: 'Aplazado',
}
const clean = (value) => String(value || '').trim()
const normalize = (value) => clean(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export function stepEventTimeline({ stepId, images = [], brotherhoodSlug, links = [], outings = [] }) {
  const imageById = new Map(images.map((image) => [image.id, image]))
  const linksByOuting = new Map()
  for (const link of links) {
    const role = normalize(link.role)
    const image = imageById.get(link.entity_id)
    if (!(image && imageRoles.has(role)) && !(link.entity_id === stepId && stepRoles.has(role))) continue
    const item = linksByOuting.get(link.outing_id) || { participants: new Map(), step: false }
    if (image) item.participants.set(image.id, { id: image.id, name: image.nombre, slug: image.slug })
    else item.step = true
    linksByOuting.set(link.outing_id, item)
  }

  const events = new Map()
  for (const outing of outings) {
    const link = linksByOuting.get(outing.id)
    if (!link || outing.status !== 'published' || outing.character !== 'extraordinary') continue
    const participants = [...link.participants.values()]
    const year = outing.year || Number(clean(outing.outing_date).slice(0, 4)) || null
    const isCouncil = /via\s*crucis/.test(normalize(`${outing.title} ${outing.outing_type}`)) &&
      /consejo|de las cofradias|de las hermandades/.test(normalize(`${outing.title} ${outing.reason}`))
    events.set(outing.id, {
      id: outing.id, title: outing.title, type: outing.outing_type, date: outing.outing_date || '', year,
      description: clean(outing.reason || outing.public_notes || outing.description),
      status: statusLabels[outing.event_status] || '',
      participants, step: link.step, isCouncil,
      href: outing.slug ? `/extraordinarias/${outing.slug}` : '',
    })
  }

  for (const edition of [...councilViaCrucisEditions, councilNextEdition]) {
    if (edition.brotherhoodSlug !== brotherhoodSlug) continue
    const image = images.find((item) => item.slug === councilImageSlugByYear[edition.year])
    if (!image) continue
    const existing = [...events.values()].find((item) =>
      item.isCouncil && item.year === edition.year && item.participants.some((participant) => participant.id === image.id))
    const status = edition.status === 'designada' ? 'Designada' : edition.status === 'celebrado_sin_traslado' ? 'Celebrado sin traslado' : 'Celebrado'
    if (existing) {
      existing.status = status
      existing.sourceUrl = edition.sourceUrl
      // No afirmar que el paso actual salió a la calle si solo consta la designación de la imagen.
      if (edition.status === 'celebrado_sin_traslado') existing.step = false
      continue
    }
    events.set(`consejo-${edition.year}-${image.id}`, {
      id: `consejo-${edition.year}-${image.id}`,
      title: 'Vía Crucis del Consejo de Hermandades de Sevilla',
      type: 'Vía Crucis del Consejo', date: edition.date || '', year: edition.year,
      description: edition.status === 'celebrado_sin_traslado'
        ? 'La imagen presidió el rezo en la Catedral, sin traslado procesional.'
        : edition.status === 'designada' ? 'Imagen designada para presidir el rezo.' : 'Imagen que presidió el rezo.',
      status, participants: [{ id: image.id, name: image.nombre, slug: image.slug }],
      step: false, isCouncil: true, href: '/via-crucis-sevilla', sourceUrl: edition.sourceUrl,
    })
  }
  return [...events.values()].sort((a, b) => (b.date || `${b.year || '0000'}-00-00`).localeCompare(a.date || `${a.year || '0000'}-00-00`) || a.title.localeCompare(b.title, 'es'))
}
