// Colabora general: qué se puede aportar y qué campos pide cada categoría.
//
// Una sola definición sirve al formulario público (qué campos enseña), a la
// acción del servidor (qué valida y cómo compone título, explicación y
// payload) y a la bandeja del Panel (cómo enseña y precarga cada aportación).
// Todo sigue entrando en la tabla `contributions` como siempre: la categoría
// solo decide los campos. Módulo puro para probarlo con node --test.

// Tipos de acto que se pueden enviar a la Agenda (antes «Envía tu acto»).
export const ACT_KINDS = [
  'Rosario', 'Procesión de Gloria', 'Procesión extraordinaria', 'Traslado', 'Romería',
  'Triduo', 'Quinario', 'Septenario', 'Novena', 'Besamanos', 'Besapiés', 'Función principal',
  'Vía Crucis', 'Concierto o certamen', 'Otro acto',
]

export const CREW_KINDS = [
  ['iguala', 'Igualá'],
  ['ensayo', 'Ensayo'],
  ['muda', 'Mudá'],
  ['retranqueo', 'Retranqueo'],
  ['desarma', 'Desarmá'],
  ['reunion_cuadrilla', 'Reunión de cuadrilla'],
  ['acto_costalero', 'Acto costalero'],
]

export const MUSIC_KINDS = [
  'Cambio de banda',
  'Renovación de contrato',
  'Estreno de marcha',
  'Repertorio de una salida (cruceta)',
  'Otro dato musical',
]

export const HERITAGE_KINDS = [
  'Estreno',
  'Restauración',
  'Donación o adquisición',
  'Bendición',
  'Otro',
]

// HC-PANEL-360 · C1: quién aporta. Opcional; ayuda a priorizar en la bandeja
// (una comunicación de la propia Hermandad pesa más) sin pedir datos personales.
export const CONTRIBUTOR_PROFILES = [
  ['hermandad', 'Hermandad o agrupación'],
  ['banda', 'Banda o formación musical'],
  ['cofrade', 'Cofrade particular'],
  ['fotografo', 'Fotógrafo o documentalista'],
]
export const CONTRIBUTOR_PROFILE_KEYS = CONTRIBUTOR_PROFILES.map(([key]) => key)

export const NOTICE_KINDS = [
  'Comunicado',
  'Nombramiento',
  'Cabildo o elecciones',
  'Nueva junta de gobierno',
  'Cambio de horario o lugar',
  'Cancelación o aplazamiento',
  'Otro',
]

// Fichas que el buscador ofrece. Las claves son los `kind` del directorio
// público (lib/supabase/public-entity-directory.js).
export const ENTITY_KIND_LABELS = {
  brotherhood: 'Hermandad',
  band: 'Banda',
  step: 'Paso',
  image: 'Imagen',
}
export const ENTITY_KINDS = Object.keys(ENTITY_KIND_LABELS)

const field = (name, label, kind, options = {}) => ({ name, label, kind, ...options })

