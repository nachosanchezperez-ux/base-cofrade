import 'server-only'

import { publicText } from '@/lib/supabase/public-entity-page'
import { getPublicEntityDirectory } from '@/lib/supabase/public-directory-cache'
import { createClient } from '@/lib/supabase/public-server'
import { getDailyMarchCandidates } from '@/lib/supabase/daily-march-candidates'
import { plural } from '@/lib/plural'
import { informativeReleaseTitle } from '@/lib/home-march-text'
import { discoveryCopy } from '@/lib/home-discovery-copy'
import { selectAllRows } from '@/lib/supabase/query-all'
import { getEphemerisCandidates } from '@/lib/supabase/home-ephemeris-sources'
import { ephemerisCardFromSelection, selectEphemeris } from '@/lib/home-ephemeris'

const NAVIGABLE_TYPES = ['brotherhood', 'image', 'step', 'band']
const GRAPH_TYPES = ['march', 'agent', 'heritage_asset', 'event']
const DISCOVERY_KINDS = new Set([
  'musical_heritage',
  'posters',
  'band_brotherhoods',
  'step_personnel',
  'titularity',
  'brotherhood_steps',
  'discography',
  'image_authorship',
  'step_phases',
  'heritage_interventions',
  'heritage_updates',
])
const DISCOVERY_POOL_SIZE = 24
const DISCOVERY_FAST_PATH_PRIORITY = 92
const DISCOVERY_SELECT = 'thread_key, root_entity_id, root_type, root_name, root_slug, activity_kind, relation_count, secondary_count, priority'

function assertQuery(result, label) {
  if (result.error) throw new Error(`${label}: ${result.error.message}`)
  return result.data || []
}

function assertCount(result, label) {
  if (result.error) throw new Error(`${label}: ${result.error.message}`)
  return Number(result.count) || 0
}

function madridDateKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const value = (type) => parts.find((part) => part.type === type)?.value || ''
  return `${value('year')}-${value('month')}-${value('day')}`
}

function madridYear(date = new Date()) {
  return Number(new Intl.DateTimeFormat('en', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
  }).format(date))
}

function stableIndex(key, length) {
  if (!length) return 0
  const hash = [...key].reduce((total, char) => ((total * 31) + char.charCodeAt(0)) >>> 0, 7)
  return hash % length
}

function chooseCandidate(items, key, priorityField = 'daily_priority') {
  if (!items.length) return null
  const sorted = [...items].sort((a, b) => (Number(b[priorityField]) || 0) - (Number(a[priorityField]) || 0))
  const highest = Number(sorted[0]?.[priorityField]) || 0
  const top = sorted.filter((item) => (Number(item[priorityField]) || 0) === highest)
  return top[stableIndex(key, top.length)] || sorted[0]
}

function entityHref(entity) {
  if (!entity?.slug) return ''
  if (entity.entity_type === 'brotherhood') return `/hermandades/${entity.slug}`
  if (entity.entity_type === 'image') return `/imagenes/${entity.slug}`
  if (entity.entity_type === 'step') return `/pasos/${entity.slug}`
  if (entity.entity_type === 'band') return `/bandas/${entity.slug}`
  return ''
}

function rootHref(row, anchor = '') {
  if (!row?.root_slug) return ''
  let base = ''
  if (row.root_type === 'brotherhood') base = `/hermandades/${row.root_slug}`
  if (row.root_type === 'image') base = `/imagenes/${row.root_slug}`
  if (row.root_type === 'step') base = `/pasos/${row.root_slug}`
  if (row.root_type === 'band') base = `/bandas/${row.root_slug}`
  return base ? `${base}${anchor}` : ''
}

function featureCardOrNull(card) {
  if (!card) return null
  return publicText(card.title) && publicText(card.summary) && card.href ? card : null
}

async function entityById(supabase, id) {
  if (!id) return null
  const result = await supabase
    .from('entities')
    .select('id, entity_type, name, slug, summary')
    .eq('id', id)
    .eq('status', 'published')
    .maybeSingle()
  if (result.error) throw result.error
  return result.data
}

