// HC-PUBLISH-AUTO-01 · Matriz de propagación editorial.
//
// Una única descripción, en código, de cómo cada tipo de incorporación (su
// registro canónico) llega a cada sección pública: qué lectura la muestra, con
// qué condición, qué caché la guarda y qué rutas hay que invalidar.
//
// La usan:
//   * lib/panel/revalidate-publication.js → invalidación al guardar o aplicar;
//   * el certificador editorial (lib/integrity/certifier/propagation.js);
//   * el piloto y la documentación (docs/HC-PUBLISH-AUTO-01-PROPAGACION.md).
//
// No es un motor de publicación: no copia datos ni crea tablas. Cada sección
// sigue leyendo el registro canónico con sus propias consultas; la matriz solo
// conecta la invalidación y permite comprobar la propagación.
//
// Núcleo puro (sin Next ni Supabase) para probarlo con node --test.

export const CONNECTED = 'conectada'
export const PARTIAL = 'parcial'
export const MISSING = 'falta'
export const NOT_APPLICABLE = 'no aplica'

// ── Secciones públicas ──────────────────────────────────────────────────────
// tags: etiquetas de unstable_cache que guardan los datos de la sección.
// paths: rutas que se invalidan ([ruta, tipo]); el tipo 'page' invalida todas
// las fichas de un segmento dinámico; 'layout' incluye las subpáginas.
export const SECTIONS = {
  portada: { label: 'Portada', route: '/', tags: ['home-public'], paths: [['/', 'page']] },
  agenda: { label: 'Agenda', route: '/agenda-cofrade', tags: ['public-agenda'], paths: [['/agenda-cofrade', 'layout'], ['/calendario', 'layout']] },
  hermandad: { label: 'Fichas de Hermandades', route: '/hermandades/[slug]', tags: ['public-brotherhood-detail'], paths: [['/hermandades/[slug]', 'page']] },
  banda: { label: 'Fichas de Bandas', route: '/bandas/[slug]', tags: ['public-band-detail'], paths: [['/bandas/[slug]', 'page']] },
  paso: { label: 'Fichas de Pasos', route: '/pasos/[slug]', tags: ['public-step-detail'], paths: [['/pasos/[slug]', 'page']] },
  imagen: { label: 'Fichas de Imágenes', route: '/imagenes/[slug]', tags: ['public-image-detail'], paths: [['/imagenes/[slug]', 'page']] },
  igualas: { label: 'Igualás', route: '/igualas-y-ensayos', tags: ['public-crew-events'], paths: [['/igualas-y-ensayos', 'layout']] },
  musica2027: { label: 'Música 2027', route: '/semana-santa/2027/cambios-musicales', tags: ['public-music-changes-2027', 'public-music-accompaniment-summary'], paths: [['/semana-santa/2027/cambios-musicales', 'page'], ['/acompanamientos-musicales', 'page']] },
  programa: { label: 'Programa de mano', route: '/semana-santa-sevilla-2027', tags: ['public-holy-week-programme'], paths: [['/semana-santa-sevilla-2027', 'layout']] },
  guias: { label: 'Guías municipales', route: '/agenda-cofrade/localidad/[localidad]', tags: ['public-agenda', 'public-crew-events'], paths: [['/agenda-cofrade/localidad/[localidad]', 'page']] },
  novedades: { label: 'Novedades', route: '/el-hilo-se-mueve', tags: ['public-platform-updates'], paths: [['/el-hilo-se-mueve', 'page']] },
  especiales: { label: 'Especiales temáticos', route: '/procesiones-de-gloria · /extraordinarias · /virgenes-coronadas · /agenda-cofrade/besamanos', tags: ['public-glory-directory', 'public-glory-detail', 'virgenes-coronadas'], paths: [['/procesiones-de-gloria', 'layout'], ['/extraordinarias', 'layout'], ['/virgenes-coronadas', 'page']] },
}

export const SECTION_IDS = Object.keys(SECTIONS)