// required: el campo es obligatorio; future: la fecha no puede haber pasado.
export const CONTRIBUTION_CATEGORIES = [
  {
    key: 'igualas',
    label: 'Igualás y ensayos',
    short: 'Igualá o ensayo',
    copy: 'Igualás, ensayos, mudás o retranqueos de una cuadrilla.',
    type: 'new_record',
    entity: { kinds: ['brotherhood', 'step'], label: 'Hermandad o paso', required: true, allowNew: true },
    needsEvidence: true,
    fields: [
      field('crew_kind', 'Tipo de cita', 'select', { required: true, options: CREW_KINDS }),
      field('step_text', 'Paso', 'text', { max: 120, placeholder: 'Ej. Paso de palio' }),
      field('date', 'Fecha', 'date', { required: true, future: true }),
      field('time', 'Hora', 'time'),
      field('municipality', 'Localidad', 'text', { required: true, max: 80, placeholder: 'Ej. Sevilla, Utrera…' }),
      field('place', 'Lugar', 'text', { max: 160, placeholder: 'Ej. Casa Hermandad' }),
      field('foreman', 'Capataz', 'text', { max: 120, placeholder: 'Quién convoca' }),
      field('details', 'Detalles', 'textarea', { max: 2000, placeholder: 'Requisitos, altura, qué llevar, si es para nuevos costaleros…' }),
    ],
  },
  {
    key: 'cultos',
    label: 'Cultos y procesiones',
    short: 'Culto o procesión',
    copy: 'Cultos, besamanos, rosarios, salidas, traslados o conciertos.',
    type: 'new_record',
    entity: { kinds: ['brotherhood'], label: 'Hermandad o entidad', required: true, allowNew: true },
    needsEvidence: true,
    fields: [
      field('act_kind', 'Tipo de acto', 'select', { required: true, options: ACT_KINDS.map((kind) => [kind, kind]) }),
      field('date', 'Fecha', 'date', { required: true, future: true }),
      field('end_date', 'Último día', 'date', { hint: 'si dura varios días' }),
      field('time', 'Hora', 'time'),
      field('municipality', 'Localidad', 'text', { required: true, max: 80, placeholder: 'Ej. Sevilla, Utrera…' }),
      field('place', 'Lugar', 'text', { max: 160, placeholder: 'Ej. Parroquia de Santa Ana' }),
      field('details', 'Detalles', 'textarea', { max: 3000, placeholder: 'Recorrido, horario por días, banda, quién preside…' }),
    ],
  },
  {
    key: 'musica',
    label: 'Cambios musicales y estrenos',
    short: 'Dato musical',
    copy: 'Cambios de banda, contratos, estrenos de marchas o el repertorio de una salida.',
    type: 'new_record',
    entity: { kinds: ['brotherhood', 'band'], label: 'Hermandad o banda', required: true, allowNew: true },
    band: { label: 'Banda', hint: 'si no la has elegido arriba' },
    needsEvidence: true,
    fields: [
      field('music_kind', 'Qué ha pasado', 'select', { required: true, options: MUSIC_KINDS.map((kind) => [kind, kind]) }),
      field('step_text', 'Paso', 'text', { max: 120, placeholder: 'Ej. Paso de misterio' }),
      field('season', 'Temporada o fecha', 'text', { max: 80, placeholder: 'Ej. Semana Santa 2027' }),
      field('march', 'Marcha', 'text', { max: 160, placeholder: 'Título y autor, si es un estreno' }),
      field('details', 'Detalles', 'textarea', { max: 3000, placeholder: 'Desde cuándo, hasta cuándo, repertorio…' }),
    ],
  },
  {
    key: 'patrimonio',
    label: 'Patrimonio',
    short: 'Patrimonio',
    copy: 'Estrenos, restauraciones, donaciones o bendiciones de piezas.',
    type: 'new_record',
    entity: { kinds: ['brotherhood', 'step', 'image'], label: 'Hermandad, paso o imagen', required: true, allowNew: true },
    needsEvidence: true,
    fields: [
      field('heritage_kind', 'Qué ha pasado', 'select', { required: true, options: HERITAGE_KINDS.map((kind) => [kind, kind]) }),
      field('piece', 'Pieza', 'text', { required: true, max: 160, placeholder: 'Ej. Saya bordada, candelería, restauración del Cristo' }),
      field('author', 'Autor o taller', 'text', { max: 160 }),
      field('date', 'Fecha', 'date'),
      field('details', 'Detalles', 'textarea', { max: 3000, placeholder: 'Materiales, quién la costea, cuándo se presenta…' }),
    ],
  },
  {
    key: 'comunicado',
    label: 'Comunicaciones oficiales',
    short: 'Comunicación oficial',
    copy: 'Comunicados de una Hermandad o banda: nombramientos, cabildos, cambios o avisos.',
    type: 'new_record',
    entity: { kinds: ['brotherhood', 'band'], label: 'Hermandad o banda', required: true, allowNew: true },
    needsEvidence: true,
    fields: [
      field('notice_kind', 'Tipo de comunicación', 'select', { required: true, options: NOTICE_KINDS.map((kind) => [kind, kind]) }),
      field('date', 'Fecha a la que se refiere', 'date', { hint: 'si la hay' }),
      field('details', 'Qué comunica', 'textarea', { required: true, max: 3000, placeholder: 'Copia o resume el comunicado. Indica dónde se publicó.' }),
    ],
  },
  {
    key: 'correccion',
    label: 'Corregir una ficha',
    short: 'Corrección',
    copy: 'Un dato de Hilo Cofrade no es correcto o está incompleto.',
    type: 'correction',
    entity: { kinds: ENTITY_KINDS, label: 'Ficha que hay que corregir', required: true, allowNew: false },
    fields: [
      field('wrong', 'Qué dato está mal', 'text', { required: true, max: 200, placeholder: 'Ej. La fecha fundacional' }),
      field('right', 'Dato correcto', 'textarea', { required: true, max: 2000, placeholder: 'Cuál es y, si puedes, desde cuándo' }),
    ],
  },
  {
    key: 'documentos',
    label: 'Fotografías y documentos',
    short: 'Fotografías o documentos',
    copy: 'Fotos propias o autorizadas, carteles, PDF o enlaces a documentos.',
    type: 'media',
    entity: { kinds: ENTITY_KINDS, label: 'De qué ficha es', required: false, allowNew: true },
    needsEvidence: true,
    fields: [
      field('details', 'Qué nos envías', 'textarea', { required: true, max: 2000, placeholder: 'Qué aparece, de cuándo es, quién lo publicó…' }),
    ],
  },
  {
    key: 'sugerencia',
    label: 'Otra cosa',
    short: 'Sugerencia',
    copy: 'Una incidencia de la web o una propuesta.',
    type: 'suggestion',
    entity: null,
    fields: [
      field('details', 'Cuéntanos', 'textarea', { required: true, max: 4000 }),
    ],
  },
]

