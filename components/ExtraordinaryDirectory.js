'use client'

import Image from 'next/image'
import { BoardTile } from './AgendaDayBoard'
import { AgendaActDialog } from './AgendaActSheet'
import board from './AgendaDayBoard.module.css'
import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import styles from './ExtraordinaryDirectory.module.css'
import ShareActions from '@/components/ShareActions'
import { trackEvent } from '@/lib/analytics/client'
import { plural } from '@/lib/plural'
import { composeShareMessage, shareAbsoluteUrl } from '@/lib/share'
import EntityVisualFallback from '@/components/EntityVisualFallback'
import {
  extraordinaryCountdown,
  extraordinaryDateTile,
  extraordinaryKindBadge,
  extraordinaryTimeLine,
  musicContextLabel,
} from '@/lib/extraordinary-visual'
import {
  ANDALUSIAN_PROVINCES,
  EXTRAORDINARY_KINDS,
  calendarFiltersSearch,
  matchesCalendarFilters,
  provinceName,
  readCalendarFilters,
} from '@/lib/extraordinary-andalucia'

const AGENDA_TYPE = 'extraordinarias'

// Calendario de extraordinarias de Andalucía (03/12/2026). Sevilla va primero y
// con su detalle de capital y provincia; el resto de provincias andaluzas se
// muestran sin exigir ficha de Hermandad, imagen, paso o banda.
// Los filtros viven en la URL (?provincia=&anio=&tipo=&vista=) con replaceState:
// se pueden compartir, pero no crean páginas nuevas (canonical /extraordinarias).

function statusLabel(item) {
  if (item.isCancelled) return 'Cancelada'
  if (item.isCelebrated) return 'Celebrada'
  if (item.isPast) return 'Fecha pasada'
  if (item.datePrecision !== 'day') return 'Fecha por concretar'
  return item.urgencyLabel || 'Próxima'
}

function territoryLabel(item) {
  if (item.territory === 'capital') return 'Sevilla capital'
  if (item.territory === 'province') return item.municipality ? `${item.municipality} · Sevilla` : 'Provincia de Sevilla'
  return [item.municipality, item.province].filter(Boolean).join(' · ') || 'Andalucía'
}

function groupByMonth(items) {
  const groups = []
  const byKey = new Map()

  for (const item of items) {
    const key = item.monthKey || `sin-fecha-${item.year || 'actual'}`
    const label = item.monthLabel || (item.year ? String(item.year) : 'Sin fecha')
    if (!byKey.has(key)) {
      const group = { key, label, items: [] }
      byKey.set(key, group)
      groups.push(group)
    }
    byKey.get(key).items.push(item)
  }

  return groups
}

function monthAnchor(key) {
  return `extraordinarias-${String(key || 'sin-fecha').replace(/[^a-z0-9-]/gi, '-')}`
}

// Rótulo de estado solo cuando aporta algo: la cuenta atrás ya dice cuánto falta
// y la cabecera del mes, cuándo es.
function cardStatus(item, isNext) {
  if (!item.isUpcoming) return statusLabel(item)
  return isNext ? 'Próxima' : ''
}

function isSvg(path = '') {
  return /\.svg(?:$|\?)/i.test(path)
}

// Foto de la salida, de su imagen o de su hermandad; sin foto, el escudo sobre
// los colores de la hermandad; sin escudo, el hilo. Nunca un hueco vacío.
function CardVisual({ outing }) {
  if (outing.photo?.src) {
    return (
      <Image
        className={styles.photo}
        src={outing.photo.src}
        alt={outing.photo.alt || outing.title}
        fill
        sizes="(max-width: 899px) 120px, 150px"
        style={{ objectPosition: outing.photo.focus || '50% 30%', objectFit: outing.photo.fit === 'contain' ? 'contain' : 'cover' }}
      />
    )
  }
  if (outing.crestPath) {
    return (
      <Image
        className={styles.crest}
        src={outing.crestPath}
        alt={outing.brotherhoodName ? `Escudo de ${outing.brotherhoodName}` : ''}
        width={96}
        height={116}
        unoptimized={isSvg(outing.crestPath)}
      />
    )
  }
  return <EntityVisualFallback className={styles.fallback} />
}