// ── Tipos de incorporación y su registro canónico ───────────────────────────
// tables: tablas que, si cambian, afectan a este tipo (registro canónico y
// vínculos). dataTags: cachés propias del tipo aunque no sean de una sección
// (p. ej. el directorio de conciertos que comparten Agenda, Bandas y Portada).
export const KINDS = {
  iguala: {
    label: 'Igualás y ensayos',
    canonical: 'events (event_category = crew_call) + entities',
    tables: ['events:crew_call', 'crew_event_steps', 'crew_event_agents'],
    visibility: 'Ficha publicada con slug y localidad de la provincia de Sevilla (lib/supabase/crew-events.js).',
    dataTags: ['public-crew-events'],
  },
  culto: {
    label: 'Cultos',
    canonical: 'cults + cult_occurrences',
    tables: ['cults', 'cult_occurrences', 'cult_occurrence_days', 'cult_entities'],
    visibility: 'Culto y edición publicados, localidad de Sevilla (lib/supabase/kissing-devotions.js).',
    dataTags: ['public-agenda'],
  },
  procesion: {
    label: 'Procesiones',
    canonical: 'outings (character = ordinary)',
    tables: ['outings:ordinary', 'outing_entities', 'outing_schedule_items'],
    visibility: 'Salida publicada; localidad de Sevilla o sin localidad (lib/supabase/general-public-outings.js).',
    dataTags: ['public-agenda', 'public-glory-directory', 'public-glory-detail'],
  },
  extraordinaria: {
    label: 'Extraordinarias',
    canonical: 'outings (character = extraordinary)',
    tables: ['outings:extraordinary', 'outing_entities', 'outing_schedule_items', 'outing_music_positions', 'outing_music_assignments'],
    visibility: 'Salida publicada con slug (vista extraordinary_outings_directory).',
    dataTags: ['public-agenda'],
  },
  concierto: {
    label: 'Conciertos',
    canonical: 'events (event_category = concert) + concert_event_bands',
    tables: ['events:concert', 'concert_event_bands', 'concert_programs', 'concert_program_entries'],
    visibility: 'Ficha publicada con slug, al menos una Banda publicada y localidad de Sevilla (lib/supabase/concert-events.js).',
    dataTags: ['public-concert-events', 'public-agenda'],
  },
  cambio_musical: {
    label: 'Cambios y renovaciones musicales',
    canonical: 'music_accompaniment_periods',
    tables: ['music_accompaniment_periods'],
    visibility: 'Periodo publicado; Música 2027 solo con year_from = 2027 y localidad de Sevilla (lib/supabase/music-changes.js).',
    dataTags: ['public-music-changes-2027', 'public-music-accompaniment-summary', 'public-relational-presence'],
  },
  estreno_patrimonial: {
    label: 'Estrenos patrimoniales',
    canonical: 'heritage_updates (+ heritage_assets)',
    tables: ['heritage_updates', 'heritage_assets', 'heritage_update_agents'],
    visibility: 'Novedad publicada de una Hermandad publicada (lib/supabase/home-releases.js).',
    dataTags: [],
  },
  restauracion: {
    label: 'Restauraciones',
    canonical: 'heritage_interventions',
    tables: ['heritage_interventions'],
    visibility: 'Intervención publicada sobre una Imagen, Paso o bien publicado.',
    dataTags: [],
  },
  estreno_marcha: {
    label: 'Estrenos de marchas',
    canonical: 'band_premieres (+ marches, march_recordings)',
    tables: ['band_premieres', 'marches', 'march_recordings', 'march_dedications'],
    visibility: 'Estreno publicado de una Banda y una Marcha publicadas (lib/supabase/bands-core.js).',
    dataTags: ['public-march-detail'],
  },
  cambio_capataz: {
    label: 'Cambios de capataces',
    canonical: 'step_personnel_periods (is_current)',
    tables: ['step_personnel_periods'],
    visibility: 'Periodo publicado y vigente de una persona publicada (components/StepCrewFacts.js, vista current_step_personnel).',
    dataTags: ['public-relational-presence', 'public-agent-detail'],
  },
}

