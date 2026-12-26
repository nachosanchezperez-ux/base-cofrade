// HC-AUTOMATION-01 · Vigía de fuentes: extracción por reglas, sin IA ni OCR.
//
// Convierte una publicación de una web oficial (título + texto) en registros del
// contrato hilo-cofrade/ingesta/v1, el mismo que usa Panel → Datos → Ingesta
// estructurada. Todo lo que no se puede leer con seguridad se deja fuera: mejor
// una propuesta incompleta que un dato inventado. El texto es siempre dato, nunca
// instrucciones.

import { createHash } from 'node:crypto'

export const WATCH_VERSION = 1

const MONTHS = {
  enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7,
  agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12,
}
const MONTH_RE = Object.keys(MONTHS).join('|')

export function normalizeText(value = '') {
  return String(value).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

export function stripHtml(html = '') {
  return String(html)
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|li|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#8217;|&#039;|&rsquo;/g, '’')
    .replace(/&#8211;|&ndash;/g, '–')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/\n\s+/g, '\n')
    .trim()
}

// Orden: lo más específico primero. Cada regla dice qué registro del contrato
// produce. «noticia» no genera propuesta: solo se cuenta.
const KIND_RULES = [
  { kind: 'iguala', subtype: 'muda', re: /\bmudas?\b|\bmuda de\b/ },
  { kind: 'iguala', subtype: 'retranqueo', re: /\bretranqueo/ },
  { kind: 'iguala', subtype: 'desarma', re: /\bdesarmas?\b/ },
  { kind: 'iguala', subtype: 'iguala', re: /\bigualas?\b|\bigualá|\bigualacion/ },
  { kind: 'iguala', subtype: 'ensayo', re: /\bensayos? (de|del|para) (costaleros|cuadrilla|paso|misterio|palio|cristo)|\bensayos? de costaler/ },
  { kind: 'concierto', subtype: 'certamen', re: /\bcertamen/ },
  { kind: 'concierto', subtype: 'concierto', re: /\bconcierto/ },
  { kind: 'concierto', subtype: 'presentacion', re: /\bpresentacion (de la|del) (marcha|cartel|disco)/ },
  { kind: 'culto', cult: 'Besamanos', re: /\bbesamanos\b/ },
  { kind: 'culto', cult: 'Besapiés', re: /\bbesapies\b/ },
  { kind: 'culto', cult: 'Quinario', re: /\bquinario/ },
  { kind: 'culto', cult: 'Septenario', re: /\bseptenario/ },
  { kind: 'culto', cult: 'Triduo', re: /\btriduo/ },
  { kind: 'culto', cult: 'Novena', re: /\bnovena\b/ },
  { kind: 'culto', cult: 'Función Principal', re: /\bfuncion principal/ },
  { kind: 'procesion', outing: 'Rosario de la Aurora', re: /\brosario de la aurora/ },
  { kind: 'procesion', outing: 'Traslado', re: /\btraslado\b/ },
  { kind: 'procesion', outing: 'Vía Crucis', re: /\bvia ?crucis/ },
  { kind: 'procesion', outing: 'Procesión de Gloria', re: /\bprocesion de gloria|\bsalida procesional|\bprocesion (de|del|con) (nuestr|la |el |su )/ },
]

const CHANGE_RULES = [
  // Sin «cancela» (la reja de una capilla) ni negaciones («no se suspende»).
  { change: 'cancelacion', re: /(?<!\bno (?:se |queda |quedan )?)\b(suspendid|suspension|suspende|cancelad|cancelacion|se cancela|anulad[oa]s? (?:el|la|los|las)|queda[n]? anulad|no se celebrar|queda sin efecto)/ },
  { change: 'rectificacion', re: /\b(aplaz|se traslada al|nueva fecha|nuevo horario|cambio de (hora|horario|fecha|lugar|ubicacion|recorrido|itinerario)|nuevo (recorrido|itinerario)|rectific|modificacion de|fe de erratas)/ },
]

export function classify(title = '', body = '') {
  const head = normalizeText(title)
  const text = normalizeText(`${title}\n${body}`)
  // El título manda; si el título no dice nada, se mira el cuerpo.
  const inTitle = KIND_RULES.find((candidate) => candidate.re.test(head))
  const rule = inTitle || KIND_RULES.find((candidate) => candidate.re.test(text))
  const change = CHANGE_RULES.find((candidate) => candidate.re.test(text))?.change || ''
  return rule ? { ...rule, re: undefined, change, from: inTitle ? 'title' : 'body' } : { kind: 'noticia', change }
}

function pad(value) {
  return String(value).padStart(2, '0')
}

function validDate(year, month, day) {
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

function inferYear(month, day, published) {
  // Sin año: la siguiente aparición desde una semana antes de publicarse.
  const base = new Date(`${published}T12:00:00Z`)
  for (const year of [base.getUTCFullYear(), base.getUTCFullYear() + 1]) {
    if (!validDate(year, month, day)) continue
    const candidate = new Date(Date.UTC(year, month - 1, day, 12))
    if (candidate - base >= -7 * 86400000) return year
  }
  return null
}

// Devuelve las fechas en orden de aparición, con la posición donde empiezan.
export function findDates(text = '', published = new Date().toISOString().slice(0, 10)) {
  const source = normalizeText(text)
  const found = []
  const push = (index, year, month, day, raw) => {
    if (!year || !validDate(year, month, day)) return
    found.push({ index, date: `${year}-${pad(month)}-${pad(day)}`, raw })
  }
  // «del 17 al 19 de diciembre», «días 17, 18 y 19 de diciembre»
  const range = new RegExp(`\\b(?:del|dias?)\\s+(\\d{1,2})(?:\\s*(?:,|al|y)\\s*\\d{1,2})*\\s*(?:,|al|y)\\s*(\\d{1,2})\\s+de\\s+(${MONTH_RE})(?:\\s+de\\s+(\\d{4}))?`, 'g')
  for (const match of source.matchAll(range)) {
    const month = MONTHS[match[3]]
    const year = match[4] ? Number(match[4]) : inferYear(month, Number(match[1]), published)
    if (!year) continue
    push(match.index, year, month, Number(match[1]), match[0])
    push(match.index + 1, year, month, Number(match[2]), match[0])
  }
  const long = new RegExp(`\\b(\\d{1,2})\\s+de\\s+(${MONTH_RE})(?:\\s+(?:de|del)\\s+(\\d{4}))?`, 'g')
  for (const match of source.matchAll(long)) {
    if (found.some((item) => match.index >= item.index && match.index < item.index + item.raw.length)) continue
    const month = MONTHS[match[2]]
    const year = match[3] ? Number(match[3]) : inferYear(month, Number(match[1]), published)
    push(match.index, year, month, Number(match[1]), match[0])
  }
  for (const match of source.matchAll(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})\b/g)) {
    const year = match[3].length === 2 ? 2000 + Number(match[3]) : Number(match[3])
    push(match.index, year, Number(match[2]), Number(match[1]), match[0])
  }
  return found.sort((a, b) => a.index - b.index)
}

export function findTimes(text = '') {
  const source = normalizeText(text)
  const times = []
  const re = /\ba las\s+(\d{1,2})(?:[:.](\d{2}))?\s*(h\b|horas|hrs?\b)?\s*(de la (?:manana|tarde|noche)|del mediodia)?/g
  for (const match of source.matchAll(re)) {
    let hour = Number(match[1])
    const minute = match[2] ? Number(match[2]) : 0
    if (!match[2] && !match[3] && !match[4]) continue // «a las 3» suelto es ambiguo
    if (/tarde|noche/.test(match[4] || '') && hour < 12) hour += 12
    if (hour > 23 || minute > 59) continue
    times.push({ index: match.index, time: `${pad(hour)}:${pad(minute)}`, raw: match[0] })
  }
  for (const match of source.matchAll(/\b(\d{1,2})[:.](\d{2})\s*(h\b|horas)/g)) {
    if (times.some((item) => Math.abs(item.index - match.index) < 12)) continue
    const hour = Number(match[1])
    const minute = Number(match[2])
    if (hour <= 23 && minute <= 59) times.push({ index: match.index, time: `${pad(hour)}:${pad(minute)}`, raw: match[0] })
  }
  return times.sort((a, b) => a.index - b.index)
}

// Lugar: solo un templo, casa hermandad, teatro… con nombre propio, tal como lo
// escribe la web. «La capilla», sin más, no identifica nada.
const PLACE = /\b(?:en|desde)\s+(?:la|el|los|las|nuestra|nuestro|su)\s+((?:(?:Santa|Real|Insigne)\s+)*(?:Parroquia|Iglesia|Capilla|Bas[ií]lica|Ermita|Convento|Monasterio|Catedral|Colegiata|Santuario|Templo|Casa[- ](?:de\s+)?Hermandad|Teatro|Auditorio|Nave|Plaza|Centro)\b[^.,;:()\n«»"]{0,100})/i
const PLACE_END = /\s+(?:a (?:las|partir|la)|al (?:t[eé]rmino|finalizar)|con|donde|tras|para|por|desde|hasta|en|durante|el (?:pr[oó]ximo|d[ií]a|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)|se|que|dar[aá]|tendr[aá]|ser[aá]|comenzar[aá]|(?:y|e) (?:el|la|los|las|se|a|con|posterior(?:mente)?|que))\s.*$/i

export function findPlace(text = '') {
  const match = String(text).match(PLACE)
  if (!match) return ''
  const place = `${match[1]} `.replace(PLACE_END, '').replace(/\s+/g, ' ').trim().slice(0, 120)
  return /\s|^catedral$/i.test(place) || /^casa-hermandad/i.test(place) ? place : ''
}

// El lugar de una cita: detrás de su fecha (hasta la siguiente) o, si no, en la
// misma frase por delante.
function placeAround(text, index, nextIndex = text.length) {
  const after = findPlace(text.slice(index, Math.min(index + 260, nextIndex)))
  if (after) return after
  const before = text.slice(Math.max(0, index - 200), index)
  return findPlace(before.slice(Math.max(before.lastIndexOf('. '), before.lastIndexOf('\n')) + 1))
}

// Recorrido: solo rotulado («Itinerario: …») y con al menos tres calles.
export function findRoute(text = '') {
  const match = String(text).match(/\b(?:itinerario|recorrido)\b[^:\n]{0,60}:\s*\n?([^\n]{20,1500})/i)
  if (!match) return ''
  const route = match[1].replace(/\s+/g, ' ').replace(/\.\s.*$/, '').replace(/[.\s]+$/, '').trim()
  return route.split(/\s*[,;–—]\s*|\s+-\s+/).filter(Boolean).length >= 3 ? route : ''
}

// ── Avisos para leer ─────────────────────────────────────────────────────────
// Publicaciones que importan pero que no se pueden convertir en un registro sin
// inventar datos (qué banda, qué paso, desde cuándo). Se avisan con su enlace,
// por el título, y las completa una persona.
const NOTICE_RULES = [
  { kind: 'suspension', re: CHANGE_RULES[0].re },
  { kind: 'capataces', re: /\bcapata(?:z|ces|cia)\b|\bequipo de capataces\b/ },
  { kind: 'musica', re: /\bacompanamientos? musical|\bcontratos? (?:musical|con la (?:banda|agrupacion))|\b(?:banda|agrupacion musical|cornetas y tambores)\b.*\b(?:acompanar|renov|contrat|acuerdo|firma|pondra musica|vinculacion|seguira)|\b(?:renov|contrat|acuerdo|firma)\w*\b.*\b(?:banda|agrupacion musical|cornetas)/ },
  { kind: 'recorrido', re: /\b(?:recorrido|itinerario)s?\b/ },
  { kind: 'sede', re: /\bcambio de sede|\bcierre\b.*\b(?:capilla|templo|iglesia|basilica|parroquia)|\breapertura\b.*\b(?:capilla|templo|iglesia|basilica|parroquia)|\btraslado de la (?:sede|hermandad)/ },
  { kind: 'comunicado', re: /\bcomunicado\b|\bnota (?:informativa|oficial|de prensa)|\binforma a sus herman|\baviso\b/ },
]
export const NOTICE_DAYS = 14

export function noticeOf(item, owner, today) {
  const rule = NOTICE_RULES.find((candidate) => candidate.re.test(normalizeText(item.title)))
  if (!rule || !item.published) return null
  if ((Date.parse(today) - Date.parse(item.published)) / 86400000 > NOTICE_DAYS) return null
  return { i: stableId('aviso-leer', itemKey(item)), k: rule.kind, t: item.title.slice(0, 160), u: item.url, o: owner.name, d: item.published }
}

// Convocatorias de cuadrilla: una publicación suele traer varias (igualá,
// primer ensayo, retranqueo… y a veces de dos pasos). Una por cada mención con
// fecha, con el paso más cercano anterior.
const CREW_MENTION = /\b(iguala|primer ensayo|segundo ensayo|tercer ensayo|ultimo ensayo|ensayo|retranqueo|muda|desarma)s?\b/g
const STEP_MENTION = /\bpaso (?:de|del) (misterio|palio|cristo|la virgen|santisimo cristo de (?:la |los |el )?[a-z]+|senor [a-z]+|nuestr[ao] (?:senora|padre) (?:de |del )?(?:la |los |las |el )?[a-z]+)/g

export function findCrewCalls(plain, published, bodyStart = 0) {
  const norm = normalizeText(plain)
  const steps = [...norm.matchAll(STEP_MENTION)].map((match) => ({ index: match.index, end: match.index + match[0].length, label: plain.slice(match.index, match.index + match[0].length) }))
  const mentions = [...norm.matchAll(CREW_MENTION)].filter((match) => match.index >= bodyStart) // el título anuncia, el cuerpo da las citas
  const dates = findDates(plain, published).filter((entry) => entry.index >= bodyStart)
  const calls = []
  // Se recorre cada fecha y se le asigna la convocatoria y el paso que la
  // preceden: así «IGUALÁS · Paso de Misterio: 8 de enero · Paso de Palio:
  // 15 de enero» da dos igualás, y un encabezado («ENSAYOS») seguido de
  // «1.º Ensayo» no duplica la cita.
  dates.forEach((date, position) => {
    const mention = mentions.filter((match) => match.index < date.index).pop()
    if (!mention) return
    const previousDate = position > 0 ? dates[position - 1] : null
    const step = steps.filter((entry) => entry.end <= date.index).pop()
    // Cita directa: la fecha sigue a la palabra, sin otra fecha en medio.
    const direct = date.index - mention.index <= 60 && (!previousDate || previousDate.index < mention.index)
    // Cita por paso: dentro de la misma convocatoria, «Paso de Palio: <fecha>».
    const byStep = step && step.index > mention.index && (!previousDate || step.index > previousDate.index) && date.index - step.end <= 30 && date.index - mention.index <= 400
    if (!direct && !byStep) return
    const nextDate = dates[position + 1]
    const windowEnd = Math.min(date.index + 90, nextDate ? nextDate.index : plain.length)
    const [time] = findTimes(plain.slice(date.index, windowEnd))
    const word = mention[1]
    const subtype = word === 'iguala' ? 'iguala' : word.includes('ensayo') ? 'ensayo' : word
    const anchor = byStep && !direct ? step.index : mention.index
    calls.push({ index: date.index, subtype, date: date.date, time: time?.time || '', step: step?.label || '', place: placeAround(plain, date.index, nextDate?.index), evidence: evidenceAround(plain, anchor, 120, 0) })
  })
  // Una misma cita no se cuenta dos veces.
  return calls.filter((call, position) => calls.findIndex((other) => other.date === call.date && other.subtype === call.subtype && other.step === call.step) === position)
}

function evidenceAround(text, index, size = 220, lead = 60) {
  let start = Math.max(0, index - lead)
  // Empieza en una palabra completa, nunca a mitad.
  if (start > 0) {
    const space = text.indexOf(' ', start)
    if (space !== -1 && space < index) start = space + 1
  }
  return text.slice(start, start + size).replace(/\s+/g, ' ').trim()
}

// La misma publicación puede llegar por la API de WordPress («wp:123») o por
// RSS (guid «?p=123»): el identificador se basa en su dirección canónica para
// que el canal de lectura no cree propuestas duplicadas.
export function canonicalUrl(value = '') {
  try {
    const url = new URL(String(value).trim())
    const host = url.hostname.toLowerCase().replace(/^www\./, '')
    const path = url.pathname.replace(/\/+$/, '') || '/'
    const query = path === '/' ? url.search : ''
    return `${host}${path}${query}`
  } catch {
    return ''
  }
}

function itemKey(item) {
  return canonicalUrl(item.url) || item.guid || item.url
}

export function stableId(...parts) {
  return createHash('sha256').update(parts.map((part) => String(part ?? '')).join('|')).digest('hex').slice(0, 16)
}

// Claves de una cita, a partir de su registro del contrato:
// - event: la cita (publicación + tipo + paso + fecha). La hora queda fuera, para
//   que un cambio de hora se compare con la cita que ya se propuso.
// - slot: lo mismo sin la fecha, para reconocer que la cita ha cambiado de día.
export function eventKeys(record = {}, key = canonicalUrl(record.fuente_url)) {
  const what = [WATCH_VERSION, key, record.tipo, record.subtipo || record.culto || record.salida || '', record.paso || '']
  return { event: stableId(...what, record.fecha || record.fecha_inicio), slot: stableId('slot', ...what) }
}

export function contentHash(item) {
  return stableId(item.title, item.text)
}

// item: { url, guid, title, text, published (AAAA-MM-DD) }
// owner: { type: 'brotherhood' | 'band', name }
// Devuelve una lista: una publicación puede traer varios actos (igualás).
export function extractProposals(item, owner, { today = new Date().toISOString().slice(0, 10), horizonDays = 200 } = {}) {
  const plain = stripHtml(`${item.title}\n${item.text}`)
  const norm = normalizeText(plain)
  const kind = classify(item.title, item.text)
  const base = {
    id: stableId(WATCH_VERSION, itemKey(item), kind.kind),
    sourceUrl: item.url,
    published: item.published,
    title: item.title,
    kind: kind.kind,
    change: kind.change,
    owner,
    reasons: [],
  }
  if (kind.kind === 'noticia') return [{ ...base, status: 'skipped', confidence: 'none', reasons: ['Sin tipo de acto reconocible'] }]
  const inHorizon = (date) => date >= today && (Date.parse(date) - Date.parse(today)) / 86400000 <= horizonDays

  // Confianza justificada: el tipo en el título vale más que en el cuerpo, y
  // una fecha con hora más que sin ella. Cuerpo o cambio → siempre a revisión.
  const finish = (record, { hasTime, extra = [] }) => {
    const reasons = [...extra]
    if (kind.from === 'body') reasons.push('Tipo deducido solo del texto, no del título')
    if (kind.change) reasons.push(kind.change === 'cancelacion' ? 'Posible cancelación: actualizar el acto existente, no crear otro' : 'Posible rectificación: actualizar el acto existente, no crear otro')
    if (!hasTime) reasons.push('Sin hora legible')
    const confidence = kind.from === 'body' ? 'baja' : hasTime ? 'alta' : 'media'
    const { event: eventId, slot } = eventKeys(record, itemKey(item))
    // Conserva los identificadores de las altas ya revisadas. Un aviso explícito
    // en esa misma URL tiene su propia clave, estable entre WordPress y RSS.
    // Dos rectificaciones a horas distintas requieren revisiones independientes.
    const id = kind.change
      ? stableId('aviso-v1', eventId, kind.change, record.hora, record.fecha_fin)
      : eventId
    return {
      ...base,
      id,
      event: eventId,
      slot,
      status: kind.from === 'body' || kind.change ? 'review' : 'candidate',
      confidence,
      reasons,
      record,
    }
  }

  if (kind.kind === 'iguala') {
    if (owner.type !== 'brotherhood') return [{ ...base, status: 'incomplete', confidence: 'none', reasons: ['Igualá publicada por una entidad que no es Hermandad'] }]
    let calls = findCrewCalls(plain, item.published || today, stripHtml(item.title).length + 1)
    if (!calls.length) {
      // El título dice qué es («Igualá del palio») y el cuerpo solo cuándo.
      const [date] = findDates(plain, item.published || today)
      if (date) {
        const time = findTimes(plain).find((entry) => entry.index >= date.index && entry.index - date.index < 160)
        calls = [{ subtype: kind.subtype, date: date.date, time: time?.time || '', step: '', place: placeAround(plain, date.index), evidence: evidenceAround(plain, date.index) }]
      }
    }
    const future = calls.filter((call) => inHorizon(call.date))
    if (!calls.length) return [{ ...base, status: 'incomplete', confidence: 'none', reasons: ['Sin fecha legible junto a la convocatoria'] }]
    if (!future.length) return [{ ...base, status: 'past', confidence: 'none', reasons: [`Fecha ya pasada o fuera del horizonte (${calls[0].date})`] }]
    return future.map((call) => {
      const record = { tipo: 'iguala', subtipo: call.subtype, hermandad: owner.name, fecha: call.date, evidencia: call.evidence, notas: `Detectado por el vigía de fuentes en «${item.title}».` }
      if (call.time) record.hora = call.time
      if (call.step) record.paso = call.step
      if (call.place) record.lugar = call.place
      return finish(record, { hasTime: Boolean(call.time) })
    })
  }

  const dates = findDates(plain, item.published || today)
  const future = dates.filter((entry) => inHorizon(entry.date))
  if (!dates.length) return [{ ...base, status: 'incomplete', confidence: 'none', reasons: ['Sin fecha legible'] }]
  if (!future.length) return [{ ...base, status: 'past', confidence: 'none', reasons: [`Fecha ya pasada o fuera del horizonte (${dates[0].date})`] }]

  const first = future[0]
  const times = findTimes(plain)
  const time = times.find((entry) => entry.index >= first.index && entry.index - first.index < 160)
  const record = { tipo: kind.kind, fecha: first.date, evidencia: evidenceAround(plain, first.index), notas: `Detectado por el vigía de fuentes en «${item.title}».` }
  if (time) record.hora = time.time
  const place = placeAround(plain, first.index)
  if (place) record.lugar = place
  if (owner.type === 'brotherhood') record.hermandad = owner.name
  if (kind.kind === 'culto') {
    record.culto = kind.cult
    delete record.fecha
    record.fecha_inicio = first.date
    const sameRange = future.filter((entry) => entry.raw === first.raw)
    if (sameRange.length > 1) record.fecha_fin = sameRange[sameRange.length - 1].date
  } else if (kind.kind === 'procesion') {
    record.salida = kind.outing
    const route = findRoute(plain)
    if (route) record.recorrido = route
  } else if (kind.kind === 'concierto') {
    record.subtipo = kind.subtype
    if (owner.type === 'band') record.bandas = [owner.name]
    else record.titulo = item.title.slice(0, 150)
  }
  if (!record.hermandad && kind.kind !== 'concierto') {
    return [{ ...base, status: 'incomplete', confidence: 'none', reasons: ['La web pertenece a una entidad que no es Hermandad: falta la Hermandad organizadora'] }]
  }
  return [finish(record, { hasTime: Boolean(time) })]
}

// Compatibilidad: primera propuesta de la publicación.
export function extractProposal(item, owner, options) {
  return extractProposals(item, owner, options)[0]
}

// Documento del contrato para el motor de Ingesta estructurada.
export function toIngestDocument(proposals, sourceTitle = 'Vigía de fuentes') {
  const first = proposals[0]
  return {
    contrato: 'hilo-cofrade/ingesta',
    version: 1,
    origen: 'vigia',
    fuente: {
      url: first?.sourceUrl || '',
      titulo: first?.title || sourceTitle,
      tipo: 'Web oficial',
      editor: first?.owner?.name || '',
      fecha_publicacion: first?.published || '',
    },
    registros: proposals.map((proposal) => ({ ...proposal.record, fuente_url: proposal.sourceUrl })),
  }
}