async function eventPrimaryEntity(supabase, eventEntityId) {
  if (!eventEntityId) return null

  const relations = assertQuery(
    await supabase
      .from('entity_relations')
      .select('target_entity_id, relation_type')
      .eq('source_entity_id', eventEntityId)
      .eq('status', 'published')
      .eq('relation_type', 'involves'),
    'No se pudieron consultar las relaciones de la efeméride'
  )
  const ids = [...new Set(relations.map((item) => item.target_entity_id).filter(Boolean))]
  if (!ids.length) return null

  const entities = assertQuery(
    await supabase
      .from('entities')
      .select('id, entity_type, name, slug, summary')
      .in('id', ids)
      .in('entity_type', NAVIGABLE_TYPES)
      .eq('status', 'published'),
    'No se pudieron consultar las entidades de la efeméride'
  )

  const weight = { brotherhood: 0, image: 1, step: 2, band: 3 }
  return [...entities].sort((a, b) => (weight[a.entity_type] ?? 9) - (weight[b.entity_type] ?? 9))[0] || null
}

async function editorialCard(supabase, item, typeOverride = '') {
  if (!item) return null

  const type = typeOverride || item.content_type || 'curiosity'
  const links = assertQuery(
    await supabase
      .from('editorial_content_links')
      .select('entity_id, is_primary')
      .eq('editorial_content_id', item.id)
      .order('is_primary', { ascending: false }),
    'No se pudieron consultar las relaciones del contenido diario'
  )
  const related = links[0]?.entity_id ? await entityById(supabase, links[0].entity_id) : null

  return {
    id: item.id,
    kind: 'editorial',
    icon: type === 'fact' ? 'DC' : 'CU',
    label: type === 'fact' ? 'Dato Cofrade' : 'Curiosidad',
    title: item.title,
    summary: item.summary || '',
    href: entityHref(related),
    linkLabel: type === 'fact' ? 'Descubrir →' : 'Seguir el hilo →',
    rootEntityId: related?.id || '',
  }
}

async function editorialOverrideCard(supabase, override) {
  if (!override) return null
  const related = override.entity_id ? await entityById(supabase, override.entity_id) : null
  const type = override.content_type === 'fact' ? 'fact' : 'curiosity'
  return {
    id: override.id,
    kind: 'editorial',
    icon: type === 'fact' ? 'DC' : 'CU',
    label: type === 'fact' ? 'Dato Cofrade' : 'Curiosidad',
    title: override.title || related?.name || '',
    summary: override.summary || related?.summary || '',
    href: entityHref(related),
    linkLabel: type === 'fact' ? 'Descubrir →' : 'Seguir el hilo →',
    rootEntityId: related?.id || '',
  }
}

async function ephemerisCard(supabase, candidate, override = null) {
  const eventEntityId = override?.event_entity_id || candidate?.entity_id || null
  if (!eventEntityId && !override?.entity_id) return null

  const directRelated = override?.entity_id ? await entityById(supabase, override.entity_id) : null
  const related = directRelated || await eventPrimaryEntity(supabase, eventEntityId)

  return {
    id: override?.id || eventEntityId,
    kind: 'ephemeris',
    icon: 'EF',
    label: 'Efeméride',
    title: override?.title || candidate?.title || '',
    summary: override?.summary || candidate?.description || candidate?.event_type || '',
    href: entityHref(related),
    linkLabel: 'Descubrir la relación →',
    rootEntityId: related?.id || '',
  }
}

function discoveryCardFromRow(row) {
  if (!row) return null
  const count = Number(row.relation_count) || 0
  const secondary = Number(row.secondary_count) || 0
  const base = {
    id: `daily:${row.thread_key}`,
    kind: 'discovery',
    label: 'Hilo para descubrir',
    title: row.root_name,
    rootEntityId: row.root_entity_id,
  }
  const card = discoveryCardBody(row, base, count, secondary)
  if (!card) return null
  // Rótulo con el tema y titular con el dato (lib/home-discovery-copy.js).
  const copy = discoveryCopy(row)
  return copy ? { ...card, ...copy } : card
}