// Bandas que ponen la música, enlazadas a su ficha cuando la tienen.
function MusicList({ bands }) {
  return (
    <ul className={styles.musicList}>
      {bands.map((band, index) => (
        <li key={`${band.id || band.name}-${index}`}>
          {band.href ? <Link href={band.href} prefetch={false}>{band.name}</Link> : <span>{band.name}</span>}
          {musicContextLabel(band.context) ? <small>{musicContextLabel(band.context)}</small> : null}
        </li>
      ))}
    </ul>
  )
}

function shareFor(item) {
  const url = shareAbsoluteUrl(item.detailHref)
  if (!url) return null
  return composeShareMessage({
    kicker: item.outingType || 'Salida extraordinaria',
    title: item.title,
    organizer: item.brotherhoodName,
    date: item.datePrecision === 'day' ? item.dateParts?.weekdayLabel : item.monthLabel,
    time: item.datePrecision === 'day' && item.departureTime && item.confirmation !== 'pending' ? `${item.departureTime} h` : '',
    place: territoryLabel(item),
    url,
  })
}

function trackExtraordinaryOpen(outing) {
  trackEvent('agenda_event_open', {
    event_name: outing.title,
    event_type: 'extraordinaria',
    municipality: outing.municipality,
    event_date: outing.date,
    agenda_type: AGENDA_TYPE,
  })
}

function trackExtraordinaryBrotherhood(outing) {
  trackEvent('entity_click', {
    source_entity_type: 'evento',
    source_entity_name: outing.title,
    destination_entity_type: 'hermandad',
    destination_entity_name: outing.brotherhoodName,
    link_context: 'agenda_extraordinarias',
  })
}

// Imagen del tablero: foto de la salida, de su imagen o de su Hermandad; si no,
// el escudo; si no, la lámina con el tipo de salida.
function extraordinaryVisual(outing) {
  return {
    imagePath: outing.photo?.src || outing.crestPath || '',
    imageKind: outing.photo?.src ? (outing.photo.fit === 'contain' ? 'poster' : 'photo') : outing.crestPath ? 'crest' : 'fallback',
    imageAlt: outing.photo?.src ? (outing.photo.alt || outing.title) : outing.brotherhoodName ? `Escudo de ${outing.brotherhoodName}` : '',
    category: 'processions',
    categoryLabel: extraordinaryKindBadge(outing.kind),
    title: outing.title,
    place: territoryLabel(outing),
  }
}

function hasDetails(item) {
  return Boolean(
    item.scheduleSteps?.length
    || item.routeSummary
    || (item.allMusic?.length || 0) > (item.music?.length || 0)
    || item.description
    || item.publicNotes
    || item.isStandalone
  )
}

