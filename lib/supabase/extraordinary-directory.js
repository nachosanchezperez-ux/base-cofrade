import { withScheduleChanges } from '@/lib/supabase/event-schedule-change'
import 'server-only'

import { createPublicClient } from '@/lib/supabase/public'
import { isProcessionalOutingMusic } from '@/lib/outing-music-sections'
import { getOutingTemporalState } from '@/lib/outing-temporal-state'
import { extraordinaryDetailHref, isStandaloneExtraordinaryPath } from '@/lib/agenda-event-url-policy'
import { ANDALUSIAN_PROVINCE_NAMES, extraordinaryKind, normalizeConfirmation, normalizeDatePrecision, outingImages, provinceKey, temporalWindow, territorialScope } from '@/lib/extraordinary-andalucia'

// Papeles de outing_entities que nombran a la imagen que sale a la calle.
const OUTING_IMAGE_ROLES = ['presiding_image', 'processional_image', 'titular']

function assertRows(result, label) {
  if (result.error) throw new Error(`${label}: ${result.error.message}`)
  return result.data || []
}

function dateParts(value) {
  if (!value) return { day: '', month: '', year: '', label: '', weekdayLabel: '', weekday: '' }

  const date = new Date(`${value}T12:00:00`)
  const day = new Intl.DateTimeFormat('es-ES', {
    day: '2-digit',
    timeZone: 'Europe/Madrid',
  }).format(date)
  const month = new Intl.DateTimeFormat('es-ES', {
    month: 'short',
    timeZone: 'Europe/Madrid',
  }).format(date).replace('.', '').toUpperCase()
  const year = new Intl.DateTimeFormat('es-ES', {
    year: 'numeric',
    timeZone: 'Europe/Madrid',
  }).format(date)
  const label = new Intl.DateTimeFormat('es-ES', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Madrid',
  }).format(date)
  const weekdayRaw = new Intl.DateTimeFormat('es-ES', {
    weekday: 'long',
    timeZone: 'Europe/Madrid',
  }).format(date)
  const dayMonth = new Intl.DateTimeFormat('es-ES', {
    day: 'numeric',
    month: 'long',
    timeZone: 'Europe/Madrid',
  }).format(date)
  const weekday = `${weekdayRaw.charAt(0).toUpperCase()}${weekdayRaw.slice(1)}`

  return {
    day,
    month,
    year,
    label,
    weekday,
    weekdayLabel: `${weekday} ${dayMonth}`,
  }
}

function monthMeta(value) {
  if (!value) return { key: 'sin-fecha', label: 'Sin fecha' }
  const date = new Date(`${value}T12:00:00`)
  const label = new Intl.DateTimeFormat('es-ES', {
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Madrid',
  }).format(date)
  return {
    key: value.slice(0, 7),
    label: label.toLocaleUpperCase('es'),
  }
}

function timeLabel(value) {
  return value ? String(value).slice(0, 5) : ''
}

function publicBrotherhoodHref(entity) {
  return entity?.slug && entity.status === 'published' && entity.entity_type === 'brotherhood'
    ? `/hermandades/${entity.slug}`
    : ''
}

function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('es')
}

function scheduleReturnLabel(rows = []) {
  const entry = rows.find((item) => {
    const label = normalizeText(item.label)
    return label.includes('entrada')
      || label.includes('recogida')
      || label.includes('fin de la procesion')
      || label.includes('final de la procesion')
  })
  return timeLabel(entry?.item_time) || entry?.time_text || ''
}



function publicImageHref(entity) {
  return entity?.slug && entity.status === 'published' && entity.entity_type === 'image'
    ? `/imagenes/${entity.slug}`
    : ''
}