function discoveryCardBody(row, base, count, secondary) {
  if (row.activity_kind === 'musical_heritage') {
    return {
      ...base,
      kicker: 'Hermandad → patrimonio musical',
      summary: count && secondary
        ? `${plural(count, 'marcha', 'marchas')} y ${plural(secondary, 'pieza', 'piezas')} dedicadas, con sus autores y grabaciones.`
        : `${count ? plural(count, 'marcha dedicada', 'marchas dedicadas') : plural(secondary, 'pieza dedicada', 'piezas dedicadas')}, con sus autores.`,
      href: rootHref(row, '#musica'),
      linkLabel: 'Seguir este hilo →',
    }
  }

  if (row.activity_kind === 'posters') {
    return {
      ...base,
      kicker: 'Hermandad → cartelería → autores',
      summary: `${plural(count, 'cartel documentado', 'carteles documentados')}, con sus autores.`,
      href: rootHref(row, '#carteles'),
      linkLabel: 'Recorrer la cartelería →',
    }
  }

  if (row.activity_kind === 'band_brotherhoods') {
    return {
      ...base,
      kicker: 'Banda → hermandades → relaciones',
      summary: `Vinculada a ${plural(count, 'hermandad', 'hermandades')}, con su relación musical documentada.`,
      href: rootHref(row),
      linkLabel: 'Seguir relaciones →',
    }
  }

  if (row.activity_kind === 'step_personnel') {
    return {
      ...base,
      kicker: 'Hermandad → pasos → capataces',
      summary: `${plural(count, 'paso', 'pasos')}${secondary ? ` con ${plural(secondary, 'capataz actual', 'capataces actuales')}` : ''}.`,
      href: rootHref(row),
      linkLabel: 'Descubrir los pasos →',
    }
  }

  if (row.activity_kind === 'titularity') {
    return {
      ...base,
      kicker: 'Hermandad → titulares → imágenes',
      summary: `${plural(count, 'titular documentado', 'titulares documentados')}, con sus imágenes y advocaciones.`,
      href: rootHref(row, '#titulares'),
      linkLabel: 'Descubrir titulares →',
    }
  }

  if (row.activity_kind === 'brotherhood_steps') {
    return {
      ...base,
      kicker: 'Hermandad → pasos → patrimonio',
      summary: `${plural(count, 'paso documentado', 'pasos documentados')}, con su patrimonio y acompañamiento musical.`,
      href: rootHref(row),
      linkLabel: 'Recorrer sus pasos →',
    }
  }

  if (row.activity_kind === 'discography') {
    return {
      ...base,
      kicker: 'Banda → discografía → grabaciones',
      summary: `${plural(count, 'trabajo discográfico', 'trabajos discográficos')}${secondary ? ` y ${plural(secondary, 'grabación', 'grabaciones')}` : ''}.`,
      href: rootHref(row, '#discografia'),
      linkLabel: 'Abrir discografía →',
    }
  }

  if (row.activity_kind === 'image_authorship') {
    return {
      ...base,
      kicker: 'Imagen → autoría → otras obras',
      summary: `Autoría documentada: ${plural(count, 'autor', 'autores')}, con sus otras obras.`,
      href: rootHref(row),
      linkLabel: 'Abrir la imagen →',
    }
  }

  if (row.activity_kind === 'step_phases') {
    return {
      ...base,
      kicker: 'Paso → fases → autores',
      summary: `${plural(count, 'fase documentada', 'fases documentadas')} en la historia del paso, con talleres y autores.`,
      href: rootHref(row),
      linkLabel: 'Recorrer el paso →',
    }
  }

  if (row.activity_kind === 'heritage_interventions') {
    return {
      ...base,
      kicker: `${row.root_type === 'image' ? 'Imagen' : row.root_type === 'step' ? 'Paso' : 'Hermandad'} → patrimonio → autores`,
      summary: `${plural(count, 'intervención documentada', 'intervenciones documentadas')}${secondary ? `, con ${plural(secondary, 'autor', 'autores')}` : ''}.`,
      href: rootHref(row),
      linkLabel: 'Explorar patrimonio →',
    }
  }

  if (row.activity_kind === 'heritage_updates') {
    return {
      ...base,
      kicker: 'Patrimonio → intervenciones → cronología',
      summary: `${plural(count, 'actuación nueva', 'actuaciones nuevas')} en su cronología patrimonial.`,
      href: rootHref(row),
      linkLabel: 'Ver cronología →',
    }
  }

  return null
}

function rankDiscovery(rows, blockedRoots) {
  return rows
    .filter((row) => DISCOVERY_KINDS.has(row.activity_kind))
    .filter((row) => !blockedRoots.has(row.root_entity_id))
    .filter((row) => rootHref(row))
    .sort((a, b) => {
      const priority = (Number(b.priority) || 0) - (Number(a.priority) || 0)
      if (priority) return priority
      return `${a.root_name}:${a.activity_kind}`.localeCompare(`${b.root_name}:${b.activity_kind}`, 'es')
    })
}

function chooseDiscovery(rows, today, blockedRoots) {
  const candidates = rankDiscovery(rows, blockedRoots).slice(0, DISCOVERY_POOL_SIZE)

  if (!candidates.length) return null
  return candidates[stableIndex(`${today}:discovery`, candidates.length)]
}