function ExtraordinaryCard({ outing, isNext, isOpen, onToggle, highlighted, inDialog = false }) {
  const music = outing.music || []
  const tile = extraordinaryDateTile(outing)
  const timeLine = extraordinaryTimeLine(outing)
  const countdown = extraordinaryCountdown(outing.daysLeft)
  const chip = cardStatus(outing, isNext)
  const share = shareFor(outing)
  const otherMusic = (outing.allMusic || []).filter((band) => !music.some((item) => item.id === band.id))
  const palette = outing.palette || {}
  const style = {
    '--x-primary': palette.primario || undefined,
    '--x-dark': palette.oscuro || undefined,
  }

  return (
    <article
      className={`${styles.card} ${inDialog ? styles.dialogCard : ''}`}
      id={inDialog ? undefined : outing.anchor}
      data-scope={outing.territory}
      data-archive={outing.isUpcoming ? undefined : 'true'}
      data-highlight={highlighted ? 'true' : undefined}
      style={style}
    >
      <div className={`${styles.media} ${outing.photo?.src ? styles.mediaPhoto : styles.mediaIdentity}`}>
        <CardVisual outing={outing} />
        <span className={styles.kindBadge}>{extraordinaryKindBadge(outing.kind)}</span>
      </div>

      <div className={styles.cardHead}>
        <div className={styles.cardTopline}>
          <span className={styles.territoryBadge} data-scope={outing.territory}>{territoryLabel(outing)}</span>
          {chip || outing.confirmation === 'pending' ? (
            <span className={styles.cardStatus}>
              {outing.confirmation === 'pending' ? <small data-status="pending">Por confirmar</small> : null}
              {chip ? <small data-status={outing.eventStatus} data-next={isNext ? 'true' : undefined}>{chip}</small> : null}
            </span>
          ) : null}
        </div>

        <h4>
          {outing.isStandalone
            ? <Link href={outing.detailHref} onClick={() => trackExtraordinaryOpen(outing)}>{outing.title}</Link>
            : outing.title}
        </h4>
        {outing.brotherhoodName ? (
          outing.brotherhoodHref ? (
            <Link className={styles.organizer} href={outing.brotherhoodHref} prefetch={false} onClick={() => trackExtraordinaryBrotherhood(outing)} data-analytics-skip-entity="true">{outing.brotherhoodName}</Link>
          ) : <strong className={styles.organizer}>{outing.brotherhoodName}</strong>
        ) : null}

        {outing.images?.length ? (
          <p className={styles.imageLine}>
            {outing.images.map((image, index) => (
              <span key={`${image.name}-${index}`}>
                {index ? ' · ' : ''}
                {image.href ? <Link href={image.href} prefetch={false}>{image.name}</Link> : image.name}
              </span>
            ))}
          </p>
        ) : null}
      </div>

      <div className={styles.cardBody}>
        {tile ? (
          <div className={styles.dateHero}>
            <time
              className={styles.dateTile}
              data-kind={tile.kind}
              dateTime={outing.datePrecision === 'day' ? outing.date : String(outing.date || '').slice(0, outing.datePrecision === 'month' ? 7 : 4) || undefined}
              aria-label={outing.datePrecision === 'day' ? (outing.dateParts?.weekdayLabel || outing.dateParts?.label) : tile.label}
            >
              <span className={styles.dateMonth}>{tile.month}</span>
              <span className={styles.dateDay}>{tile.day}</span>
              {tile.year ? <span className={styles.dateYear}>{tile.year}</span> : null}
            </time>
            <span className={styles.dateText}>
              <strong>{outing.datePrecision === 'day' ? (outing.dateParts?.weekdayLabel || outing.dateParts?.label) : tile.label}</strong>
              {timeLine ? <span className={styles.timeLine}>{timeLine}</span> : null}
              {outing.origin && outing.datePrecision === 'day' && outing.confirmation !== 'pending' ? <span className={styles.placeLine}>{outing.origin}</span> : null}
              {countdown ? <span className={styles.countdown}>{countdown}</span> : null}
            </span>
          </div>
        ) : null}

        {outing.reason ? (
          <div className={styles.fact}>
            <span className={styles.factLabel}>Motivo</span>
            <p className={styles.reason}>{outing.reason}</p>
          </div>
        ) : null}

        {music.length ? (
          <div className={`${styles.fact} ${styles.musicFact}`}>
            <span className={styles.factLabel}>Música</span>
            <MusicList bands={music} />
          </div>
        ) : null}

        {isOpen ? (
          <div className={styles.cardDetails} id={`${outing.anchor}-detalle`}>
            {outing.description ? <p>{outing.description}</p> : null}
            {outing.scheduleSteps?.length ? (
              <ol className={styles.steps} aria-label="Horario">
                {outing.scheduleSteps.map((step, index) => (
                  <li key={`${step.label}-${index}`}><b>{step.time || '—'}</b><span>{step.label}</span></li>
                ))}
              </ol>
            ) : null}
            {outing.routeSummary ? <p><b>Recorrido</b> {outing.routeSummary}</p> : null}
            {otherMusic.length ? (
              <div className={styles.moreMusic}>
                <b>Más música</b>
                <MusicList bands={otherMusic} />
              </div>
            ) : null}
            {outing.publicNotes ? <p className={styles.note}>{outing.publicNotes}</p> : null}
            {outing.photo?.credit ? <p className={styles.note}>{outing.photo.credit}</p> : null}
            {outing.isStandalone ? (
              <Link className={styles.cardDetailLink} href={outing.detailHref} onClick={() => trackExtraordinaryOpen(outing)}>
                Guía completa <span>→</span>
              </Link>
            ) : null}
          </div>
        ) : null}

        <div className={styles.cardActions}>
          {hasDetails(outing) && !inDialog ? (
            <button
              type="button"
              className={styles.cardDetailLink}
              aria-expanded={isOpen}
              aria-controls={`${outing.anchor}-detalle`}
              onClick={() => onToggle(outing)}
            >
              {isOpen ? 'Menos detalles' : 'Ver detalles'} <span aria-hidden="true">{isOpen ? '↑' : '↓'}</span>
            </button>
          ) : <span />}
          {share ? (
            <ShareActions
              share={share}
              iconsOnly
              contentType="extraordinaria"
              analytics={{ municipality: outing.municipality, agenda_type: AGENDA_TYPE }}
              className={styles.share}
            />
          ) : null}
        </div>
      </div>
    </article>
  )
}