export const KIND_IDS = Object.keys(KINDS)

const cell = (status, via, note = '') => ({ status, via, note })

// ── Matriz: tipo × sección ──────────────────────────────────────────────────
// via: dónde se lee (evidencia en el código). note: condición o hueco.
// Estado a 07/12/2026 tras HC-PUBLISH-AUTO-01; los cambios de esta tarea van
// marcados con «(HC-PUBLISH-AUTO-01)».
export const MATRIX = {
  iguala: {
    portada: cell(CONNECTED, 'home-snapshot → getCrewEventDirectory', 'Convocatorias desde hace 2 días. Antes el editor no invalidaba la portada: hasta 5 min de retraso (HC-PUBLISH-AUTO-01).'),
    agenda: cell(PARTIAL, 'agenda-crew-period (Hoy, Mañana, Fin de semana)', 'Por diseño (#1476): la Agenda general no lista igualás; tienen su sección propia.'),
    hermandad: cell(CONNECTED, 'brotherhood-page-cached → BrotherhoodCrewEventsSection'),
    banda: cell(NOT_APPLICABLE, '—'),
    paso: cell(CONNECTED, 'StepCrewFacts → getCrewEventDirectory (caché compartida)', 'Antes faltaba: el Paso no mostraba su próxima igualá (HC-PUBLISH-AUTO-01).'),
    imagen: cell(NOT_APPLICABLE, '—'),
    igualas: cell(CONNECTED, 'getCrewEventDirectoryWithPhotos'),
    musica2027: cell(NOT_APPLICABLE, '—'),
    programa: cell(NOT_APPLICABLE, '—'),
    guias: cell(CONNECTED, 'agenda-cofrade/localidad → getCrewEventDirectory'),
    novedades: cell(NOT_APPLICABLE, '—', 'Las convocatorias son efímeras: no entran en Novedades.'),
    especiales: cell(NOT_APPLICABLE, '—'),
  },
  culto: {
    portada: cell(CONNECTED, 'home-snapshot → getAgendaCofradeSources (besamanos y cultos)'),
    agenda: cell(CONNECTED, 'agenda-cofrade → getKissingDevotions({ allCults })'),
    hermandad: cell(CONNECTED, 'brotherhoods.js (cults + cult_occurrences)'),
    banda: cell(NOT_APPLICABLE, '—'),
    paso: cell(NOT_APPLICABLE, '—'),
    imagen: cell(CONNECTED, 'ImageNextCult → getAgendaCofradeSources (caché compartida)', 'Antes faltaba: la Imagen no mostraba su próximo culto (HC-PUBLISH-AUTO-01). Solo cultos con image_entity_id.'),
    igualas: cell(NOT_APPLICABLE, '—'),
    musica2027: cell(NOT_APPLICABLE, '—'),
    programa: cell(NOT_APPLICABLE, '—'),
    guias: cell(CONNECTED, 'agenda-cofrade/localidad → getAgendaCofrade'),
    novedades: cell(NOT_APPLICABLE, '—'),
    especiales: cell(CONNECTED, 'Besamanos, Adviento y Ruta de la Inmaculada (subpáginas de la Agenda)'),
  },
  procesion: {
    portada: cell(CONNECTED, 'home-snapshot → Agenda y salidas destacadas'),
    agenda: cell(CONNECTED, 'getRosaryOutings · getGloryDirectory · getGeneralPublicOutings'),
    hermandad: cell(CONNECTED, 'brotherhood-page (outings) · brotherhood-agenda'),
    banda: cell(CONNECTED, 'bands-core (outing_music_assignments) · band-agenda', 'Solo con banda asignada a la salida.'),
    paso: cell(PARTIAL, 'Música del Paso (periodos)', 'La ficha del Paso no lista sus salidas; se llega desde la Hermandad.'),
    imagen: cell(PARTIAL, 'outing_entities (processional_image) en la ficha de salida', 'La ficha de la Imagen no lista sus salidas.'),
    igualas: cell(NOT_APPLICABLE, '—'),
    musica2027: cell(NOT_APPLICABLE, '—'),
    programa: cell(CONNECTED, 'holy-week-programme (Semana Santa 2027)', 'Solo estaciones de penitencia de Sevilla capital 2027.'),
    guias: cell(CONNECTED, 'agenda-cofrade/localidad → getAgendaCofrade'),
    novedades: cell(CONNECTED, 'platform-updates (crucetas y salidas con repertorio)', 'Solo salidas con repertorio musical publicado.'),
    especiales: cell(CONNECTED, 'Procesiones de Gloria · Rosarios'),
  },
  extraordinaria: {
    portada: cell(CONNECTED, 'home-featured-outings · Agenda'),
    agenda: cell(CONNECTED, 'getExtraordinaryDirectory'),
    hermandad: cell(CONNECTED, 'brotherhood-extraordinary-events'),
    banda: cell(CONNECTED, 'outing_music_assignments → bands-core'),
    paso: cell(PARTIAL, 'Enlace del Paso a su Hermandad (extraordinarias)', 'La ficha del Paso no lista sus salidas; se llega desde la Hermandad.'),
    imagen: cell(PARTIAL, 'outing_entities', 'La ficha de la Imagen no lista sus salidas.'),
    igualas: cell(NOT_APPLICABLE, '—'),
    musica2027: cell(NOT_APPLICABLE, '—'),
    programa: cell(NOT_APPLICABLE, '—'),
    guias: cell(CONNECTED, 'agenda-cofrade/localidad → getAgendaCofrade'),
    novedades: cell(CONNECTED, 'platform-updates'),
    especiales: cell(CONNECTED, '/extraordinarias · Vírgenes coronadas (coronaciones)'),
  },
  concierto: {
    portada: cell(CONNECTED, 'home-snapshot → Agenda (categoría conciertos)', 'Antes el editor de conciertos no invalidaba la portada (HC-PUBLISH-AUTO-01).'),
    agenda: cell(CONNECTED, 'getConcertEventDirectory'),
    hermandad: cell(CONNECTED, 'brotherhood-agenda (conciertos con Hermandad)', 'Solo si el concierto indica Hermandad.'),
    banda: cell(CONNECTED, 'band-agenda → getConcertEventDirectory', 'La ficha ya se refrescaba por ruta; la caché de conciertos no tenía etiqueta y la portada y las guías tardaban hasta 5 min (HC-PUBLISH-AUTO-01).'),
    paso: cell(NOT_APPLICABLE, '—'),
    imagen: cell(NOT_APPLICABLE, '—'),
    igualas: cell(NOT_APPLICABLE, '—'),
    musica2027: cell(NOT_APPLICABLE, '—'),
    programa: cell(NOT_APPLICABLE, '—'),
    guias: cell(CONNECTED, 'agenda-cofrade/localidad → getAgendaCofrade'),
    novedades: cell(NOT_APPLICABLE, '—'),
    especiales: cell(NOT_APPLICABLE, '—'),
  },
  cambio_musical: {
    portada: cell(CONNECTED, 'home-dynamic.latestMusicChanges · cifra de cambios 2027'),
    agenda: cell(NOT_APPLICABLE, '—'),
    hermandad: cell(PARTIAL, 'brotherhood-page (music_accompaniment_periods)', 'Un cambio para la próxima temporada no se muestra como vigente hasta que empieza (futureMusicAccompanimentPeriodIds): hasta entonces sigue la banda anterior. Se ve ya en Música 2027 y en el Paso (piloto HC-PUBLISH-AUTO-01).'),
    banda: cell(PARTIAL, 'bands-core (music_accompaniment_periods)', 'Igual que la Hermandad: la ficha de la Banda no lista aún el acompañamiento de la próxima temporada (piloto HC-PUBLISH-AUTO-01).'),
    paso: cell(CONNECTED, 'public-entity-pages (periodos del Paso)', 'Solo si el periodo indica Paso.'),
    imagen: cell(NOT_APPLICABLE, '—'),
    igualas: cell(NOT_APPLICABLE, '—'),
    musica2027: cell(CONNECTED, 'music-changes (year_from = 2027) · renovaciones', 'Antes el editor de la Banda no invalidaba esta página: hasta 5 min (HC-PUBLISH-AUTO-01).'),
    programa: cell(CONNECTED, 'holy-week-programme (bandas por paso)'),
    guias: cell(NOT_APPLICABLE, '—'),
    novedades: cell(CONNECTED, 'platform-updates (music_change)'),
    especiales: cell(CONNECTED, '/acompanamientos-musicales'),
  },
  estreno_patrimonial: {
    portada: cell(CONNECTED, 'home-releases (heritage_updates) · Últimos hilos'),
    agenda: cell(NOT_APPLICABLE, '—'),
    hermandad: cell(CONNECTED, 'brotherhoods.js (heritage_updates) · #estrenos-recientes'),
    banda: cell(NOT_APPLICABLE, '—'),
    paso: cell(PARTIAL, 'step-heritage (fases y piezas)', 'La novedad no se lista en el Paso aunque afecte a una de sus piezas.'),
    imagen: cell(NOT_APPLICABLE, '—'),
    igualas: cell(NOT_APPLICABLE, '—'),
    musica2027: cell(NOT_APPLICABLE, '—'),
    programa: cell(NOT_APPLICABLE, '—'),
    guias: cell(NOT_APPLICABLE, '—'),
    novedades: cell(CONNECTED, 'home_knowledge_threads (heritage_updates)'),
    especiales: cell(NOT_APPLICABLE, '—'),
  },
  restauracion: {
    portada: cell(CONNECTED, 'Últimos hilos (home_knowledge_threads)'),
    agenda: cell(NOT_APPLICABLE, '—'),
    hermandad: cell(CONNECTED, 'brotherhoods.js (heritage_interventions)'),
    banda: cell(CONNECTED, 'bands-core (heritage_interventions del patrimonio de la Banda)'),
    paso: cell(CONNECTED, 'public-entity-pages (heritage_interventions)'),
    imagen: cell(CONNECTED, 'image-restoration-display', 'Antes el editor de intervenciones solo invalidaba el Panel: la ficha tardaba hasta 6 h (caché de fichas) (HC-PUBLISH-AUTO-01).'),
    igualas: cell(NOT_APPLICABLE, '—'),
    musica2027: cell(NOT_APPLICABLE, '—'),
    programa: cell(NOT_APPLICABLE, '—'),
    guias: cell(NOT_APPLICABLE, '—'),
    novedades: cell(CONNECTED, 'home_knowledge_threads (heritage_interventions)'),
    especiales: cell(NOT_APPLICABLE, '—'),
  },
  estreno_marcha: {
    portada: cell(CONNECTED, 'Marchas recientes (home.js) · Últimos hilos'),
    agenda: cell(NOT_APPLICABLE, '—'),
    hermandad: cell(PARTIAL, 'brotherhood-musical-heritage (dedicatorias y grabaciones)', 'El estreno aparece por la dedicatoria, no como estreno.'),
    banda: cell(CONNECTED, 'bands-core (band_premieres)'),
    paso: cell(NOT_APPLICABLE, '—'),
    imagen: cell(PARTIAL, 'Dedicatorias a la imagen (march_dedications)', 'Solo si la marcha está dedicada a la imagen.'),
    igualas: cell(NOT_APPLICABLE, '—'),
    musica2027: cell(NOT_APPLICABLE, '—'),
    programa: cell(NOT_APPLICABLE, '—'),
    guias: cell(NOT_APPLICABLE, '—'),
    novedades: cell(CONNECTED, 'home_knowledge_threads (march_publications)'),
    especiales: cell(NOT_APPLICABLE, '—'),
  },
  cambio_capataz: {
    portada: cell(CONNECTED, 'Últimos hilos (home_knowledge_threads · step_personnel)'),
    agenda: cell(NOT_APPLICABLE, '—'),
    hermandad: cell(CONNECTED, 'brotherhoods.js (current_step_personnel)'),
    banda: cell(NOT_APPLICABLE, '—'),
    paso: cell(CONNECTED, 'StepCrewFacts (step_personnel_periods vigentes)', 'Ya se refrescaba por ruta (/pasos/slug); ahora también por etiqueta. Coherencia con las igualás: publish.capataz-propagation.'),
    imagen: cell(NOT_APPLICABLE, '—'),
    igualas: cell(PARTIAL, 'crew_event_agents (capataz de cada convocatoria)', 'La convocatoria guarda su propio capataz: el certificador avisa si difiere del vigente (publish.capataz-propagation).'),
    musica2027: cell(NOT_APPLICABLE, '—'),
    programa: cell(NOT_APPLICABLE, '—'),
    guias: cell(NOT_APPLICABLE, '—'),
    novedades: cell(CONNECTED, 'home_knowledge_threads (step_personnel)'),
    especiales: cell(NOT_APPLICABLE, '—'),
  },
}