export const CATEGORY_KEYS = CONTRIBUTION_CATEGORIES.map((category) => category.key)
export const CATEGORY_LABELS = Object.fromEntries(CONTRIBUTION_CATEGORIES.map((category) => [category.key, category.label]))

export function contributionCategory(key) {
  return CONTRIBUTION_CATEGORIES.find((category) => category.key === key) || null
}

const DATE = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const HTML = /<\/?[a-z][^>]*>/iu

function oneLine(value, max) {
  return String(value ?? '').normalize('NFC').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
}

function multiLine(value, max) {
  return String(value ?? '').normalize('NFC').replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ').trim().slice(0, max)
}

function validDate(value) {
  return DATE.test(value) && !Number.isNaN(Date.parse(`${value}T12:00:00Z`))
}

export function longSpanishDate(value) {
  return new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Madrid' })
    .format(new Date(`${value}T12:00:00Z`))
}

function optionLabel(definition, value) {
  return definition.options?.find(([key]) => key === value)?.[1] || value
}

// Ficha elegida en el buscador (id + tipo) o texto libre si aún no existe.
function readEntity(get, prefix, config) {
  const id = oneLine(get(`${prefix}_id`), 36)
  const kind = oneLine(get(`${prefix}_kind`), 20)
  const name = oneLine(get(`${prefix}_name`), 160)
  const text = oneLine(get(`${prefix}_text`), 160)
  if (id && UUID.test(id) && config.kinds.includes(kind) && name) return { id: id.toLowerCase(), kind, name }
  if (config.allowNew !== false && text.length >= 3) return { id: null, kind: null, name: text, unregistered: true }
  return null
}

