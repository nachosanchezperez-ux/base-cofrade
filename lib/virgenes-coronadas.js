// Vírgenes Coronadas de la provincia de Sevilla: lectura pública de los
// acontecimientos de coronación (`events`) agrupados por imagen.
//
// Fuente de verdad: cada coronación es un acontecimiento con
//   · `entity_relations` involves → image (la imagen coronada),
//   · `entity_relations` officiated_by → agent (el prelado que la coronó),
//   · `events.brotherhood_entity_id` y `events.municipality_id`.
// Una imagen puede tener varios actos: una coronación litúrgica o popular y,
// años después, su reconocimiento canónico. Aquí solo se clasifican y agrupan.

export const VIRGENES_CORONADAS_PATH = '/virgenes-coronadas'

// Tipos con los que se cargan hoy las coronaciones (con o sin mayúsculas) y
// los del trámite previo (apertura del expediente), que no son coronación pero
// sitúan a la imagen en el camino hacia ella.
export const CORONATION_EVENT_TYPE_PATTERNS = ['Coronaci%', 'Reconocimiento canónico%', '%expediente%coronaci%', 'Inicio%coronaci%', 'Apertura%coronaci%', 'Solicitud%coronaci%', 'Cabildo%coronaci%']

// Tipos que ofrece la edición rápida desde la página (lápiz). Los dos
// primeros son trámites (expediente y cabildo): no cuentan como coronación.
export const CORONATION_EDITABLE_TYPES = Object.freeze([
  'Inicio de expediente de coronación',
  'Cabildo de propuesta de coronación',
  'Coronación canónica',
  'Coronación pontificia',
  'Coronación litúrgica',
  'Coronación popular',
  'Reconocimiento canónico de coronación',
])
export const CORONATION_PROCESS_TYPE = CORONATION_EDITABLE_TYPES[0]

export const CORONATION_KINDS = Object.freeze({
  pontificia: { key: 'pontificia', label: 'Pontificia', act: 'Coronación pontificia' },
  canonica: { key: 'canonica', label: 'Canónica', act: 'Coronación canónica' },
  reconocimiento: { key: 'reconocimiento', label: 'Canónica', act: 'Reconocimiento canónico' },
  liturgica: { key: 'liturgica', label: 'Litúrgica', act: 'Coronación litúrgica' },
  popular: { key: 'popular', label: 'Popular', act: 'Coronación popular' },
  coronacion: { key: 'coronacion', label: 'Coronada', act: 'Coronación' },
})

// Trámite: la apertura del expediente (o el acuerdo de iniciarlo). No es una
// coronación ni cuenta en las cifras; la imagen sale en «Camino de la coronación».
export const CORONATION_PROCESS_KIND = Object.freeze({ key: 'tramite', label: 'En trámite', act: 'Inicio del trámite' })

// Rango que marca el sello de la tarjeta: la coronación de mayor rango manda.
const KIND_RANK = { pontificia: 5, canonica: 4, reconocimiento: 4, liturgica: 2, popular: 1, coronacion: 0 }

const DAY_FORMAT = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'Europe/Madrid',
})

function clean(value) {
  return String(value || '').replace(/\s+/g, ' ').trim()
}