// ── Consultas sobre la matriz ───────────────────────────────────────────────

function unique(values) {
  return [...new Set(values.filter(Boolean))]
}

export function sectionsOf(kind, { statuses = [CONNECTED, PARTIAL] } = {}) {
  const row = MATRIX[kind]
  if (!row) return []
  return SECTION_IDS.filter((section) => statuses.includes(row[section]?.status))
}

/**
 * Qué invalidar cuando cambian incorporaciones de estos tipos: las cachés de
 * sus secciones más las cachés de datos que comparten varias secciones. La
 * portada se invalida siempre que se invalide una caché que ella reutiliza,
 * porque guarda una copia de esas lecturas.
 */
// Cachés de fichas: una etiqueta cubre miles de páginas (todas las Hermandades,
// Bandas…). Se marcan como antiguas sin borrarlas (stale-while-revalidate): la
// siguiente visita recibe la copia al instante y la regenera en segundo plano,
// así un guardado no obliga a renderizar en frío miles de fichas. La ficha que
// se edita se refresca al momento por su ruta concreta (refreshBrotherhood,
// refreshStep, refreshBand…). Los listados (portada, Agenda, Igualás, Música
// 2027…) se caducan al instante: son pocas páginas y es donde se busca la novedad.
export const DETAIL_TAGS = new Set([
  'public-brotherhood-detail',
  'public-band-detail',
  'public-step-detail',
  'public-image-detail',
  'public-relational-presence',
  'public-march-detail',
  'public-agent-detail',
  'public-glory-detail',
])

