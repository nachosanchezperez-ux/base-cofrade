'use client'

import EventScheduleNotice from '@/components/EventScheduleNotice'
import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { agendaRelativeDayLabel, readSavedAgendaFilter, sameAgendaFilter, savedAgendaFilterLabel, writeSavedAgendaFilter } from '@/lib/agenda-saved-filter'
import { agendaLocationMatches, agendaMunicipalityOptions } from '@/lib/agenda-cofrade-location'
import { getProcessionLiveState } from '@/lib/procession-live-status'
import { isAgendaItemOver } from '@/lib/agenda-clock'
import { agendaTemporalRangeDate, withAgendaTemporalDay } from '@/lib/agenda-temporal-display'
import { agendaEventAnchor } from '@/lib/agenda-event-presentation'
import { agendaInitialStateFromParams } from '@/lib/agenda-cofrade-url-state'
import { AGENDA_VIEW_STATE_KEY, agendaFilterSearch, agendaHashAfterFilterChange, agendaRestoreScrollTop, readAgendaView, serializeAgendaView } from '@/lib/agenda-view-state'
import { trackAgendaEventOpen } from '@/components/AgendaActDetailParts'
import { AgendaActDialog, AgendaActSheet, sameKindOthers } from '@/components/AgendaActSheet'
import useFollowedBrotherhoods from '@/components/useFollowedBrotherhoods'
import { agendaPriorityTier } from '@/lib/agenda-priority'
import { agendaItemBrotherhoodSlugs } from '@/lib/followed-brotherhoods'
import CalendarSubscribeLinks from '@/components/CalendarSubscribeLinks'
import { followedCalendarPath } from '@/lib/agenda-ics-links'
import followStyles from './AgendaMyBrotherhoods.module.css'
import { trackEvent } from '@/lib/analytics/client'
import styles from './AgendaCofradeDirectoryV4.module.css'
import mobileStyles from './AgendaCofradeDirectoryMobile.module.css'
import { groupAgendaDays } from '@/lib/agenda-day-groups'
import { AgendaDayBoardSection, AgendaDayHeader, AgendaKindTabs } from '@/components/AgendaDayBoard'
import { boardWeek, buildAgendaDayBoard } from '@/lib/agenda-day-board'
import { isAgendaDayPeriod } from '@/lib/agenda-cofrade-url-state'
import boardStyles from './AgendaDayBoard.module.css'

const AGENDA_TYPE = 'agenda_cofrade'

const categoryOptions = [
  ['processions', 'Procesiones'],
  ['transfers', 'Traslados'],
  ['rosaries', 'Rosarios públicos'],
  ['romeries', 'Romerías'],
  ['devotions', 'Cultos y besamanos'],
  ['concerts', 'Conciertos'],
]

// Sin escudo ni foto: un pictograma del tipo de acto, nunca siglas internas.
// La agenda completa pintaba más de 100 tarjetas (~700 KB de HTML). Se muestran
// por tandas; el resto llega con «Ver más», al elegir un mes o desde un enlace.
const AGENDA_PAGE_SIZE = 24