async function marchCard(supabase, marchEntityId) {
  if (!marchEntityId) return null
  const entity = await entityById(supabase, marchEntityId)
  if (!entity) return null

  const marchResult = await supabase
    .from('marches')
    .select('entity_id, composition_year, composition_date_text, youtube_video_id, description')
    .eq('entity_id', marchEntityId)
    .maybeSingle()
  if (marchResult.error) throw marchResult.error
  const march = marchResult.data || {}

  const [authorsResult, dedicationsResult, recordingsResult, tracksResult] = await Promise.all([
    supabase
      .from('march_authors')
      .select('agent_entity_id, author_role')
      .eq('march_entity_id', marchEntityId),
    supabase
      .from('march_dedications')
      .select('dedicatee_entity_id, dedication_text')
      .eq('march_entity_id', marchEntityId)
      .eq('status', 'published'),
    supabase
      .from('march_recordings')
      .select('youtube_video_id, external_url, band_entity_id, title, is_featured')
      .eq('march_entity_id', marchEntityId)
      .eq('status', 'published')
      .order('is_featured', { ascending: false })
      .limit(1),
    supabase
      .from('band_release_tracks')
      .select('release_id, spotify_url')
      .eq('march_entity_id', marchEntityId),
  ])

  const authors = assertQuery(authorsResult, 'No se pudieron consultar los autores de la marcha')
  const dedications = assertQuery(dedicationsResult, 'No se pudieron consultar las dedicatorias de la marcha')
  const recordings = assertQuery(recordingsResult, 'No se pudieron consultar las grabaciones de la marcha')
  const tracks = assertQuery(tracksResult, 'No se pudieron consultar las pistas discográficas de la marcha')

  const composerLink = authors.find((item) => item.author_role === 'composer') || authors[0]
  const dedication = dedications[0]
  const recording = recordings[0]

  let spotifyUrl = ''
  let release = null
  if (tracks.length) {
    const releaseIds = [...new Set(tracks.map((item) => item.release_id).filter(Boolean))]
    const releases = releaseIds.length
      ? assertQuery(
          await supabase
            .from('band_releases')
            .select('id, band_entity_id, title, cover_image_path, cover_image_alt')
            .in('id', releaseIds)
            .eq('status', 'published'),
          'No se pudieron validar los lanzamientos de la marcha'
        )
      : []
    const releaseById = new Map(releases.map((item) => [item.id, item]))
    const sameRecordingBand = (item) => {
      const itemRelease = releaseById.get(item.release_id)
      return itemRelease && recording?.band_entity_id && itemRelease.band_entity_id === recording.band_entity_id
    }
    const exactRecordingTrack = tracks.find((item) => (
      recording?.external_url
      && item.spotify_url === recording.external_url
      && releaseById.has(item.release_id)
    ))
    const featuredTrack = exactRecordingTrack
      || tracks.find((item) => item.spotify_url && sameRecordingBand(item))
      || tracks.find((item) => sameRecordingBand(item))
      || tracks.find((item) => item.spotify_url && releaseById.has(item.release_id))
      || tracks.find((item) => releaseById.has(item.release_id))
      || null
    release = featuredTrack ? releaseById.get(featuredTrack.release_id) || null : null
    spotifyUrl = featuredTrack?.spotify_url || ''
  }

  const bandEntityId = recording?.band_entity_id || release?.band_entity_id || null
  const [composer, dedicatee, band] = await Promise.all([
    composerLink?.agent_entity_id ? entityById(supabase, composerLink.agent_entity_id) : Promise.resolve(null),
    dedication?.dedicatee_entity_id ? entityById(supabase, dedication.dedicatee_entity_id) : Promise.resolve(null),
    bandEntityId ? entityById(supabase, bandEntityId) : Promise.resolve(null),
  ])

  const videoId = recording?.youtube_video_id || march.youtube_video_id || ''
  const listenUrl = videoId
    ? `https://www.youtube.com/watch?v=${videoId}`
    : recording?.external_url || spotifyUrl || ''
  const currentYear = madridYear()
  const compositionYear = Number(march.composition_year) || null
  const anniversary = compositionYear ? currentYear - compositionYear : 0
  const whyToday = anniversary >= 25 && anniversary % 25 === 0
    ? `En ${currentYear} se cumplen ${anniversary} años de su composición.`
    : ''

  return {
    id: entity.id,
    title: entity.name,
    // Portada v2 (paso 5): enlaces a la ficha de la marcha y a su autor.
    href: entity.slug ? `/marchas/${entity.slug}` : '',
    composer: publicText(composer?.name),
    composerHref: composer?.slug && publicText(composer?.name) ? `/autores/${composer.slug}` : '',
    year: march.composition_year || march.composition_date_text || '',
    dedicatee: dedicatee?.name || dedication?.dedication_text || '',
    performedBy: band?.name || '',
    bandHref: entityHref(band),
    // Sin repetir «<marcha> · <banda>» cuando la grabación no tiene disco propio.
    releaseTitle: informativeReleaseTitle(release?.title || recording?.title, entity.name, band?.name),
    releaseHref: band?.slug && release ? `/bandas/${band.slug}#discografia` : '',
    coverImagePath: release?.cover_image_path || '',
    coverImageAlt: release?.cover_image_alt || (release?.title ? `Portada de ${release.title}` : ''),
    videoId,
    listenUrl,
    whyToday,
  }
}