export default function ExtraordinaryDirectory({ outings }) {
  const [view, setView] = useState('upcoming')
  const [province, setProvince] = useState('andalucia')
  const [sevillaScope, setSevillaScope] = useState('all')
  const [year, setYear] = useState('all')
  const [kind, setKind] = useState('all')
  const [openId, setOpenId] = useState('')
  const [highlightId, setHighlightId] = useState('')
  const ready = useRef(false)

  const visible = useMemo(() => outings.filter((item) => !item.isCancelled), [outings])
  const upcoming = useMemo(() => visible.filter((item) => item.isUpcoming), [visible])
  const archive = useMemo(() => [...visible.filter((item) => item.isCelebrated || item.isPast)].reverse(), [visible])
  const viewSource = view === 'upcoming' ? upcoming : archive

  // Tarjeta compartida (#ancla): se busca en Próximas o en el Archivo, se
  // quitan los filtros que la ocultarían y se abre resaltada.
  const openSharedCard = useCallback(() => {
    const hash = decodeURIComponent(window.location.hash.replace(/^#/, ''))
    const shared = hash ? visible.find((item) => item.anchor === hash) : null
    if (!shared) return false
    setView(upcoming.includes(shared) ? 'upcoming' : 'archive')
    setProvince('andalucia')
    setSevillaScope('all')
    setYear('all')
    setKind('all')
    setOpenId(shared.id)
    setHighlightId(shared.id)
    window.setTimeout(() => document.getElementById(shared.anchor)?.scrollIntoView({ block: 'start' }), 60)
    return true
  }, [visible, upcoming])

  // Lectura inicial: la tarjeta compartida o, si no hay, los filtros de la URL.
  useEffect(() => {
    if (!openSharedCard()) {
      const initial = readCalendarFilters(window.location.search)
      setView(initial.view)
      setProvince(initial.province)
      setYear(initial.year)
      setKind(initial.kind)
    }
    ready.current = true
    window.addEventListener('hashchange', openSharedCard)
    return () => window.removeEventListener('hashchange', openSharedCard)
  }, [openSharedCard])

  useEffect(() => {
    if (!ready.current) return
    const search = calendarFiltersSearch({ province, year, kind, view })
    const url = `${window.location.pathname}${search}${window.location.hash}`
    if (url !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
      window.history.replaceState(window.history.state, '', url)
    }
  }, [province, year, kind, view])

  const provinceCounts = useMemo(() => {
    const counts = { andalucia: 0 }
    for (const item of viewSource) {
      if (!matchesCalendarFilters(item, { year, kind })) continue
      counts.andalucia += 1
      counts[item.provinceKey] = (counts[item.provinceKey] || 0) + 1
    }
    return counts
  }, [viewSource, year, kind])

  const years = useMemo(() => [...new Set(viewSource.map((item) => item.year).filter(Boolean))]
    .sort((a, b) => (view === 'upcoming' ? a - b : b - a)), [viewSource, view])

  const kindCounts = useMemo(() => {
    const counts = {}
    for (const item of viewSource) {
      if (!matchesCalendarFilters(item, { province, year, sevillaScope })) continue
      counts[item.kind] = (counts[item.kind] || 0) + 1
    }
    return counts
  }, [viewSource, province, year, sevillaScope])

  const filtered = useMemo(() => viewSource.filter((item) => matchesCalendarFilters(item, {
    province, year, kind, sevillaScope,
  })), [viewSource, province, year, kind, sevillaScope])

  const sevillaCounts = useMemo(() => ({
    all: viewSource.filter((item) => matchesCalendarFilters(item, { province: 'sevilla', year, kind })).length,
    capital: viewSource.filter((item) => matchesCalendarFilters(item, { province: 'sevilla', year, kind, sevillaScope: 'capital' })).length,
    province: viewSource.filter((item) => matchesCalendarFilters(item, { province: 'sevilla', year, kind, sevillaScope: 'province' })).length,
  }), [viewSource, year, kind])

  const monthGroups = useMemo(() => groupByMonth(filtered), [filtered])
  const nextId = view === 'upcoming' ? filtered[0]?.id : null
  const regionLabel = province === 'andalucia'
    ? 'Andalucía'
    : province === 'sevilla' && sevillaScope === 'all'
      ? 'Sevilla capital y provincia'
      : province === 'sevilla' && sevillaScope === 'capital'
      ? 'Sevilla capital'
      : province === 'sevilla' && sevillaScope === 'province'
        ? 'Provincia de Sevilla'
        : `Provincia de ${provinceName(province)}`
  const hasFilters = province !== 'andalucia' || year !== 'all' || kind !== 'all'

  const trackFilter = (filterType, filterValue) => {
    trackEvent('agenda_filter', {
      filter_type: filterType,
      filter_value: filterValue,
      agenda_type: AGENDA_TYPE,
    })
  }

  const toggleCard = useCallback((outing) => {
    setOpenId(outing.id)
    trackExtraordinaryOpen(outing)
  }, [])
  const openOuting = openId ? visible.find((item) => item.id === openId) || null : null

  return (
    <section className={styles.directory} id="calendario-extraordinarias" aria-labelledby="extraordinarias-list-title">
      <div className={styles.explorerHead}>
        <div>
          <span>Calendario</span>
          <h2 id="extraordinarias-list-title">{view === 'upcoming' ? 'Próximas extraordinarias' : 'Archivo de extraordinarias'}</h2>
        </div>
      </div>

      <div className={styles.filters} aria-label="Filtros del calendario de extraordinarias">
        <div className={`${styles.segmented} ${styles.statusTabs}`} role="group" aria-label="Próximas o archivo">
          {[['upcoming', 'Próximas', upcoming.length], ['archive', 'Archivo', archive.length]].map(([value, label, count]) => (
            <button
              type="button"
              key={value}
              className={view === value ? styles.active : ''}
              onClick={() => {
                setView(value)
                setYear('all')
                setOpenId('')
                trackFilter('estado', value === 'upcoming' ? 'proximas' : 'archivo')
              }}
              aria-pressed={view === value}
            >
              <span>{label}</span><strong>{count}</strong>
            </button>
          ))}
        </div>

        <div className={styles.provinceChips} role="group" aria-label="Filtrar por provincia">
          {[{ key: 'andalucia', name: 'Andalucía' }, ...ANDALUSIAN_PROVINCES].map((item) => {
            const count = provinceCounts[item.key] || 0
            const active = province === item.key
            return (
              <button
                type="button"
                key={item.key}
                className={active ? styles.active : ''}
                data-province={item.key}
                aria-pressed={active}
                disabled={!count && !active}
                onClick={() => {
                  setProvince(item.key)
                  setSevillaScope('all')
                  trackFilter('provincia', item.key)
                }}
              >
                <span>{item.name}</span><strong>{count}</strong>
              </button>
            )
          })}
        </div>

        {province === 'sevilla' ? (
          <div className={`${styles.segmented} ${styles.territoryTabs}`} role="group" aria-label="Sevilla capital o provincia">
            {[['all', 'Todas'], ['capital', 'Capital'], ['province', 'Provincia']].map(([value, label]) => (
              <button
                type="button"
                key={value}
                className={sevillaScope === value ? styles.active : ''}
                onClick={() => { setSevillaScope(value); trackFilter('territorio', value) }}
                aria-pressed={sevillaScope === value}
              >
                <span>{label}</span><strong>{value === 'all' ? sevillaCounts.all : sevillaCounts[value]}</strong>
              </button>
            ))}
          </div>
        ) : null}

        <div className={styles.selectRow}>
          <label className={styles.yearFilter}>
            <span className={styles.filterLabel}>Año</span>
            <select value={year} onChange={(event) => { setYear(event.target.value); trackFilter('anio', event.target.value) }}>
              <option value="all">Todos</option>
              {years.map((item) => <option value={String(item)} key={item}>{item}</option>)}
            </select>
          </label>
          <label className={styles.yearFilter}>
            <span className={styles.filterLabel}>Tipo</span>
            <select value={kind} onChange={(event) => { setKind(event.target.value); trackFilter('tipo', event.target.value) }}>
              <option value="all">Todos</option>
              {EXTRAORDINARY_KINDS.filter((item) => kindCounts[item.key] || kind === item.key).map((item) => (
                <option value={item.key} key={item.key}>{item.label} ({kindCounts[item.key] || 0})</option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className={styles.resultHead} aria-live="polite">
        <div>
          <strong>{plural(filtered.length, 'cita', 'citas')}</strong>
          <span>{regionLabel}{view === 'archive' ? ' · archivo' : ''}</span>
        </div>
        {hasFilters ? (
          <button
            type="button"
            onClick={() => {
              setProvince('andalucia')
              setSevillaScope('all')
              setYear('all')
              setKind('all')
            }}
          >
            Ver todo
          </button>
        ) : null}
      </div>

      {monthGroups.length > 1 ? (
        <nav className={styles.monthNav} aria-label="Ir directamente a un mes">
          {monthGroups.map((group) => (
            <a href={`#${monthAnchor(group.key)}`} key={group.key}>
              <span>{group.label}</span><strong>{group.items.length}</strong>
            </a>
          ))}
        </nav>
      ) : null}

      {monthGroups.length ? (
        <div className={styles.months}>
          {monthGroups.map((group) => (
            <section className={styles.monthGroup} id={monthAnchor(group.key)} key={group.key} aria-labelledby={`month-${group.key}`}>
              <div className={styles.monthHeading}>
                <h3 id={`month-${group.key}`}>{group.label}</h3>
                <span>{plural(group.items.length, 'cita', 'citas')}</span>
              </div>

              {/* Tablero del día (HC-AGENDA-DIA-06): la foto o el escudo en grande y,
                  al tocar, la ficha completa de la salida en un diálogo. */}
              <div className={`${board.grid} ${board.tileGrid}`}>
                {group.items.map((outing) => {
                  const tile = extraordinaryDateTile(outing)
                  const date = tile ? [tile.day, tile.month].filter(Boolean).join(' ') : ''
                  const next = outing.id === nextId
                  return (
                    <BoardTile
                      key={outing.id}
                      id={outing.anchor}
                      highlighted={highlightId === outing.id}
                      visual={extraordinaryVisual(outing)}
                      onClick={() => toggleCard(outing)}
                      typeLabel={extraordinaryKindBadge(outing.kind)}
                      tag={!outing.isUpcoming ? statusLabel(outing) : outing.confirmation === 'pending' ? `${date ? `${date} · ` : ''}Por confirmar` : [next ? 'Próxima' : '', date, outing.departureTime].filter(Boolean).join(' · ')}
                      tagTone={!outing.isUpcoming || outing.confirmation === 'pending' ? 'muted' : next ? 'urgent' : 'later'}
                      title={outing.title}
                      subline={[territoryLabel(outing), outing.brotherhoodName].filter(Boolean).join(' · ')}
                    />
                  )
                })}
              </div>
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className={styles.empty}>
          <strong>{view === 'upcoming' ? 'No hay próximas extraordinarias con estos criterios' : 'No hay extraordinarias en el archivo con estos criterios'}</strong>
          <span>Prueba con otra provincia, otro año o vuelve a mostrar todas las citas.</span>
        </div>
      )}
      <AgendaActDialog item={openOuting} onClose={() => setOpenId('')} closeLabel="Volver a las extraordinarias">
        {openOuting ? <ExtraordinaryCard outing={openOuting} isNext={openOuting.id === nextId} isOpen inDialog onToggle={() => {}} /> : null}
      </AgendaActDialog>
    </section>
  )
}