function addDays(value, amount) {
  const date = new Date(`${value}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + amount)
  return date.toISOString().slice(0, 10)
}

function weekendRange(today) {
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay()
  const saturdayDistance = weekday === 0 ? -1 : weekday === 6 ? 0 : 6 - weekday
  const start = addDays(today, saturdayDistance)
  return [start, addDays(start, 1)]
}

function belongsToPeriod(item, period, today) {
  if (!item.isUpcoming || item.isCancelled) return false
  if (period === 'today') return item.date <= today && (item.endDate || item.date) >= today
  // Un día de la tira de la semana (HC-AGENDA-DIA-01).
  if (isAgendaDayPeriod(period)) return Boolean(item.date) && item.date <= period && (item.endDate || item.date) >= period
  if (period === 'tomorrow') {
    const tomorrow = addDays(today, 1)
    return Boolean(item.date) && item.date <= tomorrow && (item.endDate || item.date) >= tomorrow
  }
  if (period === 'weekend') {
    const [start, end] = weekendRange(today)
    return Boolean(item.date) && item.date <= end && (item.endDate || item.date) >= start
  }
  return true
}

function periodDisplayDate(item, period, today) {
  if (period === 'today') return today
  if (isAgendaDayPeriod(period)) return period
  if (period === 'tomorrow') return addDays(today, 1)
  if (period === 'weekend') {
    const [start, end] = weekendRange(today)
    return agendaTemporalRangeDate(item, start, end) || item.date
  }
  return ''
}

// Día, después prioridad (besamanos, certámenes y salidas antes que el resto
// de cultos, #agenda-prioridad) y después hora.
function compareDisplayItems(first, second) {
  return `${first?.temporalDate || first?.date || '9999-12-31'}|${agendaPriorityTier(first)}|${first?.startTime || '23:59'}`
    .localeCompare(`${second?.temporalDate || second?.date || '9999-12-31'}|${agendaPriorityTier(second)}|${second?.startTime || '23:59'}`)
}

function groupByMonth(items) {
  const groups = []
  const byKey = new Map()
  for (const item of items) {
    const monthKey = item.temporalDateInfo?.monthKey || item.monthKey
    const monthLabel = item.temporalDateInfo?.monthLabel || item.monthLabel
    if (!byKey.has(monthKey)) {
      const group = { key: monthKey, label: monthLabel, items: [] }
      groups.push(group)
      byKey.set(monthKey, group)
    }
    byKey.get(monthKey).items.push(item)
  }
  return groups
}

function categoryBreakdown(items) {
  return categoryOptions
    .map(([value, label]) => ({
      value,
      label,
      count: items.filter((item) => item.category === value).length,
    }))
    .filter((item) => item.count > 0)
}

function monthAnchor(key) {
  return `agenda-v4-${String(key || 'sin-fecha').replace(/[^a-z0-9-]/gi, '-')}`
}



export default function AgendaCofradeDirectoryV4({
  items,
  today,
  initialCategory = 'all',
  initialPeriod = 'today',
  defaultPeriod = 'today',
  initialTerritory = 'all',
  initialMunicipality = '',
  initialNowIso = '',
}) {
  const [period, setPeriod] = useState(initialPeriod)
  const [category, setCategory] = useState(initialCategory)
  const [territory, setTerritory] = useState(initialTerritory)
  const [municipality, setMunicipality] = useState(initialMunicipality)
  const [nowIso, setNowIso] = useState(initialNowIso || '1970-01-01T00:00:00.000Z')
  const currentYear = String(today || '').slice(0, 4)
  const { followed } = useFollowedBrotherhoods()
  const [mineOnly, setMineOnly] = useState(false)
  const followedSlugs = useMemo(() => new Set(followed.map((item) => item.slug)), [followed])
  // La organizadora o la Hermandad relacionada (conciertos), como su calendario.
  const isMine = (item) => agendaItemBrotherhoodSlugs(item).some((slug) => followedSlugs.has(slug))

  // «Mis hermandades» llega por ?mis=1 (enlace desde la ficha). Solo en el cliente:
  // no altera la URL canónica, la caché ni lo que ve Google.
  useEffect(() => {
    try { if (new URLSearchParams(window.location.search).get('mis') === '1') setMineOnly(true) } catch {}
  }, [])

  // Último lugar y tipo elegidos (HC-MOBILE-AGENDA-01): se guardan en este
  // navegador y se ofrecen con un toque al volver; no se aplican solos.
  const [savedFilter, setSavedFilter] = useState(null)
  useEffect(() => {
    try { setSavedFilter(readSavedAgendaFilter(window.localStorage)) } catch {}
  }, [])
  useEffect(() => {
    try {
      const saved = writeSavedAgendaFilter(window.localStorage, { category, territory, municipality })
      if (saved) setSavedFilter(saved)
    } catch {}
  }, [category, territory, municipality])

  // La URL refleja la selección pública (#1264): Atrás, Adelante, la recarga y un
  // enlace compartido la conservan. Sin entradas nuevas en el historial.
  const keepHashOnce = useRef(false)
  const urlSynced = useRef(false)
  useEffect(() => {
    if (!urlSynced.current) { urlSynced.current = true; return }
    try {
      const search = agendaFilterSearch(window.location.search, { period, category, territory, municipality, mineOnly })
      const hash = keepHashOnce.current ? window.location.hash : agendaHashAfterFilterChange(window.location.hash)
      keepHashOnce.current = false
      const next = `${window.location.pathname}${search}${hash}`
      if (next !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
        window.history.replaceState(window.history.state, '', next)
      }
    } catch {}
  }, [period, category, territory, municipality, mineOnly])

  const [detailItem, setDetailItem] = useState(null)

  useEffect(() => {
    function openSharedEvent() {
      const id = window.location.hash.slice(1)
      if (!id.startsWith('acto-')) return
      const item = items.find((entry) => agendaEventAnchor(entry) === id)
      if (!item) return
      // Un enlace compartido abre la ficha del acto directamente (HC-AGENDA-DIA-07),
      // sin cambiar el día ni los filtros que el lector tenía.
      keepHashOnce.current = true
      const visibleDate = item.date < today && (item.endDate || item.date) >= today ? today : item.date
      setDetailItem(visibleDate ? withAgendaTemporalDay(item, visibleDate) : item)
    }
    openSharedEvent()
    window.addEventListener('hashchange', openSharedEvent)
    return () => window.removeEventListener('hashchange', openSharedEvent)
  }, [items, today])


  useEffect(() => {
    setNowIso(new Date().toISOString())
    const timer = window.setInterval(() => setNowIso(new Date().toISOString()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  const liveNow = useMemo(() => new Date(nowIso), [nowIso])

  // Con la página abierta, lo que va terminando sale de la lista sin recargar.
  const upcomingItems = useMemo(
    () => items.filter((item) => item.isUpcoming && !item.isCancelled && !isAgendaItemOver(item, liveNow)),
    [items, liveNow]
  )

  const liveItems = useMemo(() => upcomingItems
    .filter((item) => ['processions', 'transfers', 'rosaries'].includes(item.category)
      && belongsToPeriod(item, period, today)
      && (category === 'all' || item.category === category)
      && agendaLocationMatches(item, territory, municipality))
    .map((item) => ({
      ...item,
      liveState: getProcessionLiveState({
        date: item.date,
        endDate: item.endDate,
        startTime: item.startTime,
        endTime: item.endTime,
      }, liveNow),
    }))
    .filter((item) => item.liveState.isLive)
    .sort((left, right) => String(left.startTime || '').localeCompare(String(right.startTime || ''))),
  [liveNow, upcomingItems, period, today, category, territory, municipality]
  )

  const week = useMemo(() => boardWeek(today), [today])
  const periodCounts = useMemo(() => Object.fromEntries(
    ['today', 'tomorrow', 'weekend', 'upcoming', ...week.map((entry) => entry.day)].map((value) => [
      value,
      upcomingItems.filter((item) => belongsToPeriod(item, value, today)
        && (category === 'all' || item.category === category)
        && agendaLocationMatches(item, territory, municipality)).length,
    ])
  ), [upcomingItems, today, week, category, territory, municipality])

  const categoryCounts = useMemo(() => Object.fromEntries(categoryOptions.map(([value]) => [
    value,
    upcomingItems.filter((item) => item.category === value
      && belongsToPeriod(item, period, today)
      && agendaLocationMatches(item, territory, municipality)).length,
  ])), [upcomingItems, period, today, territory, municipality])

  const municipalityOptions = useMemo(() => agendaMunicipalityOptions(upcomingItems), [upcomingItems])

  const filtered = useMemo(() => upcomingItems
    .filter((item) => (
      belongsToPeriod(item, period, today)
      && (category === 'all' || item.category === category)
      && agendaLocationMatches(item, territory, municipality)
      && (!mineOnly || agendaItemBrotherhoodSlugs(item).some((slug) => followedSlugs.has(slug)))
    ))
    .map((item) => {
      const displayDate = periodDisplayDate(item, period, today)
      // In the all-upcoming view, ongoing multi-day events use today's schedule.
      const visibleDate = displayDate || (item.date < today && (item.endDate || item.date) >= today ? today : item.date)
      return visibleDate ? withAgendaTemporalDay(item, visibleDate) : item
    })
    .sort(compareDisplayItems),
  [category, upcomingItems, municipality, period, territory, today, mineOnly, followedSlugs])

  const groups = useMemo(() => groupByMonth(filtered), [filtered])

  // Tablero del día (HC-AGENDA-DIA-01): Hoy, Mañana, un día de la semana o el
  // fin de semana (un tablero por día). «Próximos» sigue siendo la lista por meses.
  const boardMode = period !== 'upcoming'
  const boards = useMemo(() => {
    if (!boardMode) return []
    const [weekendStart, weekendEnd] = weekendRange(today)
    const days = period === 'weekend'
      ? [weekendStart, weekendEnd].filter((day, index, list) => list.indexOf(day) === index && day >= today)
      : [period === 'today' ? today : period === 'tomorrow' ? addDays(today, 1) : period]
    return days.map((day, index) => ({
      day,
      board: buildAgendaDayBoard(
        filtered.filter((item) => belongsToPeriod(item, day, today)).map((item) => withAgendaTemporalDay(item, day)),
        { day, now: liveNow, withFeatured: index === 0 }
      ),
    }))
  }, [boardMode, filtered, liveNow, period, today])

  // Ficha completa de un acto del tablero: la misma tarjeta de siempre, abierta.
  const openBoardItem = useCallback((item) => {
    setDetailItem(item)
    trackAgendaEventOpen(item)
  }, [])
  const [visibleCount, setVisibleCount] = useState(AGENDA_PAGE_SIZE)
  // Al cambiar de filtro se vuelve a la primera tanda; no al montar ni cuando el
  // cambio lo provoca la restauración de la vista al volver.
  const filterKey = `${period}|${category}|${territory}|${municipality}|${mineOnly}`
  const lastFilterKey = useRef(null)
  const restoringFilterKey = useRef('')
  useEffect(() => {
    if (lastFilterKey.current === null || lastFilterKey.current === filterKey) { lastFilterKey.current = filterKey; return }
    lastFilterKey.current = filterKey
    if (restoringFilterKey.current === filterKey) { restoringFilterKey.current = ''; return }
    setVisibleCount((current) => (current === Number.POSITIVE_INFINITY ? current : AGENDA_PAGE_SIZE))
  }, [filterKey])

  // Vuelta con contexto (#1264): «Mis hermandades», tandas, posición y detalle
  // abierto se guardan en history.state (no en la URL) y se recuperan al volver.
  const pendingRestore = useRef(null)
  const [restoreTick, setRestoreTick] = useState(0)
  const viewRef = useRef({ visibleCount, mineOnly })
  viewRef.current = { visibleCount, mineOnly }

  // Tras restaurar, el navegador puede aplicar después su propio scroll de
  // historial (p. ej. Adelante y Atrás seguidos). Durante un instante, si la página
  // se mueve sin intervención del lector, se vuelve a la posición restaurada.
  const restoreGuard = useRef(null)

  const keptOpenDetail = () => {
    const previous = window.history.state?.[AGENDA_VIEW_STATE_KEY]?.openDetailId || ''
    return previous && document.getElementById(previous)?.open ? previous : ''
  }

  const saveView = useCallback((extra = {}) => {
    if (pendingRestore.current) return
    if (restoreGuard.current && Date.now() < restoreGuard.current.until) return
    try {
      const reference = extra.anchor || [...document.querySelectorAll('#agenda article[id^="acto-"]')]
        .find((card) => card.getBoundingClientRect().bottom > 72)
      const view = serializeAgendaView({
        ...viewRef.current,
        scrollY: window.scrollY,
        anchorId: reference?.id || '',
        anchorTop: reference ? reference.getBoundingClientRect().top : 0,
        // Un guardado por scroll conserva el detalle abierto que ya estaba anotado.
        openDetailId: extra.openDetailId ?? keptOpenDetail(),
      })
      window.history.replaceState({ ...(window.history.state || {}), [AGENDA_VIEW_STATE_KEY]: view }, '')
    } catch {}
  }, [])

  useEffect(() => {
    if (window.location.hash.startsWith('#acto-')) return // el ancla de un acto manda
    let view = null
    let fromUrl = null
    let misInUrl = false
    try {
      view = readAgendaView(window.history.state, AGENDA_PAGE_SIZE)
      const params = new URLSearchParams(window.location.search)
      fromUrl = agendaInitialStateFromParams((name) => params.get(name))
      // Sin ?periodo manda el valor por defecto que eligió el servidor (hoy, o el
      // siguiente día con actos de noche): HC-AGENDA-DIA-02.
      if (!params.has('periodo')) fromUrl = { ...fromUrl, initialPeriod: defaultPeriod }
      misInUrl = params.get('mis') === '1'
    } catch {}
    // Al volver, el router puede reutilizar la página tal como se pintó la primera
    // vez (sin filtros): la selección se toma de la URL, que es la que manda.
    if (fromUrl) {
      const nextMine = Boolean(view?.mineOnly) || misInUrl
      const target = `${fromUrl.initialPeriod}|${fromUrl.initialCategory}|${fromUrl.initialTerritory}|${fromUrl.initialMunicipality}|${nextMine}`
      if (target !== filterKey) {
        restoringFilterKey.current = target
        setPeriod(fromUrl.initialPeriod)
        setCategory(fromUrl.initialCategory)
        setTerritory(fromUrl.initialTerritory)
        setMunicipality(fromUrl.initialMunicipality)
        if (nextMine) setMineOnly(true)
      }
    }
    if (!view) return
    setVisibleCount(view.visibleCount)
    pendingRestore.current = view
    setRestoreTick((tick) => tick + 1)
    // Solo al montar: la vista guardada corresponde a esta entrada del historial.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const view = pendingRestore.current
    if (!view) return undefined
    let frame = 0
    let timer = 0
    let tries = 0
    // Siguiente fotograma o, si la pestaña no pinta (en segundo plano), un instante.
    const later = (callback) => {
      let done = false
      const run = () => { if (!done) { done = true; window.cancelAnimationFrame(frame); window.clearTimeout(timer); callback() } }
      frame = window.requestAnimationFrame(run)
      timer = window.setTimeout(run, 60)
    }
    const apply = () => {
      const anchor = view.anchorId ? document.getElementById(view.anchorId) : null
      // «Mis hermandades» depende del seguimiento guardado en el dispositivo, que
      // puede tardar un instante: se espera unos fotogramas a que aparezca el acto.
      if (view.anchorId && !anchor && tries++ < 30) { later(apply); return }
      const detail = view.openDetailId ? document.getElementById(view.openDetailId) : null
      if (detail) detail.open = true
      const top = agendaRestoreScrollTop(view, anchor ? anchor.getBoundingClientRect().top + window.scrollY : null)
      if (top !== null) {
        window.scrollTo({ top, behavior: 'instant' })
        restoreGuard.current = { top, until: Date.now() + 900 }
      }
      pendingRestore.current = null
    }
    later(apply)
    return () => { window.cancelAnimationFrame(frame); window.clearTimeout(timer) }
  }, [restoreTick, filtered])

  useEffect(() => { saveView() }, [visibleCount, mineOnly, saveView])

  useEffect(() => {
    let timer = 0
    const onScroll = () => {
      const guard = restoreGuard.current
      if (guard && Date.now() < guard.until && Math.abs(window.scrollY - guard.top) > 40) {
        window.scrollTo({ top: guard.top, behavior: 'instant' })
        return
      }
      window.clearTimeout(timer)
      timer = window.setTimeout(() => saveView(), 200)
    }
    // Antes de salir por un enlace: el acto pulsado y su detalle abierto.
    const onClick = (event) => {
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null
      if (!link) return
      saveView({ anchor: link.closest('article[id^="acto-"]'), openDetailId: link.closest('details[open]')?.id || '' })
    }
    // Cualquier gesto del lector anula la protección: su scroll manda.
    const release = () => { restoreGuard.current = null }
    const root = document.getElementById('agenda')
    window.addEventListener('wheel', release, { passive: true })
    window.addEventListener('touchstart', release, { passive: true })
    window.addEventListener('keydown', release)
    window.addEventListener('scroll', onScroll, { passive: true })
    root?.addEventListener('click', onClick, true)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('wheel', release)
      window.removeEventListener('touchstart', release)
      window.removeEventListener('keydown', release)
      window.removeEventListener('scroll', onScroll)
      root?.removeEventListener('click', onClick, true)
    }
  }, [saveView])
  function renderBoardDetail(item) {
    const day = item.temporalDate || (period === 'tomorrow' ? addDays(today, 1) : isAgendaDayPeriod(period) ? period : today)
    const sameDay = boards.find((entryBoard) => entryBoard.day === day)?.board
    return <AgendaActSheet item={item} day={day} today={today} now={liveNow} others={sameKindOthers(sameDay, item)} onOpen={setDetailItem} mine={isMine(item)} />
  }

  const shownGroups = useMemo(() => groupByMonth(filtered.slice(0, visibleCount)), [filtered, visibleCount])
  const hiddenCount = Math.max(0, filtered.length - visibleCount)
  const showMonth = (key) => {
    let lastIndex = -1
    filtered.forEach((item, index) => { if ((item.temporalDateInfo?.monthKey || item.monthKey) === key) lastIndex = index })
    if (lastIndex >= visibleCount) setVisibleCount(lastIndex + 1)
    window.requestAnimationFrame(() => document.getElementById(monthAnchor(key))?.scrollIntoView({ block: 'start' }))
  }
  const selectedCategoryLabel = category === 'all'
    ? 'Todos los tipos'
    : categoryOptions.find(([value]) => value === category)?.[1]
  const selectedMunicipalityLabel = municipalityOptions.find((option) => option.slug === municipality)?.label || ''
  const savedFilterLabel = savedAgendaFilterLabel(savedFilter, {
    categoryLabel: (value) => categoryOptions.find(([key]) => key === value)?.[1] || '',
    municipalityLabel: (value) => municipalityOptions.find((option) => option.slug === value)?.label || '',
  })
  const filtersActive = category !== 'all' || territory !== 'all'
  const offerSavedFilter = Boolean(savedFilterLabel) && !filtersActive && !mineOnly
    && !sameAgendaFilter(savedFilter, { category, territory, municipality })
  const territoryLabel = territory === 'all'
    ? 'Sevilla y provincia'
    : territory === 'capital'
      ? 'Sevilla capital'
      : selectedMunicipalityLabel || 'municipios'

  const [weekendStart, weekendEnd] = weekendRange(today)
  const shortDate = (value) => new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', timeZone: 'Europe/Madrid' }).format(new Date(`${value}T12:00:00Z`))
  const periodDates = { today: shortDate(today), tomorrow: shortDate(addDays(today, 1)), weekend: weekendStart.slice(0, 7) === weekendEnd.slice(0, 7) ? `${Number(weekendStart.slice(8))}–${shortDate(weekendEnd)}` : `${shortDate(weekendStart)} – ${shortDate(weekendEnd)}`, upcoming: 'Todas las fechas' }
  const clearFilters = () => { setCategory('all'); setTerritory('all'); setMunicipality(''); setMineOnly(false) }
  const restoreSavedFilter = () => {
    if (!savedFilter) return
    setCategory(savedFilter.category)
    setTerritory(savedFilter.territory)
    setMunicipality(savedFilter.municipality)
    trackEvent('agenda_filter', { filter_type: 'filtro_guardado', filter_value: savedFilterLabel || 'recuperado', agenda_type: AGENDA_TYPE })
  }
  const mineCount = upcomingItems.filter((item) => belongsToPeriod(item, period, today) && isMine(item)).length
  const toggleMine = () => {
    const next = !mineOnly
    setMineOnly(next)
    trackEvent('agenda_filter', { filter_type: 'mis_hermandades', filter_value: next ? 'si' : 'no', agenda_type: AGENDA_TYPE })
  }

  const chooseCategory = (value) => {
    const next = category === value ? 'all' : value
    setCategory(next)
    trackEvent('agenda_filter', {
      filter_type: 'tipo_acto',
      filter_value: next === 'all' ? 'todos' : next,
      agenda_type: AGENDA_TYPE,
    })
  }

  const choosePeriod = (value) => {
    setPeriod(value)
    document.getElementById('agenda')?.scrollIntoView({ block: 'start' })
    trackEvent('agenda_period_select', {
      period: value,
      agenda_type: AGENDA_TYPE,
    })
  }

  const chooseTerritory = (value) => {
    setTerritory(value)
    if (value !== 'province') setMunicipality('')
    trackEvent('agenda_filter', {
      filter_type: 'territorio',
      filter_value: value,
      agenda_type: AGENDA_TYPE,
    })
  }

  const chooseMunicipality = (value) => {
    setMunicipality(value)
    const label = municipalityOptions.find((option) => option.slug === value)?.label || 'todos'
    trackEvent('agenda_filter', {
      filter_type: 'municipio',
      filter_value: label,
      agenda_type: AGENDA_TYPE,
    })
  }

  return (
    <section id="agenda" className={`${styles.directory} ${mobileStyles.directory}`} aria-labelledby="agenda-v4-title">
      {/* Cabecera azul con la semana (HC-AGENDA-DIA-01): el día en grande, un
          punto en los días con actos y, aparte, Fin de semana y Próximos. */}
      <AgendaDayHeader today={today} period={period} week={week} counts={periodCounts} onPeriod={choosePeriod} periodDates={periodDates} />
      {items.some((item) => item.isPostponed || item.isCancelled) ? <details className={`${styles.sectionHead} ${mobileStyles.sectionHead}`}>
        <summary>Cambios de convocatoria y cancelaciones</summary>
        {items.filter((item) => item.isPostponed || item.isCancelled).map((item) => <div key={item.key}>
          <strong>{item.title}</strong><EventScheduleNotice item={item} />
          {item.href ? <Link href={item.href}>Ver información del acto</Link> : null}
        </div>)}
      </details> : null}
      <AgendaKindTabs options={categoryOptions} category={category} counts={categoryCounts} onCategory={(value) => (value === 'all' ? (category !== 'all' ? chooseCategory(category) : null) : chooseCategory(value))} />

      <details className={`${mobileStyles.filters} ${boardMode ? boardStyles.placeFilter : ''}`}>
        {/* Con filtros, el resumen dice cuáles («Utrera · Besamanos»), sin abrirlo. */}
        <summary><span>Filtrar por lugar</span><small>{filtersActive ? [territory !== 'all' ? territoryLabel : '', category !== 'all' ? selectedCategoryLabel : ''].filter(Boolean).join(' · ') : ''} <b aria-hidden="true">+</b></small></summary>
        <div className={mobileStyles.filterContent}>
        <div className={styles.controlBlock}>
          <span className={styles.controlLabel}>Dónde</span>
          <div className={styles.territoryGrid} aria-label="Dónde consultar la agenda">
            {[
              ['all', 'Toda la provincia'],
              ['capital', 'Sevilla capital'],
              ['province', 'Municipios'],
            ].map(([value, label]) => (
              <button
                type="button"
                className={territory === value ? styles.controlActive : ''}
                aria-pressed={territory === value}
                onClick={() => chooseTerritory(value)}
                key={value}
              >{label}</button>
            ))}
          </div>
          {territory === 'province' && municipalityOptions.length ? (
            <label style={{ display: 'grid', gap: '6px', marginTop: '6px' }}>
              <span className={styles.controlLabel}>Municipio concreto</span>
              <select
                value={municipality}
                onChange={(event) => chooseMunicipality(event.target.value)}
                aria-label="Elegir municipio"
                style={{
                  width: '100%',
                  minHeight: '44px',
                  padding: '0 12px',
                  border: '1px solid #dedbd4',
                  borderRadius: '10px',
                  background: '#fff',
                  color: '#26394c',
                  font: 'inherit',
                  fontSize: '16px',
                  fontWeight: 750,
                }}
              >
                <option value="">Todos los municipios</option>
                {municipalityOptions.map((option) => (
                  <option value={option.slug} key={option.slug}>{option.label}</option>
                ))}
              </select>
            </label>
          ) : null}
        </div>
          <button type="button" className={mobileStyles.clearFilters} onClick={clearFilters}>Limpiar filtros</button>
        </div>
      </details>

      {liveItems.length && !boardMode ? (
        <section className={styles.livePanel} aria-labelledby="agenda-live-title">
          <div className={styles.livePanelHead}>
            <div>
              <span><i aria-hidden="true" /> Ahora mismo</span>
              <h3 id="agenda-live-title">{liveItems.length} {liveItems.length === 1 ? 'procesión en curso' : 'procesiones en curso'}</h3>
            </div>
            <p>Las salidas que están en la calle se mantienen arriba aunque coincidan varias a la vez.</p>
          </div>
          <div className={styles.liveList}>
            {liveItems.map((item) => (
              <article className={styles.liveItem} key={`live:${item.key}`}>
                <div>
                  <span>{item.categoryLabel}</span>
                  <h4>{item.href ? <Link href={item.href} onClick={() => trackAgendaEventOpen(item)}>{item.title}</Link> : item.title}</h4>
                  <p>{[item.municipality, item.organizer].filter(Boolean).join(' · ')}</p>
                </div>
                <div className={styles.liveTimes}>
                  {item.startTime ? <span>Salida <strong>{item.startTime}</strong></span> : null}
                  {item.endTime ? <span>Entrada <strong>{item.endTime}</strong></span> : null}
                </div>
                {item.href ? <Link className={styles.liveAction} href={item.href} onClick={() => trackAgendaEventOpen(item)}>Seguir <span aria-hidden="true">→</span></Link> : null}
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {followed.length ? (
        <div className={followStyles.bar}>
          <button type="button" className={`${followStyles.toggle} ${mineOnly ? followStyles.toggleActive : ''}`} aria-pressed={mineOnly} onClick={toggleMine}>
            <span aria-hidden="true">★</span> Mis hermandades <b>{mineCount}</b>
          </button>
          <p>{mineOnly ? `Solo citas de: ${followed.map((item) => item.name).join(', ')}.` : `Sigues ${followed.length} ${followed.length === 1 ? 'hermandad' : 'hermandades'}. Sus citas llevan una estrella.`}</p>
          {/* Todas tus hermandades en tu calendario: se actualiza solo. */}
          <CalendarSubscribeLinks path={followedCalendarPath(followed.map((item) => item.slug))} label="Mis hermandades" scope="followed" className={followStyles.subscribe} />
        </div>
      ) : mineOnly ? (
        <p className={followStyles.hint}>Aún no sigues ninguna hermandad. Pulsa «Seguir hermandad» en su ficha y aquí verás solo sus citas.</p>
      ) : null}

      {/* En el tablero del día el número de actos ya va en la semana: el resumen
          solo aparece con filtros, para poder limpiarlos (HC-AGENDA-DIA-02). */}
      {/* En el tablero, una línea corta: el filtro puesto (con Limpiar) o el
          acceso a tu último filtro, sin contador ni textos cortados (HC-AGENDA-DIA-04). */}
      {boardMode && (filtersActive || mineOnly || offerSavedFilter) ? (
        <div className={boardStyles.filterLine} aria-live="polite">
          {category !== 'all' || territory !== 'all' || mineOnly ? (
            <>
              <span><strong>{filtered.length} {filtered.length === 1 ? 'acto' : 'actos'}</strong> · {[category !== 'all' ? selectedCategoryLabel : '', territory !== 'all' ? territoryLabel : '', mineOnly ? 'Mis hermandades' : ''].filter(Boolean).join(' · ')}</span>
              <button type="button" onClick={clearFilters}>Limpiar</button>
            </>
          ) : offerSavedFilter ? (
            <button type="button" className={boardStyles.savedChip} onClick={restoreSavedFilter} aria-label={`Volver a tu último filtro: ${savedFilterLabel}`}>
              <span aria-hidden="true">↺</span> Tu último filtro: <strong>{savedFilterLabel}</strong>
            </button>
          ) : null}
        </div>
      ) : null}
      {boardMode ? null : <div className={`${styles.resultSummary} ${mobileStyles.resultSummary}`} aria-live="polite">
        <div>
          <strong>{filtered.length} {filtered.length === 1 ? 'acto' : 'actos'}</strong>
          <span>{selectedCategoryLabel} · {territoryLabel}</span>
          {/* En la misma línea (sin empujar la lista al aparecer tras cargar). */}
          {offerSavedFilter ? (
            <button type="button" className={mobileStyles.savedFilter} onClick={restoreSavedFilter} aria-label={`Volver a tu último filtro: ${savedFilterLabel}`} title="Tu último filtro">
              <span aria-hidden="true">↺</span>{savedFilterLabel}
            </button>
          ) : null}
        </div>
        {category !== 'all' || territory !== 'all' || mineOnly ? (
          <div className={styles.summaryActions}>
            <button type="button" onClick={clearFilters}>Limpiar filtros</button>
          </div>
        ) : null}
      </div>}

      {groups.length > 1 && !boardMode ? (
        <details className={mobileStyles.monthPicker}><summary>Ir a otro mes <span aria-hidden="true">⌄</span></summary>
        <nav className={styles.monthNavigation} aria-label="Ir directamente a un mes">
          {groups.map((group) => (
            <a href={`#${monthAnchor(group.key)}`} key={group.key} onClick={(event) => { event.preventDefault(); showMonth(group.key) }}>
              <span>{group.label}</span>
              <strong>{group.items.length}</strong>
            </a>
          ))}
        </nav></details>
      ) : null}

      {groups.length && boardMode ? (
        <div className={boardStyles.boards}>
          {boards.map(({ day, board }) => (
            <AgendaDayBoardSection
              key={day}
              board={board}
              title={boards.length > 1 ? new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Madrid' }).format(new Date(`${day}T12:00:00Z`)).replace(/^./, (letter) => letter.toUpperCase()) : ''}
              onOpen={openBoardItem}
              isMine={isMine}
            />
          ))}
        </div>
      ) : groups.length ? (
        <>
        <div className={styles.months}>
          {shownGroups.map((shownGroup) => {
            // Cifras del mes completo aunque solo se vea una parte.
            const group = { ...(groups.find((entry) => entry.key === shownGroup.key) || shownGroup), visibleItems: shownGroup.items }
            const breakdown = categoryBreakdown(group.items)
            const anchor = monthAnchor(group.key)
            return (
              <section className={styles.monthGroup} id={anchor} key={group.key} aria-labelledby={`${anchor}-title`}>
                <div className={`${styles.monthHeading} ${mobileStyles.monthHeading}`}>
                  <div className={styles.monthIdentity}>
                    <span>Mes</span>
                    <h3 id={`${anchor}-title`}>{group.label}</h3>
                    <strong>{group.items.length} {group.items.length === 1 ? 'acto' : 'actos'}</strong>
                  </div>
                  <div className={`${styles.monthTypeSummary} ${mobileStyles.monthTypeSummary}`} aria-label={`Tipos de actos en ${group.label}`}>
                    {breakdown.map((type) => (
                      <span data-category={type.value} key={type.value}>
                        <i aria-hidden="true" />
                        {type.label}
                        <b>{type.count}</b>
                      </span>
                    ))}
                  </div>
                </div>
                {/* «Próximos» con el tablero del día (HC-AGENDA-DIA-07): cada día del
                    mes, dos tarjetas con imagen y el resto en filas; cada acto
                    abre la misma ficha que en Hoy. */}
                <div className={boardStyles.explorerDays}>
                  {groupAgendaDays(group.visibleItems).map((day) => {
                    const dayItems = day.entries.flatMap((entry) => (entry.kind === 'joint' ? entry.items : [entry.item]))
                    const dayBoard = buildAgendaDayBoard(dayItems.map((item) => withAgendaTemporalDay(item, day.date)), { day: day.date, now: liveNow, withFeatured: false, maxCards: 2 })
                    const relative = agendaRelativeDayLabel(day.date, today)
                    return (
                      <AgendaDayBoardSection
                        key={day.key}
                        board={dayBoard}
                        title={relative ? `${relative} · ${day.label}` : day.label}
                        titleId={`agenda-dia-${day.date}`}
                        onOpen={openBoardItem}
                        isMine={isMine}
                        anchors
                      />
                    )
                  })}
                </div>
              </section>
            )
          })}
        </div>
        {hiddenCount > 0 ? (
          <button type="button" className={`${styles.loadMore} ${mobileStyles.clearFilters}`} onClick={() => setVisibleCount((current) => current + AGENDA_PAGE_SIZE)}>
            Ver {Math.min(AGENDA_PAGE_SIZE, hiddenCount)} actos más <span>· quedan {hiddenCount}</span>
          </button>
        ) : null}
        </>
      ) : (
        <div className={styles.empty}>
          <strong>No hay próximos actos en esta selección</strong>
          <p>Prueba con otro tipo de acto, territorio, municipio o periodo.</p>
          <button type="button" className={mobileStyles.clearFilters} onClick={() => { clearFilters(); choosePeriod('upcoming') }}>Ver todos los próximos actos</button>
        </div>
      )}
      <AgendaActDialog item={detailItem} onClose={() => setDetailItem(null)}>{detailItem ? renderBoardDetail(detailItem) : null}</AgendaActDialog>
    </section>
  )
}
