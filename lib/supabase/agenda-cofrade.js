import { eventScheduleChange } from '@/lib/event-schedule-change'
import 'server-only'
import { agendaEventDetailHref } from '@/lib/agenda-event-url-policy'
import { extraordinaryEventOrganizer } from '@/lib/agenda-event-jsonld'

import { unstable_cache } from 'next/cache'
import { getConcertEventDirectory } from '@/lib/supabase/concert-events'
import { getGeneralPublicOutings } from '@/lib/supabase/general-public-outings'
import { getExtraordinaryDirectory } from '@/lib/supabase/extraordinary-directory'
import { getGloryDirectory } from '@/lib/supabase/glory-directory'
import { getKissingDevotions } from '@/lib/supabase/kissing-devotions'
import { getRosaryOutings } from '@/lib/supabase/rosary-outings'
import { withAgendaOutingContext } from '@/lib/supabase/agenda-outing-context'
import { withAgendaRelations } from '@/lib/supabase/agenda-relations'
import { withAgendaPhotos } from '@/lib/supabase/agenda-photos'
import { withAgendaExtraordinaryMarks } from '@/lib/supabase/agenda-extraordinary-marks'
import { pickAgendaPhoto } from '@/lib/agenda-event-photo'
import { withProcessionLiveState } from '@/lib/procession-live-status'
import { agendaMunicipalityHref } from '@/lib/agenda-relations'
import { dateTimeFormat } from '@/lib/intl-format'
import { packCacheEntry, unpackCacheEntry } from '@/lib/packed-cache-entry'