export async function getTodayHomeContentV2() {
  const fallback = {
    ephemeris: null,
    editorial: null,
    fact: null,
    discovery: null,
    march: null,
  }

  try {
    const supabase = await createClient()
    const today = madridDateKey()

    const [overridesResult, ephemerisResult, editorialResult, discoveryResult] = await Promise.all([
      supabase
        .from('daily_overrides')
        .select('id, publish_date, content_type, title, summary, entity_id, editorial_content_id, march_entity_id, event_entity_id, sort_order')
        .eq('publish_date', today)
        .eq('status', 'published')
        .order('sort_order'),
      // «Tal día como hoy» / «Esta semana en la historia» (23/11/2026). Si falla,
      // la portada sigue sin efeméride.
      getEphemerisCandidates().catch((error) => {
        console.error('[Hilo Cofrade] Efemérides no disponibles en Hoy', {
          error: error instanceof Error ? error.message : String(error),
        })
        return []
      }),
      supabase.from('daily_editorial_candidates').select('*'),
      supabase
        .from('home_knowledge_threads')
        .select(DISCOVERY_SELECT)
        .in('activity_kind', [...DISCOVERY_KINDS])
        .gte('priority', DISCOVERY_FAST_PATH_PRIORITY),
    ])

    const overrides = assertQuery(overridesResult, 'No se pudieron consultar las excepciones editoriales del día')
    const editorialCandidates = assertQuery(editorialResult, 'No se pudieron consultar los contenidos diarios')
    const discoveryRows = assertQuery(discoveryResult, 'No se pudieron consultar los hilos candidatos del día')

    const ephemerisOverride = overrides.find((item) => item.content_type === 'ephemeris') || null
    // La efeméride elegida en el Panel manda; si no, la del día (o de la semana).
    const ephemeris = ephemerisOverride
      ? await ephemerisCard(supabase, null, ephemerisOverride)
      : ephemerisCardFromSelection(selectEphemeris(ephemerisResult, today), today)

    const editorialOverride = overrides.find((item) => item.content_type === 'curiosity') || null
    const factOverride = overrides.find((item) => item.content_type === 'fact') || null
    let editorial = null
    let fact = null
    if (editorialOverride) {
      editorial = await editorialOverrideCard(supabase, editorialOverride)
    } else {
      const selectedEditorial = chooseCandidate(
        editorialCandidates.filter((item) => item.content_type !== 'fact'),
        `${today}:editorial`
      )
      editorial = await editorialCard(supabase, selectedEditorial)
    }

    if (factOverride) {
      fact = await editorialOverrideCard(supabase, factOverride)
    } else {
      const selectedFact = chooseCandidate(
        editorialCandidates.filter((item) => item.content_type === 'fact'),
        `${today}:fact`
      )
      fact = await editorialCard(supabase, selectedFact, 'fact')
    }

    const blockedRoots = new Set([
      ephemeris?.rootEntityId,
      editorial?.rootEntityId,
      fact?.rootEntityId,
    ].filter(Boolean))
    let discoveryPool = discoveryRows
    if (rankDiscovery(discoveryPool, blockedRoots).length < DISCOVERY_POOL_SIZE) {
      discoveryPool = assertQuery(
        await selectAllRows(() => supabase
          .from('home_knowledge_threads')
          .select(DISCOVERY_SELECT)
          .in('activity_kind', [...DISCOVERY_KINDS]), { tieBreaker: 'thread_key' }),
        'No se pudieron ampliar los hilos candidatos del día'
      )
    }
    const selectedDiscovery = chooseDiscovery(discoveryPool, today, blockedRoots)
    const discovery = discoveryCardFromRow(selectedDiscovery)

    let publicMarch = null
    try {
      const marchOverride = overrides.find((item) => item.content_type === 'march') || null
      const marchCandidates = marchOverride
        ? []
        : await getDailyMarchCandidates(supabase, today)
      const marchEntityId = marchOverride?.march_entity_id
        || chooseCandidate(marchCandidates, `${today}:march`)?.entity_id
        || null
      const march = await marchCard(supabase, marchEntityId)

      publicMarch = march
        && publicText(march.title)
        && publicText(march.composer)
        && (march.listenUrl || march.releaseHref || march.bandHref)
        ? march
        : null
    } catch (error) {
      console.error('[Hilo Cofrade] No se pudo cargar la Marcha del día', {
        error: error instanceof Error ? error.message : String(error),
      })
    }

    return {
      ephemeris: featureCardOrNull(ephemeris),
      editorial: featureCardOrNull(editorial),
      fact: featureCardOrNull(fact),
      discovery: featureCardOrNull(discovery),
      march: publicMarch,
    }
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo cargar Hoy 2.0', {
      error: error instanceof Error ? error.message : String(error),
    })
    return fallback
  }
}

