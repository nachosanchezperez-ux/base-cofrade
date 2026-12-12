// Cortejo visual (HC-CORTEJO-VISUAL-01): reglas comunes de la ficha («En la
// calle») y del Programa de Mano para ordenar lo que pasa por la calle sin
// inventar nada.
//
// No existe un orden procesional oficial en la base (ver la Tarea 15): por eso
//  · la Cruz de Guía abre el cortejo, salvo excepciones documentadas;
//  · los nazarenos van delante del paso al que corresponde su hábito
//    (lib/brotherhood-habits.js · habitsBeforeSteps);
//  · una insignia solo se coloca delante de un paso cuando su ficha de
//    Patrimonio dice en qué cortejo sale; si no, se muestra aparte, como
//    «sin orden documentado»;
//  · los pasos siguen orderBrotherhoodSteps, con su banda.
// Con dos cofradías el mismo día (El Amor: la Borriquita por la mañana y el
// Amor por la tarde), cada una es un cortejo propio, separado según las
// imágenes que sus salidas llevan a la calle.
// Este módulo es puro: lo usan la ficha y el programa.

function normalized(value = '') {
  return String(value || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

// --- Insignias -------------------------------------------------------------

const INSIGNIA_TYPE = /\b(insignias?|senatus|gui[oó]n|guion|bander(a|in|ines|as)|estandarte|libro de reglas|simpecado|bocinas?|relicarios?|ostensorio|cruz parroquial|faroles|cirial(es)?|varas?|sine labe|banderin)\b/
const INSIGNIA_NAME = /^(senatus|gui[oó]n|bandera|banderin|estandarte|libro de reglas|simpecado|bocinas|cruz parroquial|relicario)\b/

// Cruz de Guía aparte: tiene su propia tarjeta.
export function isInsigniaPiece(piece = {}) {
  if (!piece?.id || piece.actual === false) return false
  const type = normalized(piece.tipo || piece.type)
  const name = normalized(piece.nombre || piece.name)
  if (/^cruz de guia\b/.test(type) || /^cruz de guia\b/.test(name)) return false
  if (/\bpaso\b|canastilla|manto|saya|palio|respiradero|peana|candel|varal|jarra|llamador|potencia|corona|toca|copla|musica|marcha/.test(type)) return false
  return INSIGNIA_TYPE.test(type) || INSIGNIA_NAME.test(name)
}

// Pares de palabras con contenido («sagrado decreto», «cinco llagas»): así se
// reconoce el paso en «Procesiona en el cortejo del Sagrado Decreto».
const STOPWORDS = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'y', 'en', 'a', 'al', 'su', 'paso', 'cortejo', 'procesiona', 'sale', 'desde', 'nuestro', 'nuestra', 'padre', 'senor', 'senora', 'maria', 'santisimo', 'santisima', 'stmo', 'stma'])

function contentPairs(value = '') {
  const words = normalized(value).replace(/[^a-z0-9 ]+/g, ' ').split(' ').filter((word) => word && !STOPWORDS.has(word) && !/^\d+$/.test(word))
  const pairs = new Set()
  for (let index = 0; index < words.length - 1; index += 1) pairs.add(`${words[index]} ${words[index + 1]}`)
  return pairs
}

function stepPairs(step = {}) {
  const pairs = contentPairs(step.nombre || step.name)
  for (const image of step.images || step.imagenesDetalle || []) {
    if (image && typeof image === 'object') for (const pair of contentPairs(image.nombre || image.name)) pairs.add(pair)
  }
  return pairs
}

// Reparte las insignias documentadas: delante de su paso si su ficha lo dice
// sin ambigüedad («cortejo del Sagrado Decreto»), o sin colocar.
export function placeInsignias(pieces = [], steps = []) {
  const byStep = {}
  const unplaced = []
  const insignias = pieces.filter(isInsigniaPiece)
    .sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0))
  const keyed = steps.map((step) => ({ step, pairs: stepPairs(step) }))
  for (const piece of insignias) {
    const usage = contentPairs(piece.uso || piece.usage || '')
    const matches = usage.size
      ? keyed.filter(({ pairs }) => [...pairs].some((pair) => usage.has(pair))).map(({ step }) => step)
      : []
    if (matches.length === 1) (byStep[matches[0].id] ||= []).push(piece)
    else unplaced.push(piece)
  }
  return { byStep, unplaced }
}

// Lo que se pinta de una insignia: nombre, foto de Patrimonio, autor y año.
export function insigniaCard(piece = {}) {
  const authors = (piece.agentes || [])
    .filter((agent) => agent?.nombre && !/restaur|conservaci/i.test(`${agent.intervencion || ''} ${agent.rol || ''}`))
    .map((agent) => agent.nombre)
  return {
    id: piece.id,
    slug: piece.slug || '',
    name: piece.nombre || piece.name || '',
    type: piece.tipo || '',
    meta: [[...new Set(authors)].join(', '), piece.fecha].filter(Boolean).join(' · '),
    photo: piece.imagen?.src ? { path: piece.imagen.src, alt: piece.imagen.alt || piece.nombre || '', credit: piece.imagen.autor || '' } : null,
    anchor: piece.slug ? `#pieza-${piece.slug}` : '#patrimonio',
  }
}

// --- Varias cofradías el mismo día (El Amor) -------------------------------

function isPenitenceOuting(outing = {}) {
  return /penitencia/.test(normalized(`${outing.tipo || ''} ${outing.nombre || ''}`))
    && outing.caracter !== 'Extraordinaria'
}