export const tagProfile = (tag) => (DETAIL_TAGS.has(tag) ? 'max' : 'expire')

export function revalidationPlan(kinds = []) {
  const list = unique([kinds].flat()).filter((kind) => KINDS[kind])
  const tags = []
  const paths = []
  for (const kind of list) {
    tags.push(...KINDS[kind].dataTags)
    for (const section of sectionsOf(kind)) {
      tags.push(...SECTIONS[section].tags)
      paths.push(...SECTIONS[section].paths.map(([path, type]) => `${path}|${type}`))
    }
  }
  return {
    kinds: list,
    tags: unique(tags).sort(),
    // Solo rutas concretas: un patrón dinámico (/hermandades/[slug]) caducaría
    // todas sus páginas a la vez; de eso se encargan las etiquetas de ficha.
    paths: unique(paths).filter((value) => !value.includes('[')).sort().map((value) => {
      const [path, type] = value.split('|')
      return { path, type }
    }),
  }
}

// Tablas del importador gobernado → tipos afectados.
const TABLE_TO_KINDS = (() => {
  const map = new Map()
  for (const [kind, definition] of Object.entries(KINDS)) {
    for (const entry of definition.tables) {
      const table = entry.split(':')[0]
      map.set(table, unique([...(map.get(table) || []), kind]))
    }
  }
  return map
})()