// get(name) → valor del formulario. Devuelve { category, entity, band, fields,
// title, description, contributionType } o { error }.
export function composeCategoryContribution(get, { today = '' } = {}) {
  const category = contributionCategory(oneLine(get('category'), 20))
  if (!category) return { error: 'Elige qué quieres aportar.' }

  let entity = null
  if (category.entity) {
    entity = readEntity(get, 'entity', category.entity)
    if (!entity && category.entity.required) {
      return {
        error: category.entity.allowNew
          ? `Elige la ${category.entity.label.toLowerCase()} en el buscador o escribe su nombre si aún no está en Hilo Cofrade.`
          : 'Elige en el buscador la ficha que hay que corregir.',
      }
    }
  }
  const band = category.band ? readEntity(get, 'band', { kinds: ['band'], allowNew: true }) : null
  const profileValue = oneLine(get('contributor_profile'), 20)
  if (profileValue && !CONTRIBUTOR_PROFILE_KEYS.includes(profileValue)) return { error: 'Elige una opción de la lista en «¿Quién eres?».' }
  const profile = profileValue || ''

  const fields = {}
  for (const definition of category.fields) {
    const raw = get(definition.name)
    const value = definition.kind === 'textarea' ? multiLine(raw, definition.max || 3000) : oneLine(raw, definition.max || 160)
    if (definition.required && !value) return { error: `Falta: ${definition.label.toLowerCase()}.` }
    if (!value) continue
    if (HTML.test(value)) return { error: `${definition.label} debe ir como texto, sin HTML.` }
    if (definition.kind === 'select' && !definition.options.some(([key]) => key === value)) {
      return { error: `Elige una opción de la lista en «${definition.label}».` }
    }
    if (definition.kind === 'date' && !validDate(value)) return { error: `${definition.label}: la fecha no es válida.` }
    if (definition.kind === 'date' && definition.future && today && value < today) {
      return { error: 'La fecha ya ha pasado: aquí recogemos citas próximas. Para corregir una pasada, elige «Corregir una ficha».' }
    }
    if (definition.kind === 'time' && !TIME.test(value)) return { error: `${definition.label}: usa el formato 20:30.` }
    fields[definition.name] = value
  }
  if (fields.end_date && fields.date && fields.end_date < fields.date) {
    return { error: 'El último día no puede ser anterior al primero.' }
  }
  if (category.key === 'musica' && entity?.kind !== 'band' && !band) {
    return { error: 'Indica la banda: elígela en el buscador o escribe su nombre.' }
  }

  const kindValue = fields.crew_kind || fields.act_kind || fields.music_kind || fields.heritage_kind || fields.notice_kind || ''
  const kindDefinition = category.fields.find((definition) => definition.kind === 'select')
  const kindLabel = kindDefinition && kindValue ? optionLabel(kindDefinition, kindValue) : category.short
  const subject = entity?.name || ''
  const title = [kindLabel, subject].filter(Boolean).join(' · ').slice(0, 140)
    || category.label

  const when = fields.date
    ? `${longSpanishDate(fields.date)}${fields.end_date && fields.end_date !== fields.date ? ` al ${longSpanishDate(fields.end_date)}` : ''}${fields.time ? ` · ${fields.time} h` : ''}`
    : ''
  const lines = [
    `Aportación de Colabora · ${category.label}.`,
    profile ? `Quien aporta: ${CONTRIBUTOR_PROFILES.find(([key]) => key === profile)[1]}` : '',
    kindDefinition && kindValue ? `${kindDefinition.label}: ${kindLabel}` : '',
    entity ? `${category.entity.label}: ${entity.name}${entity.unregistered ? ' (aún no está en Hilo Cofrade)' : ''}` : '',
    band ? `Banda: ${band.name}${band.unregistered ? ' (aún no está en Hilo Cofrade)' : ''}` : '',
    when ? `Fecha: ${when}` : '',
    ...category.fields
      .filter((definition) => !['select', 'date', 'time'].includes(definition.kind) && fields[definition.name])
      .map((definition) => `${definition.label}: ${fields[definition.name]}`),
  ].filter(Boolean)

  return {
    category: category.key,
    contributionType: category.type,
    entity,
    band,
    profile,
    fields,
    title,
    description: lines.join('\n'),
  }
}

// Lo que se guarda en contributions.payload. Sin datos de contacto: esos van
// en sus columnas y se pueden suprimir sin tocar el contenido aportado.
export function contributionPayload(composed) {
  return {
    v: 1,
    category: composed.category,
    entity: composed.entity ? { id: composed.entity.id, kind: composed.entity.kind, name: composed.entity.name } : null,
    band: composed.band ? { id: composed.band.id, kind: composed.band.kind, name: composed.band.name } : null,
    profile: composed.profile || null,
    fields: composed.fields,
  }
}

// Requisito de evidencia: las categorías de información nueva necesitan un
// enlace o un archivo para poder contrastarla (como «Envía tu acto»).
export function needsEvidence(categoryKey) {
  return Boolean(contributionCategory(categoryKey)?.needsEvidence)
}
