import 'server-only'

import { unstable_cache } from 'next/cache'
import { getPublishedEntityCoverMediaMap } from '@/lib/supabase/entity-media'
import { createPublicClient } from '@/lib/supabase/public'
import { loadPublicRowsInBatches } from '@/lib/supabase/public-query-batches'
import { musicPeriodDayId, pairProvinceOutings, programmeHabits, programmeNazarenos, programmeSchedule, referenceMusicPeriods } from '@/lib/holy-week-programme-app'
import { cortejoOpening, crossGuideSummary, placeInsignias } from '@/lib/processional-cortejo'
import { loadProgrammeCortejoExtras } from '@/lib/supabase/holy-week-cortejo'
import {
  PROGRAMME_BROTHERHOOD_SLUGS,
  PROGRAMME_CONFIG_VERSION,
  accentColor,
  bandSegment,
  isSilentStep,
  orderBandsBySegment,
  PROGRAMME_DAYS,
  PROGRAMME_YEAR,
  REFERENCE_YEAR,
  campanaTime,
  pickYearOuting,
  programmeMusicPeriods,
  brotherhoodInSentence,
  dayPositions,
  isHolyWeekStep,
  orderSteps,
  positionMove,
  routeLegs,
  sortDayItems,
  stepTitle,
} from '@/lib/holy-week-programme'

// Programa de mano: una carga para toda la semana (unas 75 hermandades) en
// consultas por lotes, sin N+1. Si una consulta secundaria falla, la página se
// pinta con lo que haya (orden y escudos), nunca con datos inventados.

const OUTING_FROM = `${REFERENCE_YEAR}-03-27`
const OUTING_TO = `${REFERENCE_YEAR}-04-05`
// Salidas oficiales del propio año del programa (las que ya se han publicado).
const PROGRAMME_FROM = PROGRAMME_DAYS.map((day) => day.date).filter(Boolean).sort()[0] || `${PROGRAMME_YEAR}-01-01`
const PROGRAMME_TO = PROGRAMME_DAYS.map((day) => day.date).filter(Boolean).sort().at(-1) || `${PROGRAMME_YEAR}-12-31`
const OUTING_FIELDS = 'id, brotherhood_entity_id, title, outing_date, outing_type, departure_time, return_time, origin_text, origin_place_id, route_summary, confirmation_status'
const NON_HOLY_WEEK_MUSIC = /(gloria|rosario|eucarist|romer|corpus|triunfal|extraordinari)/

function rows(result, label) {
  if (result.error) throw new Error(`${label}: ${result.error.message}`)
  return result.data || []
}

function soft(result) {
  return result?.error ? [] : (result?.data || [])
}