/**
 * rows: [{ table, data }] (registros de un lote). Para events y outings se
 * distingue por categoría/carácter cuando el dato viene en la fila.
 */
export function kindsForRecords(rows = []) {
  const kinds = []
  for (const row of rows) {
    const table = row?.table
    const data = row?.data || {}
    if (table === 'events') {
      if (data.event_category === 'crew_call') kinds.push('iguala')
      else if (data.event_category === 'concert') kinds.push('concierto')
      else if (!data.event_category) kinds.push('iguala', 'concierto')
      continue
    }
    if (table === 'outings') {
      if (data.character === 'extraordinary') kinds.push('extraordinaria')
      else if (data.character === 'ordinary') kinds.push('procesion')
      else kinds.push('procesion', 'extraordinaria')
      continue
    }
    kinds.push(...(TABLE_TO_KINDS.get(table) || []))
  }
  return unique(kinds)
}

export function kindsForTables(tables = []) {
  return kindsForRecords(tables.map((table) => ({ table, data: {} })))
}

// ── Tiempo máximo sin ver un cambio ─────────────────────────────────────────
// Caducidad de cada caché (segundos), tomada de su unstable_cache. Las fichas
// guardan sus datos hasta 6 h (lib/public-detail-cache.js): el Panel las refresca
// por ruta, pero lo que no pasa por esa ruta (importador, otro editor) esperaba. Sirve para
// medir el retraso que sufría una sección cuando el editor no la invalidaba.
export const TAG_TTL_SECONDS = {
  'home-public': 300,
  'public-agenda': 300,
  'public-concert-events': 300,
  'public-crew-events': 300,
  'public-brotherhood-detail': 21600,
  'public-band-detail': 21600,
  'public-step-detail': 21600,
  'public-image-detail': 21600,
  'public-music-changes-2027': 300,
  'public-music-accompaniment-summary': 300,
  'public-holy-week-programme': 900,
  'public-platform-updates': 60,
  'public-glory-directory': 300,
  'public-glory-detail': 300,
  'virgenes-coronadas': 900,
  'public-relational-presence': 21600,
  'public-march-detail': 900,
  'public-agent-detail': 900,
}