function stepImageIds(step = {}) {
  const fromDetail = (step.imagenesDetalle || []).map((image) => image?.id)
  const fromIds = (step.imagenes || []).map((image) => (typeof image === 'object' ? image?.id : image))
  const fromImages = (step.images || []).map((image) => image?.id)
  return new Set([...fromDetail, ...fromIds, ...fromImages].filter(Boolean))
}

// «La Borriquita · Estación de Penitencia 2026» → «La Borriquita».
export function cortejoTitle(outingName = '') {
  const head = String(outingName || '').split(' · ')[0].trim()
  return /estaci[oó]n de penitencia/i.test(head) ? '' : head
}

// El Amor: una sola Cruz de Guía, en la Borriquita; la salida nocturna
// comienza con cruz alzada. Regla facilitada por el responsable editorial.
// No se infiere por el número de pasos ni por el nombre del cortejo principal.
export function cortejoOpening(brotherhoodSlug = '', outingTitle = '') {
  if (brotherhoodSlug !== 'hermandad-del-amor') return null
  const title = normalized(outingTitle)
  if (/\bborriquita\b/.test(title)) return 'cruz-de-guia'
  if (/\bamor\b/.test(title)) return 'cruz-alzada'
  return null
}

// Devuelve los cortejos en orden de salida: [{ key, title, time, year, steps, main, opening }].
// Solo separa cuando dos o más estaciones de penitencia del mismo día reparten
// sin dudas los pasos por las imágenes que llevan; si no, un único cortejo.
export function splitCortejos({ steps = [], outings = [], brotherhoodName = '', brotherhoodSlug = '' } = {}) {
  const single = [{ key: 'cortejo', title: '', time: '', steps, main: true }]
  const penitential = steps.filter((step) => !step.separateProcession)
  if (penitential.length < 2) return single

  const candidates = outings.filter((outing) => isPenitenceOuting(outing) && outing.fecha && (outing.imagenIds || []).length)
  const byDate = new Map()
  for (const outing of candidates) {
    if (!byDate.has(outing.fecha)) byDate.set(outing.fecha, [])
    byDate.get(outing.fecha).push(outing)
  }
  // La fecha más reciente con dos o más salidas que llevan imágenes.
  const date = [...byDate.keys()].filter((key) => byDate.get(key).length >= 2).sort().at(-1)
  if (!date) return single
  const sameDay = [...byDate.get(date)].sort((a, b) => String(a.hora || '99').localeCompare(String(b.hora || '99')))

  const owner = new Map()
  for (const step of penitential) {
    const ids = stepImageIds(step)
    const owners = sameDay.filter((outing) => outing.imagenIds.some((id) => ids.has(id)))
    if (owners.length !== 1) return single
    owner.set(step.id, owners[0].id)
  }
  const groups = sameDay
    .map((outing) => ({ outing, steps: penitential.filter((step) => owner.get(step.id) === outing.id) }))
    .filter((group) => group.steps.length)
  if (groups.length < 2) return single

  // El cortejo principal (para insignias sin puesto documentado):
  // el que se llama como ella o, si no, el que más pasos saca.
  const name = normalized(brotherhoodName).replace(/^(hermandad|cofradia) (de la|del|de los|de las|de) /, '')
  const titled = groups.map((group) => ({ ...group, title: cortejoTitle(group.outing.nombre) }))
  let mainIndex = titled.findIndex((group) => name && normalized(group.title).replace(/^(la|el|los|las) /, '') === name.replace(/^(la|el|los|las) /, ''))
  if (mainIndex < 0) mainIndex = titled.reduce((best, group, index) => (group.steps.length > titled[best].steps.length ? index : best), 0)

  const others = steps.filter((step) => step.separateProcession)
  return titled.map((group, index) => ({
    key: `cortejo-${group.outing.id}`,
    title: group.title,
    time: group.outing.hora || '',
    year: String(group.outing.fecha || '').slice(0, 4),
    steps: index === titled.length - 1 ? [...group.steps, ...others] : group.steps,
    main: index === mainIndex,
    opening: cortejoOpening(brotherhoodSlug, group.outing.nombre),
  }))
}

// Una línea para el programa: «Autor: Manuel Seco Velasco · 1955 · Plata».
// card = crossGuideCardData(…) (lib/brotherhood-cross-guide.js).
export function crossGuideSummary(card) {
  if (!card || card.empty) return ''
  const makers = (card.authors || []).filter((author) => author.role !== 'design').map((author) => author.name)
  const designers = (card.authors || []).filter((author) => author.role === 'design').map((author) => author.name)
  return [
    makers.length ? `${makers.length > 1 ? 'Autores' : 'Autor'}: ${makers.join(', ')}` : '',
    designers.length ? `diseño de ${designers.join(', ')}` : '',
    card.date,
    card.materials,
  ].filter(Boolean).join(' · ')
}

// Color de texto del cortejo: el principal de la Hermandad salvo que sea tan
// claro que no se lea sobre blanco (La Macarena, #D8C8A8); entonces su tono
// oscuro. Misma regla de luminancia que el Programa de Mano (accentColor).
export function cortejoInkColor(primary = '', dark = '') {
  const match = String(primary || '').trim().match(/^#?([0-9a-f]{6})$/i)
  if (!match) return primary || dark || ''
  const value = parseInt(match[1], 16)
  const luminance = (0.299 * ((value >> 16) & 255)) + (0.587 * ((value >> 8) & 255)) + (0.114 * (value & 255))
  return luminance > 150 ? (dark || '#112339') : `#${match[1].toUpperCase()}`
}