function normalized(value = '') {
  return String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

function isCruzDeGuia(position = '') {
  return normalized(position).includes('cruz de guia')
}

// Consulta opcional por lotes (listas de ~200 hermandades): si falla, la
// página se pinta sin ese dato, nunca con datos inventados.
async function softBatches(ids, queryBatch, label) {
  try {
    return await loadPublicRowsInBatches(ids, queryBatch, label)
  } catch (error) {
    console.error(`[Hilo Cofrade] ${label}`, error instanceof Error ? error.message : String(error))
    return []
  }
}

// Ruta del almacenamiento → URL pública (las rutas /… y https:// quedan igual).
export function publicMediaPath(supabase, path = '') {
  const value = String(path || '').trim()
  if (!value || value.startsWith('/') || /^https?:\/\//i.test(value)) return value
  return supabase.storage.from('hilo-media').getPublicUrl(value).data.publicUrl
}

function timeKey(time = '') {
  if (!time) return '99:99'
  return time < '06:00' ? `3${time}` : time
}

// Hermandades de la provincia de Sevilla con salida de Semana Santa en 2026
// (referencia) o en 2027: se leen de sus salidas, sin lista fija.
async function loadProvinceCandidates(supabase, capitalIds) {
  const [referenceResult, currentResult] = await Promise.all([
    supabase.from('outings').select(OUTING_FIELDS).eq('status', 'published').gte('outing_date', OUTING_FROM).lte('outing_date', OUTING_TO).order('outing_date').limit(2000),
    supabase.from('outings').select(OUTING_FIELDS).eq('status', 'published').gte('outing_date', PROGRAMME_FROM).lte('outing_date', PROGRAMME_TO).order('outing_date').limit(2000),
  ])
  const capital = new Set(capitalIds)
  const outings = [...soft(referenceResult), ...soft(currentResult)].filter((outing) => !capital.has(outing.brotherhood_entity_id))
  const ids = [...new Set(outings.map((outing) => outing.brotherhood_entity_id).filter(Boolean))]
  if (!ids.length) return { outings: [], brotherhoods: [], entities: [], municipalities: new Map() }

  const [brotherhoods, entities] = await Promise.all([
    softBatches(ids, (batch) => supabase.from('brotherhoods').select('entity_id, popular_name, crest_path, canonical_see_place_id, neighborhood, municipality_id').in('entity_id', batch), 'Programa 2027: hermandades de la provincia'),
    softBatches(ids, (batch) => supabase.from('entities').select('id, slug, name').eq('status', 'published').in('id', batch), 'Programa 2027: fichas de la provincia'),
  ])
  const municipalityIds = [...new Set(brotherhoods.map((brotherhood) => brotherhood.municipality_id).filter(Boolean))]
  const municipalityRows = municipalityIds.length
    ? soft(await supabase.from('municipalities').select('id, name, slug, province').in('id', municipalityIds))
    : []
  // Solo la provincia de Sevilla; la capital va por el orden de paso del Consejo.
  const municipalities = new Map(municipalityRows
    .filter((row) => normalized(row.province) === 'sevilla' && row.slug !== 'sevilla')
    .map((row) => [row.id, row]))
  const published = new Set(entities.map((entity) => entity.id))
  const inProvince = brotherhoods.filter((brotherhood) => published.has(brotherhood.entity_id) && municipalities.has(brotherhood.municipality_id))
  const keep = new Set(inProvince.map((brotherhood) => brotherhood.entity_id))
  return {
    outings: outings.filter((outing) => keep.has(outing.brotherhood_entity_id)),
    brotherhoods: inProvince,
    entities: entities.filter((entity) => keep.has(entity.id)),
    municipalities,
  }
}

async function loadProgramme() {
  const supabase = createPublicClient()

  const entities = rows(await supabase
    .from('entities')
    .select('id, slug, name')
    .eq('status', 'published')
    .in('slug', PROGRAMME_BROTHERHOOD_SLUGS), 'Programa 2027: hermandades')
  const capitalIds = entities.map((entity) => entity.id)
  if (!capitalIds.length) return { days: [], generatedAt: new Date().toISOString() }

  const [brotherhoodsResult, outingsResult, currentOutingsResult, province, nazarenosRows] = await Promise.all([
    supabase.from('brotherhoods').select('entity_id, popular_name, crest_path, canonical_see_place_id, neighborhood').in('entity_id', capitalIds),
    supabase.from('outings').select(OUTING_FIELDS).eq('status', 'published').gte('outing_date', OUTING_FROM).lte('outing_date', OUTING_TO).in('brotherhood_entity_id', capitalIds).order('outing_date'),
    supabase.from('outings').select(OUTING_FIELDS).eq('status', 'published').gte('outing_date', PROGRAMME_FROM).lte('outing_date', PROGRAMME_TO).in('brotherhood_entity_id', capitalIds).order('outing_date'),
    loadProvinceCandidates(supabase, capitalIds),
    softBatches(capitalIds, (batch) => supabase.from('brotherhood_procession_stats').select('brotherhood_entity_id, penitents_count, total_nazarenos_count, acolytes_count, monaguillos_count, musical_accompaniment_count, total_procession_count').eq('status', 'published').eq('year', REFERENCE_YEAR).in('brotherhood_entity_id', batch), 'Programa 2027: nazarenos'),
  ])
  const nazarenosByBrotherhood = new Map(nazarenosRows.map((row) => [row.brotherhood_entity_id, row]))

  // Colores, pasos y música de la capital y de la provincia, por lotes.
  const ids = [...capitalIds, ...province.entities.map((entity) => entity.id)]
  const [colors, stepLinkRows, musicRows, habitRows, cortejoExtras] = await Promise.all([
    softBatches(ids, (batch) => supabase.from('published_brotherhood_colors').select('brotherhood_entity_id, hex_value, color_role, sort_order').in('brotherhood_entity_id', batch).order('sort_order'), 'Programa 2027: colores'),
    softBatches(ids, (batch) => supabase.from('brotherhood_steps').select('brotherhood_entity_id, step_entity_id, date_to').eq('status', 'published').in('brotherhood_entity_id', batch), 'Programa 2027: pasos'),
    // Vigentes, los que tocan en el año del programa (altas y despedidas de 2027)
    // y los que acaban en 2026 (referencia de la provincia sin banda de 2027).
    softBatches(ids, (batch) => supabase.from('music_accompaniment_periods').select('brotherhood_entity_id, band_entity_id, step_entity_id, position, outing_type, public_step_name, is_current, year_from, year_to, date_from, date_to').eq('status', 'published').or(`is_current.eq.true,year_from.eq.${PROGRAMME_YEAR},year_to.gte.${PROGRAMME_YEAR},year_to.eq.${REFERENCE_YEAR}`).in('brotherhood_entity_id', batch), 'Programa 2027: música'),
    // Hábitos subidos a la ficha (con su imagen), tal cual: cromo #tunica-<id>.
    softBatches(ids, (batch) => supabase.from('brotherhood_habits').select('id, brotherhood_entity_id, name, image_path, image_alt, sort_order').eq('status', 'published').not('image_path', 'is', null).in('brotherhood_entity_id', batch).order('sort_order'), 'Programa 2027: hábitos'),
    // Cruz de Guía (pieza y foto) e insignias de Patrimonio, como en la ficha.
    loadProgrammeCortejoExtras(supabase, ids).catch((error) => {
      console.error('[Hilo Cofrade] Programa 2027: Cruz de Guía e insignias', error instanceof Error ? error.message : String(error))
      return new Map()
    }),
  ])

  const brotherhoods = [...rows(brotherhoodsResult, 'Programa 2027: fichas'), ...province.brotherhoods]
  const stepLinks = stepLinkRows.filter((link) => !link.date_to)
  const holyWeek = (period) => !NON_HOLY_WEEK_MUSIC.test(normalized(period.outing_type))
  const live = programmeMusicPeriods(musicRows, PROGRAMME_YEAR).filter(holyWeek)
  // Provincia: la banda de 2026, marcada como referencia, donde no consta la de 2027.
  const provinceIds = new Set(province.entities.map((entity) => entity.id))
  const music = [...live, ...referenceMusicPeriods(musicRows.filter(holyWeek), live, provinceIds)]
  // De la capital: las de 2027 (pueden traer solo la fecha) y las de 2026.
  const currentOutings = soft(currentOutingsResult)
  const referenceOutings = soft(outingsResult)
  const outings = [...currentOutings, ...referenceOutings, ...province.outings]

  // Pasos que la ficha muestra a través de su acompañamiento musical aunque el
  // paso aún no esté publicado (p. ej. el palio de Santa Cruz): entran en el
  // cortejo con su nombre, sin enlace.
  const stepIds = [...new Set([
    ...stepLinks.map((link) => link.step_entity_id),
    ...music.map((period) => period.step_entity_id).filter(Boolean),
  ])]
  const bandIds = [...new Set(music.map((period) => period.band_entity_id).filter(Boolean))]
  const placeIds = [...new Set([
    ...outings.map((outing) => outing.origin_place_id),
    ...brotherhoods.map((brotherhood) => brotherhood.canonical_see_place_id),
  ].filter(Boolean))]

  const officialIds = outings
    .filter((outing) => String(outing.outing_date || '').startsWith(`${PROGRAMME_YEAR}-`) && outing.departure_time)
    .map((outing) => outing.id)
    .filter(Boolean)
  const [stepEntities, stepRows, bandEntities, bandRows, placeRows, scheduleRows, stepPhotos] = await Promise.all([
    softBatches(stepIds, (batch) => supabase.from('entities').select('id, slug, name, status').in('id', batch), 'Programa 2027: nombres de pasos'),
    softBatches(stepIds, (batch) => supabase.from('steps').select('entity_id, step_type').in('entity_id', batch), 'Programa 2027: tipos de paso'),
    softBatches(bandIds, (batch) => supabase.from('entities').select('id, slug, name').eq('status', 'published').in('id', batch), 'Programa 2027: bandas'),
    softBatches(bandIds, (batch) => supabase.from('bands').select('entity_id, logo_path, logo_background_color').in('entity_id', batch), 'Programa 2027: escudos de bandas'),
    softBatches(placeIds, (batch) => supabase.from('places').select('id, name').in('id', batch), 'Programa 2027: lugares'),
    softBatches(officialIds, (batch) => supabase.from('outing_schedule_items').select('outing_id, label, item_time, time_text').in('outing_id', batch), 'Programa 2027: hitos'),
    // Fotografía de portada de cada paso (con derechos públicos), como en su ficha.
    getPublishedEntityCoverMediaMap(stepIds, { entityTypesById: new Map(stepIds.map((id) => [id, 'step'])) }),
  ])
  const scheduleByOuting = new Map()
  for (const row of scheduleRows) {
    if (!scheduleByOuting.has(row.outing_id)) scheduleByOuting.set(row.outing_id, [])
    scheduleByOuting.get(row.outing_id).push(row)
  }

  const stepEntityById = new Map(stepEntities.map((step) => [step.id, step]))
  const stepTypeById = new Map(stepRows.map((step) => [step.entity_id, step.step_type]))
  const bandEntityById = new Map(bandEntities.map((band) => [band.id, band]))
  const bandById = new Map(bandRows.map((band) => [band.entity_id, band]))
  const placeById = new Map(placeRows.map((place) => [place.id, place.name]))
  const brotherhoodById = new Map(brotherhoods.map((brotherhood) => [brotherhood.entity_id, brotherhood]))
  const entityBySlug = new Map(entities.map((entity) => [entity.slug, entity]))

  function photoOf(stepId) {
    const media = stepPhotos.get(stepId)
    if (!media?.path) return null
    return {
      src: media.path,
      alt: media.alt || '',
      focus: `${media.mobileFocusX ?? 50}% ${media.mobileFocusY ?? 50}%`,
    }
  }

  function bandOf(period) {
    const entity = bandEntityById.get(period.band_entity_id)
    if (!entity) return null
    const band = bandById.get(period.band_entity_id) || {}
    return {
      slug: entity.slug,
      name: entity.name,
      href: `/bandas/${entity.slug}`,
      logoPath: band.logo_path || '',
      logoBackground: band.logo_background_color || '',
      ...(period.reference ? { reference: true } : {}),
    }
  }

  function cortejoFor(entity, entry) {
    // `musicDay` (provincia con varias salidas): solo los pasos y bandas cuyo
    // acompañamiento publicado nombra esa jornada; sin pasos de la ficha
    // sueltos ni insignias, que no dicen en qué salida van.
    const byDay = Boolean(entry.musicDay)
    const periods = music.filter((period) => period.brotherhood_entity_id === entity.id
      && (!byDay || musicPeriodDayId(period.outing_type) === entry.musicDay))
    if (byDay && !periods.length) return []
    const linkedIds = byDay ? [] : stepLinks
      .filter((link) => link.brotherhood_entity_id === entity.id)
      .map((link) => link.step_entity_id)
      .filter((id) => stepEntityById.get(id)?.status === 'published')
    const fromMusic = periods.map((period) => period.step_entity_id).filter(Boolean)
    const steps = [...new Set([...linkedIds, ...fromMusic])]
      .map((id) => {
        const step = stepEntityById.get(id)
        if (step) return { id: step.id, slug: step.slug, name: step.name, published: step.status === 'published', type: stepTypeById.get(step.id) || '' }
        // Paso en borrador (la lectura pública no lo ve): basta su nombre público.
        const name = periods.find((period) => period.step_entity_id === id && period.public_step_name)?.public_step_name
        return name ? { id, slug: id, name, published: false, type: '' } : null
      })
      .filter((step) => step && isHolyWeekStep(step.type))
      .filter((step) => !entry.steps || entry.steps.includes(step.slug))
      .filter((step) => !entry.withoutSteps || !entry.withoutSteps.includes(step.slug))

    const bandsOf = (filter) => {
      const seen = new Set()
      return periods.filter(filter).map(bandOf).filter((band) => {
        if (!band || seen.has(band.slug)) return false
        seen.add(band.slug)
        return true
      })
    }

    // HC-CORTEJO-VISUAL-01: las mismas reglas que «En la calle» de la ficha.
    // Insignias documentadas delante de su paso (o aparte, sin puesto) y la
    // Cruz de Guía con su pieza, foto y banda. La Borriquita es la primera
    // salida del Amor y lleva la cruz; el cortejo nocturno abre con cruz alzada.
    const partial = Boolean(entry.steps)
    const opening = cortejoOpening(entity.slug, entry.outingTitle)
    const extras = byDay ? null : (cortejoExtras.get(entity.id) || null)
    const ordered = orderSteps(steps, entity.slug)
    const insignias = extras ? placeInsignias(extras.insignias, ordered.map((step) => ({ id: step.id, nombre: step.name }))) : { byStep: {}, unplaced: [] }
    const insigniaItem = (key, pieces, unplaced = false) => ({
      key,
      kind: 'insignias',
      title: pieces.length > 1 ? 'Insignias' : 'Insignia',
      names: pieces.map((piece) => piece.nombre),
      note: unplaced ? 'Puesto exacto sin documentar' : '',
      href: `/hermandades/${entity.slug}#patrimonio`,
      photo: null,
      bands: [],
    })

    const items = []
    for (const step of ordered) {
      const placed = insignias.byStep[step.id] || []
      if (placed.length) items.push(insigniaItem(`insignias-${step.slug}`, placed))
      items.push({
        key: step.slug,
        title: stepTitle(step.name),
        href: step.published ? `/pasos/${step.slug}` : '',
        photo: step.published ? photoOf(step.id) : null,
        silent: isSilentStep(entity.slug, step.slug),
        bands: orderBandsBySegment(bandsOf((period) => period.step_entity_id === step.id)
          .map((band) => ({ ...band, segment: bandSegment(entity.slug, band.slug) }))),
      })
    }
    if (partial && opening !== 'cruz-de-guia') return items

    if (!partial && insignias.unplaced.length) items.unshift(insigniaItem('insignias', insignias.unplaced, true))
    if (opening === 'cruz-alzada') {
      items.unshift({ key: 'cruz-alzada', kind: 'cross', title: 'Cruz alzada', href: '', photo: null, bands: [] })
      return items
    }
    const crossBands = bandsOf((period) => !period.step_entity_id && isCruzDeGuia(period.position))
    const cross = extras?.cross || null
    if (opening === 'cruz-de-guia' || crossBands.length || cross) {
      items.unshift({
        key: 'cruz-de-guia',
        kind: 'cross',
        title: 'Cruz de Guía',
        href: '',
        meta: crossGuideSummary(cross?.card),
        // Foto entera (sin recortar), como en la ficha; su crédito es de la foto.
        photo: cross?.photo?.path ? { src: cross.photo.path, alt: cross.photo.alt || 'Cruz de Guía', contain: true } : null,
        credit: cross?.photo?.credit || '',
        bands: crossBands,
      })
    }
    return items
  }

  function paletteOf(entity) {
    const palette = colors.filter((color) => color.brotherhood_entity_id === entity.id).map((color) => color.hex_value).filter(Boolean)
    return palette[0] ? accentColor(palette[0]) : ''
  }

  // Horario y recorrido campo a campo: 2027 solo donde ya está publicado.
  function scheduleFields({ current, reference, consejoTimes, brotherhood }) {
    const schedule = programmeSchedule({ current, reference, consejoTimes })
    const origin = current?.origin_text || placeById.get(current?.origin_place_id)
      || reference?.origin_text || placeById.get(reference?.origin_place_id)
      || placeById.get(brotherhood.canonical_see_place_id) || ''
    return {
      departure: schedule.departure,
      arrival: schedule.arrival,
      timesSource: schedule.timesSource,
      year: schedule.year,
      routeSource: schedule.routeSource,
      dateConfirmed: schedule.dateConfirmed,
      campana: schedule.timesSource === 'oficial' && current ? campanaTime(scheduleByOuting.get(current.id)) : '',
      origin,
      legs: routeLegs(schedule.routePoints),
    }
  }

  const habitRowsByBrotherhood = new Map()
  for (const row of habitRows) {
    if (!habitRowsByBrotherhood.has(row.brotherhood_entity_id)) habitRowsByBrotherhood.set(row.brotherhood_entity_id, [])
    // El Panel y la web guardan la ruta del almacenamiento (habitos/…), no la
    // URL pública: sin resolverla, la imagen del programa no cargaba.
    habitRowsByBrotherhood.get(row.brotherhood_entity_id).push({ ...row, image_path: publicMediaPath(supabase, row.image_path) })
  }

  // Foto de portada (la del primer paso con foto) y los hábitos subidos a la ficha.
  function finish(item, entity) {
    // La portada de la tarjeta es un paso (nunca la Cruz de Guía ni una insignia).
    const cover = item.cortejo.find((step) => !step.kind && step.photo)?.photo || null
    return { ...item, photo: cover, habits: programmeHabits({ rows: habitRowsByBrotherhood.get(entity.id) || [], slug: entity.slug }) }
  }

  // Provincia: una tarjeta por salida de Semana Santa, en su jornada.
  const provinceEntityById = new Map(province.entities.map((entity) => [entity.id, entity]))
  const provinceByDay = new Map()
  for (const brotherhood of province.brotherhoods) {
    const entity = provinceEntityById.get(brotherhood.entity_id)
    const municipality = province.municipalities.get(brotherhood.municipality_id)
    if (!entity || !municipality) continue
    const pairs = pairProvinceOutings(province.outings.filter((outing) => outing.brotherhood_entity_id === entity.id))
    // Con más de una salida en la semana, cada tarjeta lleva solo lo que su
    // acompañamiento publicado sitúa en esa jornada (p. ej. Jesús Nazareno de
    // Utrera: Oración en el Huerto el Domingo de Ramos; Nazareno y palio el
    // Viernes Santo). Si la música no nombra la jornada, va sin cortejo antes
    // que con uno equivocado.
    const single = pairs.length === 1 ? cortejoFor(entity, {}) : null
    const name = brotherhood.popular_name || entity.name
    for (const pair of pairs) {
      const cortejo = single || cortejoFor(entity, { musicDay: pair.dayId })
      const list = provinceByDay.get(pair.dayId) || []
      const repeated = list.filter((item) => item.slug === entity.slug).length
      list.push(finish({
        key: repeated ? `${entity.slug}-${repeated + 1}` : entity.slug,
        slug: entity.slug,
        name,
        officialName: entity.name,
        parentName: '',
        sentenceName: brotherhoodInSentence(name, entity.name),
        href: `/hermandades/${entity.slug}`,
        crestPath: brotherhood.crest_path || '',
        color: paletteOf(entity),
        scope: 'provincia',
        municipality: municipality.name,
        municipalitySlug: municipality.slug,
        neighborhood: brotherhood.neighborhood || '',
        uncertainDay: Boolean(pair.uncertainDay),
        ...scheduleFields({ current: pair.current, reference: pair.reference, consejoTimes: null, brotherhood }),
        cortejo,
        position: null,
        move: 0,
      }, entity))
      provinceByDay.set(pair.dayId, list)
    }
  }

  const days = PROGRAMME_DAYS.map((day) => {
    const items = day.entries.map((entry) => {
      const entity = entityBySlug.get(entry.slug)
      if (!entity) return null
      const brotherhood = brotherhoodById.get(entity.id) || {}
      const current = pickYearOuting(currentOutings, entity.id, PROGRAMME_YEAR, entry)
      const reference = pickYearOuting(referenceOutings, entity.id, REFERENCE_YEAR, entry)
      const name = entry.label || brotherhood.popular_name || entity.name

      const cortejo = cortejoFor(entity, entry)
      return finish({
        entry,
        key: entry.key || entry.slug,
        slug: entity.slug,
        name,
        officialName: entity.name,
        parentName: entry.label ? (brotherhood.popular_name || entity.name) : '',
        sentenceName: entry.label ? `la ${entry.label.replace(/^La /, '')}` : brotherhoodInSentence(brotherhood.popular_name || entity.name, entity.name),
        href: `/hermandades/${entity.slug}`,
        crestPath: brotherhood.crest_path || '',
        color: paletteOf(entity),
        scope: 'capital',
        municipality: 'Sevilla',
        municipalitySlug: 'sevilla',
        neighborhood: brotherhood.neighborhood || '',
        // Un horario oficial de 2027 manda sobre la nómina de 2026 del Consejo.
        ...scheduleFields({ current, reference, consejoTimes: entry.times || null, brotherhood }),
        nazarenos: programmeNazarenos({ row: nazarenosByBrotherhood.get(entity.id), entry }),
        cortejo,
      }, entity)
    }).filter(Boolean)

    const sorted = sortDayItems(day, items)
    const positions = dayPositions(day, sorted)
    // Provincia: por municipio y, dentro de cada uno, por hora de salida.
    const provinceItems = [...(provinceByDay.get(day.id) || [])].sort((a, b) => (
      a.municipality.localeCompare(b.municipality, 'es')
      || timeKey(a.departure).localeCompare(timeKey(b.departure))
      || a.name.localeCompare(b.name, 'es')
    ))
    return {
      id: day.id,
      short: day.short,
      name: day.name,
      date: day.date,
      dateLabel: day.dateLabel || '',
      kind: day.kind,
      status: day.status,
      order: day.order,
      note: day.note || '',
      items: sorted.map(({ entry, ...item }, index) => ({
        ...item,
        position: positions[index],
        move: positionMove(day, entry, positions[index]),
      })),
      provinceItems,
    }
  })

  return { days, generatedAt: new Date().toISOString() }
}

export const getHolyWeekProgramme = unstable_cache(
  loadProgramme,
  // v8b (9/12/2026): URL pública de los hábitos subidos (antes, ruta interna).
  // v10 (11/12/2026): distinguir la Cruz de Guía de la Borriquita y la cruz alzada del Amor.
  // v11 (15/12/2026): cortejo por jornada en la provincia con varias salidas.
  // v12 (27/12/2026): banda de 2026 como referencia en la provincia sin banda de 2027.
  // v13 (27/12/2026): nazarenos de 2026 en las cofradías de la capital.
  // v14 (28/12/2026): pestañas con el nombre completo de las vísperas y del Domingo de Ramos.
  ['semana-santa-sevilla-2027-programme-v14-pestanas', PROGRAMME_CONFIG_VERSION],
  { revalidate: 900, tags: ['public-holy-week-programme', 'public-brotherhood-detail'] },
)