function madridDateKey(date = new Date()) {
  const parts = dateTimeFormat('en-CA', {
    timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date)
  const value = (type) => parts.find((part) => part.type === type)?.value || ''
  return `${value('year')}-${value('month')}-${value('day')}`
}

function dateInfo(value, supplied = {}) {
  if (!value) return { day: '—', month: 'FECHA', year: '', label: 'Fecha por confirmar', weekdayLabel: 'Fecha por confirmar', monthKey: 'sin-fecha', monthLabel: 'FECHA POR CONFIRMAR' }

  const date = new Date(`${value}T12:00:00Z`)
  const format = (options) => dateTimeFormat('es-ES', { ...options, timeZone: 'Europe/Madrid' }).format(date)
  const weekday = supplied.weekdayLabel || format({ weekday: 'long', day: 'numeric', month: 'long' })
  const monthLong = format({ month: 'long' })
  return {
    day: supplied.day || format({ day: '2-digit' }),
    month: supplied.month || format({ month: 'short' }).replace('.', '').toUpperCase(),
    year: supplied.year || format({ year: 'numeric' }),
    label: supplied.label || format({ day: 'numeric', month: 'long', year: 'numeric' }),
    weekdayLabel: `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)}`,
    monthKey: value.slice(0, 7),
    monthLabel: `${monthLong} ${format({ year: 'numeric' })}`.toLocaleUpperCase('es'),
  }
}

function shared(item, category) {
  const date = item.date || ''
  const info = dateInfo(date, item.dateInfo || item.dateParts || {})
  // Foto del acto o de su titular (lib/agenda-event-photo.js); si no hay, escudo.
  const photo = pickAgendaPhoto(item)
  const heroImagePath = photo?.path || ''
  const crestPath = item.crestPath || ''
  const imagePath = heroImagePath || crestPath
  const imageFallbackPath = heroImagePath && crestPath && heroImagePath !== crestPath ? crestPath : ''
  const imageKind = heroImagePath ? (photo.fit === 'contain' ? 'poster' : 'photo') : crestPath ? 'crest' : 'fallback'
  const organizer = item.brotherhoodName || ''
  return {
    id: item.id, key: `${category}:${item.id}`, category, date, endDate: item.endDate || item.returnDate || '', dateInfo: info,
    monthKey: info.monthKey, monthLabel: info.monthLabel,
    municipality: item.municipality || '',
    municipalityHref: agendaMunicipalityHref(item.municipality),
    scope: item.scope || (String(item.municipality || '').toLocaleLowerCase('es') === 'sevilla' ? 'capital' : 'province'),
    organizer, organizerHref: item.brotherhoodHref || '',
    // Para agrupar en la portada las salidas de una misma Hermandad.
    brotherhoodId: item.brotherhoodId || '',
    // Culto al que pertenece la convocatoria: su foto propia va en cult_media
    // (lápiz de la Agenda, HC-AGENDA-LAPIZ-02).
    cultId: item.cultId || '',
    title: item.title || 'Acto cofrade',
    imagePath,
    imageFallbackPath,
    imageKind,
    imageAlt: heroImagePath
      ? (photo.alt || item.title || '')
      : crestPath
        ? `${organizer} · identidad gráfica`
        : '',
    // La foto, con su origen (acto o titular), encuadre y crédito.
    photo: photo || null,
    crestPath,
    routeText: item.routeSummary || '',
    summary: item.description || item.summary || '',
    schedule: item.schedule || [],
    music: item.music || [],
    // Hilo (#agenda): imágenes y pasos confirmados en la base.
    relations: Array.isArray(item.relations) ? item.relations : [],
    place: item.place || item.origin || '', timeText: item.timeText || '',
    daySchedules: Array.isArray(item.daySchedules) ? item.daySchedules : [],
    scheduleChange: item.scheduleChange || {}, scheduleStatusLabel: item.scheduleStatusLabel || '', isPostponed: Boolean(item.isPostponed),
    eventStatus: item.eventStatus || 'announced', isCancelled: Boolean(item.isCancelled),
    isUpcoming: Boolean(item.isUpcoming) && !item.isCancelled,
    isPast: Boolean(item.isPast || item.isCelebrated || item.isHeld),
    // Acto extraordinario (#agenda-prioridad): primero en su día.
    extraordinaryKind: item.extraordinaryKind || '',
  }
}

function normalizeRosary(item) {
  return { ...shared(item, 'rosaries'), categoryLabel: item.mode || 'Rosario público', categoryName: 'Rosarios', categoryHref: '/agenda-cofrade#agenda', startTime: item.departureTime || '', endTime: item.returnTime || '', href: item.detailHref || item.brotherhoodHref || '/agenda-cofrade', actionLabel: 'Ver rosario', isExtraordinary: item.isExtraordinary }
}

function normalizeExtraordinary(item) {
  const isTransfer = String(item.outingType || item.title || '').toLocaleLowerCase('es').includes('traslado')
  return { ...shared(item, isTransfer ? 'transfers' : 'processions'), categoryLabel: isTransfer ? 'Traslado' : (item.outingType || 'Procesión extraordinaria'), categoryName: isTransfer ? 'Traslados' : 'Procesiones', categoryHref: '/extraordinarias', schemaOrganizer: extraordinaryEventOrganizer(item), startTime: item.departureTime || '', endTime: item.returnTime || '', href: agendaEventDetailHref(item, 'extraordinarias'), actionLabel: 'Ver salida', isExtraordinary: true }
}

function normalizeGlory(item) {
  return { ...shared(item, 'processions'), categoryLabel: 'Procesión de Gloria', categoryName: 'Procesiones', categoryHref: '/procesiones-de-gloria', startTime: item.departureTime || '', endTime: item.returnTime || '', href: item.detailHref || '/procesiones-de-gloria', actionLabel: 'Ver procesión', isExtraordinary: false }
}

function normalizeDevotion(item) {
  return { ...shared(item, 'devotions'), categoryLabel: item.devotionType || 'Culto', categoryName: 'Cultos y besamanos', categoryHref: item.brotherhoodHref ? `${item.brotherhoodHref}#cultos` : '/agenda-cofrade?categoria=devotions#agenda', startTime: '', endTime: '', href: item.detailHref || item.brotherhoodHref || '', actionLabel: 'Ver culto', isExtraordinary: false }
}

const GENERAL_OUTING_KIND = {
  romery: { category: 'romeries', label: 'Romería', name: 'Romerías', action: 'Ver romería' },
  // Traslados ordinarios: misma categoría que los extraordinarios.
  transfer: { category: 'transfers', label: 'Traslado', name: 'Traslados', action: 'Ver traslado' },
  procession: { category: 'processions', label: 'Procesión', name: 'Procesiones', action: 'Ver procesión' },
}

function normalizeGeneralOuting(item) {
  const kind = GENERAL_OUTING_KIND[item.kind] || GENERAL_OUTING_KIND.procession
  return {
    ...shared(item, kind.category),
    categoryLabel: kind.label,
    categoryName: kind.name,
    categoryHref: `/agenda-cofrade?categoria=${kind.category}#agenda`,
    startTime: item.departureTime || '',
    endTime: item.returnTime || '',
    href: item.detailHref || item.brotherhoodHref || '',
    actionLabel: kind.action,
    isExtraordinary: false,
  }
}

function normalizeConcert(item) {
  // Sin banda (coros, villancicos), el organizador es la hermandad si consta;
  // no se pone una banda «por confirmar» en un acto que no la lleva.
  const hasBands = Boolean(item.bands?.length)
  const bandNames = hasBands ? item.bands.map((band) => band.name).filter(Boolean).join(' · ') : (item.brotherhoodName || '')
  const primaryBandHref = hasBands ? (item.primaryBand?.href || '') : (item.brotherhoodHref || '')
  const publicNotes = String(item.publicNotes || '').trim()
  const repertoireText = /^repertorio\s*:/i.test(publicNotes) ? publicNotes : ''
  return {
    ...shared({
      ...item,
      brotherhoodName: bandNames,
      brotherhoodHref: primaryBandHref,
      crestPath: item.imagePath || '',
      place: item.placeName || '',
    }, 'concerts'),
    categoryLabel: item.eventTypeLabel || 'Concierto',
    categoryName: 'Conciertos',
    categoryHref: '/agenda-cofrade?categoria=concerts#agenda',
    startTime: item.startTime || '',
    endTime: item.endTime || '',
    href: '',
    actionLabel: hasBands ? 'Ver banda' : 'Ver acto',
    isExtraordinary: false,
    bands: item.bands || [],
    programs: item.programs || [],
    relatedBrotherhoodName: item.brotherhoodName || '',
    relatedBrotherhoodHref: item.brotherhoodHref || '',
    relatedBrotherhoodCrestPath: item.brotherhoodCrestPath || '',
    repertoireText,
  }
}

function compareAgendaItems(first, second) {
  if (!first.date && !second.date) return first.title.localeCompare(second.title, 'es')
  if (!first.date) return 1
  if (!second.date) return -1
  return `${first.date}T${first.startTime || '23:59'}`.localeCompare(`${second.date}T${second.startTime || '23:59'}`)
}

// Solo se almacena una lectura completa: un fallo no puede reemplazar la caché
// válida por una agenda vacía o parcial. revalidatePath('/agenda-cofrade') del
// Panel invalida estos datos al estar consumidos por la ruta.
const getPackedAgendaSources = unstable_cache(
  async () => packCacheEntry(await withAgendaExtraordinaryMarks(await withAgendaPhotos(await withAgendaRelations(await withAgendaOutingContext(await Promise.all([
    getRosaryOutings({ throwOnError: true }),
    getExtraordinaryDirectory({ throwOnError: true }),
    getGloryDirectory({ throwOnError: true }),
    getGeneralPublicOutings({ throwOnError: true }),
    getKissingDevotions({ throwOnError: true, allCults: true }),
    getConcertEventDirectory({ throwOnError: true }),
  ])))))),
  // v14 (20/11/2026): brotherhoodId en las salidas extraordinarias.
  // v16 (30/11/2026): brotherhoodId en besamanos y rosarios (colores de la portada).
  // v17 (08/12/2026): escudo de la Hermandad en los conciertos (Candelá de la O).
  // v18 (09/12/2026): conciertos sin banda (HC-MOBILE-AGENDA-01).
  // v19 (01/01/2027): comprimida, para no llegar al máximo de 2 MB por entrada.
  ['hilo-cofrade-agenda-sources-v19-packed'],
  // HC-PUBLISH-AUTO-01: etiqueta propia para invalidarla desde cualquier editor
  // (la portada, las fichas y las guías reutilizan esta misma lectura).
  { revalidate: 300, tags: ['public-agenda'] }
)

async function getCachedAgendaSources(day) {
  return unpackCacheEntry(await getPackedAgendaSources(day))
}

// Fuentes crudas de la Agenda, con la misma caché diaria que usa la propia
// Agenda. La Home las reutiliza para no repetir lecturas de las mismas salidas.
export async function getAgendaCofradeSources() {
  const [rosaries, extraordinary, glories, generalOutings, devotions, concerts] = await getCachedAgendaSources(madridDateKey())
  return { rosaries, extraordinary, glories, generalOutings, devotions, concerts }
}

// Normaliza una lectura de fuentes con la hora de esta petición.
function buildAgendaCofrade([rosaries, extraordinary, glories, generalOutings, devotions, concerts], now = new Date()) {
  const rosaryIds = new Set(rosaries.map((item) => item.id))
  const items = [
    ...rosaries.map(normalizeRosary),
    ...extraordinary.filter((item) => !rosaryIds.has(item.id)).map(normalizeExtraordinary),
    ...glories.map(normalizeGlory),
    ...generalOutings.map(normalizeGeneralOuting),
    ...devotions.map(normalizeDevotion),
    ...concerts.map(normalizeConcert),
  ]
    .map((item) => {
      if (eventScheduleChange(item).withdrawn || !['processions', 'transfers', 'rosaries'].includes(item.category)) return item
      const liveItem = withProcessionLiveState(item, now)
      if (liveItem.liveState.isLive) return { ...liveItem, isUpcoming: true, isPast: false }
      // La fuente puede seguir en caché cuando termina una salida.
      if (liveItem.liveState.state === 'done' && item.eventStatus === 'announced') {
        return { ...liveItem, isUpcoming: false, isPast: true }
      }
      return liveItem
    })
    .sort(compareAgendaItems)
  return { today: madridDateKey(now), items }
}

export async function getAgendaCofrade() {
  // Los lectores calculan flags diarios: separar por día evita reutilizar los
  // de ayer. El estado horario se calcula después de la caché, por petición.
  return buildAgendaCofrade(await getCachedAgendaSources(madridDateKey()))
}

// La portada necesita la Agenda normalizada y, además, glorias y procesiones
// generales en crudo para «Destacados». Una sola lectura para ambas
// (#rendimiento-portada, 07/12/2026): antes se leían por separado y, al
// regenerar el snapshot, la segunda lectura podía rehacer todas las fuentes.
export async function getAgendaCofradeAndSources() {
  const sources = await getCachedAgendaSources(madridDateKey())
  const [rosaries, extraordinary, glories, generalOutings, devotions, concerts] = sources
  return {
    agenda: buildAgendaCofrade(sources),
    sources: { rosaries, extraordinary, glories, generalOutings, devotions, concerts },
  }
}