function fold(value) {
  return clean(value).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

// Clasifica un acontecimiento por su tipo y, si el tipo es genérico, por su
// nombre. Devuelve null para lo que no es un acto de coronación (breves,
// inicio de expediente…), que no debe contarse como coronación.
export function classifyCoronation({ event_type: type = '', name = '' } = {}) {
  const typeKey = fold(type)
  const nameKey = fold(name)
  const both = `${typeKey} ${nameKey}`

  // Fases previas (breve pontificio, expediente, inicio del proceso): no son
  // coronaciones aunque se hayan cargado con un tipo de coronación.
  if (/\bbreve\b|\bexpediente\b|\bproceso\b|\bsolicitud\b/.test(both)) return null
  if (/reconocimiento|elevacion|convalidacion/.test(both)) return CORONATION_KINDS.reconocimiento
  if (/pontifici/.test(both)) return CORONATION_KINDS.pontificia
  if (/liturgic|episcopal/.test(typeKey)) return CORONATION_KINDS.liturgica
  if (/popular/.test(typeKey)) return CORONATION_KINDS.popular
  if (/canonic/.test(typeKey)) return CORONATION_KINDS.canonica
  if (/^coronacion/.test(typeKey)) {
    if (/canonic/.test(nameKey)) return CORONATION_KINDS.canonica
    if (/imposicion de la corona|liturgic/.test(nameKey)) return CORONATION_KINDS.liturgica
    return CORONATION_KINDS.coronacion
  }
  return null
}

// ¿Es el trámite previo (expediente, inicio del proceso, solicitud)? El breve
// pontificio no entra: es posterior a la concesión y no abre camino visible.
export function isCoronationProcess({ event_type: type = '', name = '' } = {}) {
  const both = `${fold(type)} ${fold(name)}`
  if (!/coronaci/.test(both) || /\bbreve\b/.test(both)) return false
  return /\bexpediente\b|\bproceso\b|\bsolicitud\b|\btramites?\b|\bcabildo\b|\bpropuesta\b/.test(both)
}

// Rótulo del paso previo: el cabildo que vota la propuesta se nombra como tal
// (y, si aún no se ha celebrado, «convocado»); el resto es el inicio del trámite.
export function coronationProcessLabel({ event_type: type = '', name = '', event_status: status = '' } = {}) {
  const isCabildo = /\bcabildo\b/.test(`${fold(type)} ${fold(name)}`)
  const pending = ['announced', 'rescheduled'].includes(status)
  if (isCabildo) return pending ? 'Cabildo de la propuesta · convocado' : 'Cabildo de la propuesta'
  return pending ? 'Inicio del trámite · previsto' : CORONATION_PROCESS_KIND.act
}

// Días que faltan hasta una fecha completa (0 = hoy). Sin día exacto, null.
export function daysUntil(date, today = todayInMadrid()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || '')) || !/^\d{4}-\d{2}-\d{2}$/.test(String(today || ''))) return null
  const diff = Math.round((Date.parse(`${date}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86400000)
  return Number.isFinite(diff) && diff >= 0 ? diff : null
}

export function coronationYear(row = {}) {
  const fromDate = String(row.event_date || '').match(/^\d{4}/)
  if (fromDate) return Number(fromDate[0])
  const fromText = String(row.event_date_text || '').match(/\b(1[89]\d{2}|20\d{2})\b/)
  return fromText ? Number(fromText[0]) : null
}

// Fecha legible: el día completo cuando se conoce; si solo hay año (o mes y
// año) se respeta el texto cargado, sin inventar el resto.
export function coronationDateLabel(row = {}) {
  if (row.event_date && !/^\d{4}$/.test(clean(row.event_date_text))) {
    const date = new Date(`${row.event_date}T12:00:00`)
    if (!Number.isNaN(date.getTime())) return DAY_FORMAT.format(date)
  }
  return clean(row.event_date_text) || (row.event_date ? String(row.event_date).slice(0, 4) : '')
}

// Fecha de hoy en Madrid (AAAA-MM-DD), para separar lo previsto de lo pasado.
export function todayInMadrid(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

// held: celebrada · upcoming: anunciada y por llegar · unconfirmed: anunciada,
// la fecha ya pasó y aún no consta como celebrada (no se da por hecha).
export function coronationStatus(row = {}, today = todayInMadrid()) {
  if (row.event_status === 'held') return 'held'
  if (['cancelled', 'suspended', 'postponed'].includes(row.event_status)) return row.event_status
  if (!['announced', 'rescheduled'].includes(row.event_status)) return 'unconfirmed'
  if (row.event_status === 'rescheduled' && !row.event_date) return 'unconfirmed'
  if (row.event_date) return row.event_date >= today ? 'upcoming' : 'unconfirmed'
  const year = coronationYear(row)
  return !year || year >= Number(today.slice(0, 4)) ? 'upcoming' : 'unconfirmed'
}

// Música de una coronación: bandas de las salidas de su hermandad del día
// anterior a los ocho días siguientes al acto, si son extraordinarias o se
// titulan como de la coronación (la procesión de alabanzas puede ser días
// después). Una banda que toca en varios tramos se nombra una sola vez.
export const CORONATION_MUSIC_WINDOW = Object.freeze({ before: 1, after: 8 })

function shiftDate(date, days) {
  const value = new Date(`${date}T12:00:00Z`)
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}

export function coronationBands(date, outings = []) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) return []
  const from = shiftDate(date, -CORONATION_MUSIC_WINDOW.before)
  const to = shiftDate(date, CORONATION_MUSIC_WINDOW.after)
  const bands = []
  const seen = new Set()
  const related = outings
    .filter((outing) => outing.date && outing.date >= from && outing.date <= to)
    .filter((outing) => outing.character === 'extraordinary' || /coronaci/i.test(fold(outing.title)))
    .sort((first, second) => first.date.localeCompare(second.date))
  for (const outing of related) {
    for (const band of outing.bands || []) {
      const key = band.id || fold(band.name)
      if (!key || seen.has(key)) continue
      seen.add(key)
      bands.push({ name: band.name, href: band.href || '' })
    }
  }
  return bands
}

function sortKey(act) {
  return act.date || (act.year ? `${act.year}-99-99` : '9999-99-99')
}

/**
 * @param {object} input
 * @param {Array} input.events filas de `events` (+ `name` de su entidad)
 * @param {Map<string, {imageId: string, officiants: Array<{id: string}>}>} input.links por evento
 * @param {Map<string, object>} input.images imágenes publicadas por id {name, slug, cover}
 * @param {Map<string, object>} input.brotherhoods hermandades por id {name, slug, cover, crest, palette, municipalityId}
 * @param {Map<string, object>} input.agents prelados por id {name, slug, published}
 * @param {Map<string, string>} input.municipalities nombres por id
 * @param {Map<string, string>} input.imageBrotherhood hermandad titular por imagen
 * @param {Map<string, Array>} input.outings salidas por hermandad {date, title, character, bands}
 */
export function buildVirgenesCoronadas({
  events = [],
  links = new Map(),
  images = new Map(),
  brotherhoods = new Map(),
  agents = new Map(),
  municipalities = new Map(),
  imageBrotherhood = new Map(),
  outings = new Map(),
  today = todayInMadrid(),
} = {}) {
  const groups = new Map()

  for (const row of events) {
    const kind = classifyCoronation(row) || (isCoronationProcess(row) ? CORONATION_PROCESS_KIND : null)
    if (!kind) continue
    const isProcess = kind.key === CORONATION_PROCESS_KIND.key
    const link = links.get(row.entity_id) || {}
    const image = link.imageId ? images.get(link.imageId) : null
    // Sin imagen publicada no hay a quién atribuir la coronación.
    if (!image) continue

    const brotherhoodId = row.brotherhood_entity_id || imageBrotherhood.get(link.imageId) || null
    const brotherhood = brotherhoodId ? brotherhoods.get(brotherhoodId) || null : null
    const municipalityId = row.municipality_id || brotherhood?.municipalityId || null
    const officiants = (link.officiants || [])
      .map(({ id }) => agents.get(id))
      .filter(Boolean)
      .map((agent) => ({
        id: agent.id,
        name: agent.name,
        href: agent.published && agent.slug ? `/autores/${agent.slug}` : '',
      }))

    const act = {
      id: row.entity_id,
      kind: kind.key,
      label: isProcess ? coronationProcessLabel(row) : kind.act,
      date: row.event_date || '',
      year: coronationYear(row),
      dateLabel: coronationDateLabel(row),
      isAnnounced: ['announced', 'rescheduled'].includes(row.event_status),
      // Trámite vivo: «process»; si se cancela o suspende, se respeta.
      status: isProcess
        ? (['cancelled', 'suspended'].includes(row.event_status) ? row.event_status : 'process')
        : coronationStatus(row, today),
      place: clean(row.location_text),
      officiants: isProcess ? [] : officiants,
      bands: !isProcess && brotherhoodId ? coronationBands(row.event_date, outings.get(brotherhoodId) || []) : [],
    }
    act.daysLeft = act.status === 'upcoming' ? daysUntil(act.date, today) : null

    if (!groups.has(link.imageId)) {
      groups.set(link.imageId, {
        id: link.imageId,
        name: image.name,
        // Ficha aún en revisión: se nombra, pero no se enlaza.
        href: image.slug && image.published !== false ? `/imagenes/${image.slug}` : '',
        photo: image.cover || brotherhood?.cover || null,
        crest: brotherhood?.crest || '',
        palette: brotherhood?.palette || null,
        brotherhood: brotherhood
          ? { id: brotherhoodId, name: brotherhood.name, href: brotherhood.slug ? `/hermandades/${brotherhood.slug}` : '' }
          : null,
        municipality: municipalityId ? municipalities.get(municipalityId) || '' : '',
        custodian: image.custodian || '',
        acts: [],
      })
    }
    const group = groups.get(link.imageId)
    if (!group.municipality && municipalityId) group.municipality = municipalities.get(municipalityId) || ''
    group.acts.push(act)
  }

  const eligible = (act) => ['held', 'upcoming', 'unconfirmed'].includes(act.status)
  const isProcessAct = (act) => act.kind === CORONATION_PROCESS_KIND.key
  const sortActs = (acts) => acts.sort((first, second) => sortKey(first).localeCompare(sortKey(second)))

  // Camino de la coronación: expediente abierto y aún sin coronación anunciada
  // ni celebrada. En cuanto se anuncia la fecha, la imagen pasa a «Próximas».
  const inProcess = [...groups.values()]
    .filter((group) => !group.acts.some((act) => !isProcessAct(act) && eligible(act)))
    .filter((group) => group.acts.some((act) => isProcessAct(act) && act.status === 'process'))
    .map((group) => {
      const acts = sortActs(group.acts.filter((act) => isProcessAct(act) && act.status === 'process'))
      const last = acts.at(-1)
      return {
        ...group,
        acts,
        kind: CORONATION_PROCESS_KIND.key,
        kindLabel: CORONATION_PROCESS_KIND.label,
        year: last.year,
        isUpcoming: false,
        isInProcess: true,
        officiants: [],
      }
    })
    .sort((first, second) => sortKey(second.acts.at(-1)).localeCompare(sortKey(first.acts.at(-1))) || first.name.localeCompare(second.name, 'es'))

  const items = [...groups.values()].filter((group) => group.acts.some((act) => !isProcessAct(act) && eligible(act))).map((group) => {
    const coronationActs = group.acts.filter((act) => !isProcessAct(act))
    const held = coronationActs.filter((act) => act.status === 'held')
    // Ya coronada: el trámite es historia y no se repite en la tarjeta. Si la
    // coronación solo está anunciada, el expediente sigue a la vista.
    const acts = sortActs(held.length ? coronationActs : group.acts.filter((act) => !isProcessAct(act) || act.status === 'process'))
    const settled = coronationActs.filter((act) => act.status === 'unconfirmed')
    const top = (held.length ? held : settled.length ? settled : coronationActs.filter(eligible))
      .reduce((best, act) => (KIND_RANK[act.kind] > KIND_RANK[best.kind] ? act : best))
    // El año de referencia es el de la coronación de mayor rango ya celebrada
    // (la canónica cuando existe); si todo está anunciado, el de la anunciada.
    const officiants = []
    for (const act of acts) {
      for (const officiant of act.officiants) {
        if (!officiants.some((entry) => entry.id === officiant.id)) officiants.push(officiant)
      }
    }
    return {
      ...group,
      acts,
      kind: top.kind,
      kindLabel: CORONATION_KINDS[top.kind].label,
      year: top.year,
      // Próxima: nada celebrado y al menos un acto por llegar.
      isUpcoming: held.length === 0 && coronationActs.some((act) => act.status === 'upcoming'),
      isInProcess: false,
      officiants,
    }
  })

  const nextAct = (item) => item.acts.find((act) => act.status === 'upcoming') || item.acts[0]
  const upcoming = items
    .filter((item) => item.isUpcoming)
    .sort((first, second) => sortKey(nextAct(first)).localeCompare(sortKey(nextAct(second))))
  const crowned = items
    .filter((item) => !item.isUpcoming)
    .sort((first, second) => (
      (second.year || 0) - (first.year || 0)
      || sortKey(second.acts.at(-1)).localeCompare(sortKey(first.acts.at(-1)))
      || first.name.localeCompare(second.name, 'es')
    ))

  const municipalityOptions = [...new Set(crowned.map((item) => item.municipality).filter(Boolean))]
    .sort((first, second) => (first === 'Sevilla' ? -1 : second === 'Sevilla' ? 1 : first.localeCompare(second, 'es')))
    .map((name) => ({ value: name, label: name, count: crowned.filter((item) => item.municipality === name).length }))

  const officiantCounts = new Map()
  for (const item of crowned) {
    for (const act of item.acts) {
      for (const officiant of act.officiants) {
        const entry = officiantCounts.get(officiant.id) || { ...officiant, images: new Set() }
        entry.images.add(item.id)
        officiantCounts.set(officiant.id, entry)
      }
    }
  }
  const officiantOptions = [...officiantCounts.values()]
    .map(({ images: crownedImages, ...officiant }) => ({ ...officiant, count: crownedImages.size }))
    .sort((first, second) => second.count - first.count || first.name.localeCompare(second.name, 'es'))

  const years = crowned.map((item) => item.year).filter(Boolean)

  return {
    upcoming,
    inProcess,
    crowned,
    filters: {
      municipalities: municipalityOptions,
      kinds: ['pontificia', 'canonica', 'liturgica', 'popular']
        .map((key) => ({ value: key, label: CORONATION_KINDS[key].label, count: crowned.filter((item) => item.kind === key || (key === 'canonica' && item.kind === 'reconocimiento')).length }))
        .filter((option) => option.count),
      officiants: officiantOptions,
    },
    stats: {
      count: crowned.length,
      municipalityCount: municipalityOptions.length,
      firstYear: years.length ? Math.min(...years) : null,
      lastYear: years.length ? Math.max(...years) : null,
    },
  }
}