/** Retraso máximo (s) de cada sección si un cambio solo invalidase invalidatedTags. */
export function maxStaleness(kind, invalidatedTags = []) {
  const done = new Set(invalidatedTags)
  const out = {}
  for (const section of sectionsOf(kind)) {
    const pending = SECTIONS[section].tags.filter((tag) => !done.has(tag))
    out[section] = pending.length ? Math.max(...pending.map((tag) => TAG_TTL_SECONDS[tag] || 0)) : 0
  }
  return out
}

// ── Documentación ───────────────────────────────────────────────────────────

const STATUS_MARK = { [CONNECTED]: '✅', [PARTIAL]: '◐', [MISSING]: '❌', [NOT_APPLICABLE]: '·' }

export function renderPropagationMatrixMarkdown() {
  const header = `| Tipo | ${SECTION_IDS.map((id) => SECTIONS[id].label).join(' | ')} |`
  const divider = `|---|${SECTION_IDS.map(() => ':---:').join('|')}|`
  const rows = KIND_IDS.map((kind) => `| ${KINDS[kind].label} | ${SECTION_IDS.map((section) => STATUS_MARK[MATRIX[kind][section].status]).join(' | ')} |`)
  const legend = '✅ conectada · ◐ parcial · ❌ falta · · no aplica'
  const details = KIND_IDS.flatMap((kind) => [
    '',
    `### ${KINDS[kind].label}`,
    '',
    `Registro canónico: \`${KINDS[kind].canonical}\`. Visible si: ${KINDS[kind].visibility}`,
    '',
    '| Sección | Estado | Lectura | Nota |',
    '|---|---|---|---|',
    ...SECTION_IDS
      .filter((section) => MATRIX[kind][section].status !== NOT_APPLICABLE)
      .map((section) => {
        const item = MATRIX[kind][section]
        return `| ${SECTIONS[section].label} | ${item.status} | ${item.via} | ${item.note || ''} |`
      }),
  ])
  return [header, divider, ...rows, '', legend, ...details].join('\n')
}