// region: 'sevilla' (por defecto) mantiene el ámbito de la Agenda, la portada,
// la Tira y el sitemap; 'andalucia' es el calendario regional de /extraordinarias.
export async function getExtraordinaryDirectory({ throwOnError = false, region = 'sevilla' } = {}) {
  const regional = region === 'andalucia'
  try {
    const supabase = createPublicClient()
    const baseQuery = supabase
      .from('extraordinary_outings_directory')
      .select('*')
    const rows = assertRows(
      await (regional
        ? baseQuery.in('province', ANDALUSIAN_PROVINCE_NAMES)
        : baseQuery.eq('province', 'Sevilla'))
        .order('outing_date', { ascending: true })
        .order('departure_time', { ascending: true, nullsFirst: false }),
      'No se pudo consultar el directorio de extraordinarias'
    )

    const outingIds = rows.map((item) => item.id).filter(Boolean)
    const brotherhoodIds = [...new Set(rows.map((item) => item.brotherhood_entity_id).filter(Boolean))]
    const [musicRows, scheduleRows, entities, brotherhoodRows, imageLinkRows] = await Promise.all([
      outingIds.length
        ? supabase
          .from('outing_music_details')
          .select('outing_id, music_assignment_id, position_order, position_code, position_label, band_entity_id, band_name, segment_start_label, segment_end_label')
          .in('outing_id', outingIds)
          .order('position_order')
        : Promise.resolve({ data: [], error: null }),
      outingIds.length
        ? supabase
          .from('outing_schedule_items')
          .select('outing_id, sequence_no, label, item_time, time_text')
          .in('outing_id', outingIds)
          .order('sequence_no')
        : Promise.resolve({ data: [], error: null }),
      brotherhoodIds.length
        ? supabase
          .from('entities')
          .select('id, slug, entity_type, status')
          .in('id', brotherhoodIds)
        : Promise.resolve({ data: [], error: null }),
      brotherhoodIds.length
        ? supabase
          .from('brotherhoods')
          .select('entity_id, crest_path')
          .in('entity_id', brotherhoodIds)
        : Promise.resolve({ data: [], error: null }),
      // Solo el calendario regional muestra la imagen en la tarjeta.
      regional && outingIds.length
        ? supabase
          .from('outing_entities')
          .select('outing_id, role, entities!inner(id, name, slug, entity_type, status)')
          .in('outing_id', outingIds)
          .in('role', OUTING_IMAGE_ROLES)
        : Promise.resolve({ data: [], error: null }),
    ]).then(([musicResult, scheduleResult, entityResult, brotherhoodResult, imageResult]) => [
      assertRows(musicResult, 'No se pudo consultar la música de las extraordinarias'),
      assertRows(scheduleResult, 'No se pudieron consultar los hitos horarios de las extraordinarias'),
      assertRows(entityResult, 'No se pudieron consultar las Hermandades de las extraordinarias'),
      assertRows(brotherhoodResult, 'No se pudieron consultar los escudos de las extraordinarias'),
      assertRows(imageResult, 'No se pudieron consultar las imágenes de las extraordinarias'),
    ])

    const linkedImagesByOuting = new Map()
    for (const row of imageLinkRows) {
      const entity = Array.isArray(row.entities) ? row.entities[0] : row.entities
      if (!entity || entity.status !== 'published') continue
      const current = linkedImagesByOuting.get(row.outing_id) || []
      // La imagen que preside va delante de las procesionales.
      const image = { id: entity.id, name: entity.name, href: publicImageHref(entity) }
      if (row.role === 'presiding_image') current.unshift(image)
      else current.push(image)
      linkedImagesByOuting.set(row.outing_id, current)
    }

    const entityById = new Map(entities.map((entity) => [entity.id, entity]))
    const crestByEntityId = new Map(brotherhoodRows.map((brotherhood) => [brotherhood.entity_id, brotherhood.crest_path || '']))

    const allMusicByOuting = new Map()
    for (const row of musicRows) {
      const current = allMusicByOuting.get(row.outing_id) || []
      current.push({
        id: row.music_assignment_id,
        bandId: row.band_entity_id || '',
        type: row.position_code || '',
        name: row.band_name || '',
        context: row.position_label
          || [row.segment_start_label, row.segment_end_label].filter(Boolean).join(' → '),
      })
      allMusicByOuting.set(row.outing_id, current)
    }

    const scheduleByOuting = new Map()
    for (const row of scheduleRows) {
      const current = scheduleByOuting.get(row.outing_id) || []
      current.push(row)
      scheduleByOuting.set(row.outing_id, current)
    }

    const normalized = rows.map((item) => {
      const date = item.outing_date || ''
      const parts = dateParts(date)
      const month = monthMeta(date)
      const municipality = item.municipality_name || ''
      const province = item.province || ''
      const territory = territorialScope({ municipality, province })
      // La Agenda y la portada siguen leyendo capital/provincia de Sevilla.
      const scope = territory === 'capital' ? 'capital' : 'province'
      // Columnas de la fase 1 (20261203130000): ausentes hasta aplicar la
      // migración; sin ellas, todo se lee como hasta ahora.
      const datePrecision = normalizeDatePrecision(item.date_precision)
      const window = temporalWindow({ date, returnDate: item.return_date || '', datePrecision })
      const anchor = item.slug || item.id
      const allMusic = allMusicByOuting.get(item.id) || []
      const music = allMusic.filter((item) => isProcessionalOutingMusic(item.type))
      const fallbackReturnLabel = scheduleReturnLabel(scheduleByOuting.get(item.id) || [])
      const temporal = getOutingTemporalState({
        date: window.date,
        returnDate: window.returnDate,
        departureTime: datePrecision === 'day' ? timeLabel(item.departure_time) : '',
        returnTime: datePrecision === 'day' ? (timeLabel(item.return_time) || fallbackReturnLabel) : '',
        eventStatus: item.event_status || 'announced',
      })
      const isUpcoming = temporal.isUpcoming
      const isCelebrated = temporal.isCelebrated

      return {
        id: item.id,
        slug: item.slug || '',
        outingType: item.outing_type || '',
        anchor,
        anchorHref: `/extraordinarias#${anchor}`,
        detailHref: extraordinaryDetailHref({ id: item.id, slug: item.slug || '', outingType: item.outing_type || '', anchor }),
        isStandalone: isStandaloneExtraordinaryPath(extraordinaryDetailHref({ id: item.id, slug: item.slug || '', anchor })),
        title: item.title || item.outing_type || 'Salida extraordinaria',
        brotherhoodName: item.brotherhood_name || item.organizer_name || '',
        organizerName: item.organizer_name || '',
        brotherhoodHref: publicBrotherhoodHref(entityById.get(item.brotherhood_entity_id)),
        brotherhoodId: item.brotherhood_entity_id || '',
        crestPath: crestByEntityId.get(item.brotherhood_entity_id) || '',
        municipality,
        municipalitySlug: item.municipality_slug || '',
        province,
        provinceKey: provinceKey(province),
        scope,
        territory,
        kind: extraordinaryKind({ outingType: item.outing_type, title: item.title, reason: item.reason }),
        images: outingImages({ linked: linkedImagesByOuting.get(item.id) || [], imageText: item.image_text || '' }),
        datePrecision,
        confirmation: normalizeConfirmation(item.confirmation_status),
        date,
        dateParts: parts,
        monthKey: month.key,
        monthLabel: month.label,
        urgencyLabel: datePrecision === 'day' ? temporal.urgencyLabel : '',
        year: Number(item.year) || Number(date.slice(0, 4)) || null,
        departureTime: timeLabel(item.departure_time),
        returnTime: timeLabel(item.return_time) || fallbackReturnLabel,
        reason: item.reason || '',
        description: item.description || '',
        publicNotes: item.public_notes || '',
        origin: item.origin_place_name || '',
        destination: item.destination_place_name || '',
        routeSummary: item.route_summary || '',
        music: music.filter((band) => band.name),
        allMusic: allMusic.filter((band) => band.name),
        scheduleSteps: (scheduleByOuting.get(item.id) || [])
          .map((row) => ({ label: row.label || '', time: timeLabel(row.item_time) || row.time_text || '' }))
          .filter((row) => row.label),
        musicSummary: music.map((band) => band.name).join(' · '),
        eventStatus: item.event_status || 'announced',
        isUpcoming,
        isCelebrated,
        isPast: temporal.isPast,
        isCancelled: temporal.isCancelled,
        heroImagePath: item.hero_image_path || '',
        heroImageAlt: item.hero_image_alt || item.title || item.outing_type || 'Salida extraordinaria',
        heroImageCredit: item.hero_image_credit || '',
        heroImageFit: item.hero_image_fit === 'contain' ? 'contain' : 'cover',
      }
    })
    return await withScheduleChanges(normalized, 'outings')
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo cargar el directorio de extraordinarias', {
      error: error instanceof Error ? error.message : String(error),
    })
    if (throwOnError) throw error
    return []
  }
}