export async function getHomeExploreStats({ throwOnError = false } = {}) {
  const unavailable = {
    directories: [
      { key: 'brotherhood', label: 'Hermandades', count: null, href: '/hermandades', detail: 'Historia · titulares · cultos · pasos · música' },
      { key: 'image', label: 'Imágenes', count: null, href: '/imagenes', detail: 'Autoría · cronología · restauraciones · pasos' },
      { key: 'step', label: 'Pasos', count: null, href: '/pasos', detail: 'Patrimonio · fases · autores · capataces · música' },
      { key: 'band', label: 'Bandas', count: null, href: '/bandas', detail: 'Trayectoria · acompañamientos · discografía · relaciones' },
    ],
    graph: [
      { key: 'march', count: null, label: 'marchas documentadas' },
      { key: 'agent', count: null, label: 'autores, artistas y profesionales' },
      { key: 'heritage_asset', count: null, label: 'elementos patrimoniales' },
      { key: 'event', count: null, label: 'acontecimientos' },
    ],
  }

  try {
    const supabase = await createClient()
    const results = await Promise.allSettled([
      getPublicEntityDirectory({ throwOnError }),
      ...GRAPH_TYPES.map((entityType) => (
        supabase
          .from('entities')
          .select('id', { count: 'exact', head: true })
          .eq('entity_type', entityType)
          .eq('status', 'published')
      )),
    ])
    if (throwOnError) {
      for (const result of results) {
        if (result.status === 'rejected') throw result.reason
        if (result.value?.error) throw result.value.error
      }
    }
    const counts = new Map()
    const directoryResult = results[0]

    if (directoryResult.status === 'fulfilled') {
      const directoryItems = directoryResult.value
      for (const item of directoryItems) {
        counts.set(item.kind, (counts.get(item.kind) || 0) + 1)
      }
    } else {
      console.error('[Hilo Cofrade] No se pudieron contar los directorios de la Home', {
        error: directoryResult.reason instanceof Error ? directoryResult.reason.message : String(directoryResult.reason),
      })
    }

    GRAPH_TYPES.forEach((entityType, index) => {
      const result = results[index + 1]
      if (result.status === 'rejected') {
        console.error(`[Hilo Cofrade] No se pudo contar ${entityType} en la Home`, {
          error: result.reason instanceof Error ? result.reason.message : String(result.reason),
        })
        return
      }

      if (result.value.error) {
        console.error(`[Hilo Cofrade] No se pudo contar ${entityType} en la Home`, {
          error: result.value.error.message,
        })
        return
      }

      counts.set(entityType, Number(result.value.count) || 0)
    })

    return {
      directories: unavailable.directories.map((item) => ({
        ...item,
        count: counts.has(item.key) ? counts.get(item.key) : null,
      })),
      graph: unavailable.graph.map((item) => ({
        ...item,
        count: counts.has(item.key) ? counts.get(item.key) : null,
      })),
    }
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudieron cargar las magnitudes de la Home', {
      error: error instanceof Error ? error.message : String(error),
    })
    if (throwOnError) throw error
    return unavailable
  }
}
