'use client'

import Image from 'next/image'
import ShareActions from '@/components/ShareActions'
import { crewEventShare } from '@/lib/share'
import useFollowedBrotherhoods from '@/components/useFollowedBrotherhoods'
import { brotherhoodSlugFromHref } from '@/lib/followed-brotherhoods'
import followStyles from './AgendaMyBrotherhoods.module.css'
import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { CREW_EVENT_TYPES, crewEventDisplayStatus } from '@/lib/crew-events'
import { trackEvent } from '@/lib/analytics/client'
import styles from './CrewEventDirectory.module.css'
import { hasCrewEventPage } from '@/lib/crew-event-url-policy'
import { crewPhotoCaption } from '@/lib/crew-event-photo'
import CrewFrontEdit from '@/components/CrewFrontEdit'
import { crewTwoWeekCalendar, previewMonthGroups, shortCrewStepName } from '@/lib/crew-directory-view'

const AGENDA_TYPE = 'igualas_ensayos'

function uniqueOptions(items, selector) {
  const byValue = new Map()
  items.flatMap(selector).forEach((item) => {
    if (item?.value && item?.label) byValue.set(item.value, item)
  })
  return [...byValue.values()].sort((a, b) => a.label.localeCompare(b.label, 'es'))
}
function groupByMonth(items) {
  const groups = []
  const byKey = new Map()
  items.forEach((item) => {
    if (!byKey.has(item.monthKey)) {
      const group = { key: item.monthKey, label: item.monthLabel, items: [] }
      byKey.set(item.monthKey, group)
      groups.push(group)
    }
    byKey.get(item.monthKey).items.push(item)
  })
  return groups
}

function SelectFilter({ label, value, onChange, options, allLabel }) {
  return (
    <label className={styles.selectFilter}>
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="all">{allLabel}</option>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  )
}

function EventStatus({ event }) {
  const { status, label } = crewEventDisplayStatus(event)
  return <span className={styles.status} data-status={status}>{label}</span>
}

function trackCrewOpen(event) {
  trackEvent('agenda_event_open', {
    event_name: event.title,
    event_type: event.eventType,
    municipality: event.municipality,
    event_date: event.date,
    agenda_type: AGENDA_TYPE,
  })
}

function trackCrewBrotherhood(event) {
  trackEvent('entity_click', {
    source_entity_type: 'evento',
    source_entity_name: event.title,
    destination_entity_type: 'hermandad',
    destination_entity_name: event.brotherhoodName,
    link_context: 'agenda_igualas_ensayos',
  })
}

// Paso y capataz enlazados a su ficha cuando la tienen (hilo de Hilo Cofrade).
function EntityNames({ items }) {
  return items.map((item, index) => (
    <span key={item.id || item.name}>
      {index ? ' · ' : null}
      {item.href ? <Link href={item.href} data-analytics-destination-name={item.name}>{item.name}</Link> : item.name}
    </span>
  ))
}

function PinIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false">
      <path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z" />
    </svg>
  )
}

// Foto de la convocatoria, del titular que va en el Paso o del propio Paso; si
// no hay, el escudo de la Hermandad. La fecha va debajo, sin tapar la imagen
// (#igualas-visual).
function CardVisual({ event, editSlot = null }) {
  const photo = event.photo
  const weekday = String(event.dateParts.weekdayLabel || '').slice(0, 3)
  const kind = photo ? 'photo' : (event.crestPath ? 'crest' : 'empty')
  const date = (
    <time className={styles.dateBadge} dateTime={event.date}>
      {weekday ? <small>{weekday}</small> : null}
      <span className={styles.dateDay}><strong>{event.dateParts.day}</strong><span>{event.dateParts.month}</span></span>
    </time>
  )
  if (photo) {
    // Foto grande (a todo el ancho en móvil): 480 × 360 con srcset 1x/2x.
    return (
      <div className={styles.cardVisual} data-kind="photo" style={{ '--photo-position': photo.position || '50% 40%', '--photo-position-mobile': photo.mobilePosition || photo.position || '50% 40%' }}>
        <div className={styles.visualMedia}>
          <Image
            src={photo.path}
            alt={photo.alt || (photo.name ? `Fotografía de ${photo.name}` : '')}
            width={480}
            height={360}
            unoptimized={/\.svg(\?|$)/i.test(photo.path)}
            style={{ objectFit: photo.fit === 'contain' ? 'contain' : 'cover' }}
          />
        </div>
        {date}
        {editSlot}
      </div>
    )
  }
  return (
    <div className={styles.cardVisual} data-kind={kind}>
      {event.crestPath ? (
        <div className={styles.visualMedia}>
          <Image src={event.crestPath} alt="" width={96} height={96} unoptimized={/\.svg(\?|$)/i.test(event.crestPath)} />
        </div>
      ) : null}
      {date}
      {editSlot}
    </div>
  )
}

// En la tarjeta, «En enero de 2027» repite la fecha: solo se avisa de lo cercano
// (hoy, mañana, en N días…) o de un cambio (aplazada, suspendida).
function CardStatus({ event }) {
  const { status, label } = crewEventDisplayStatus(event)
  if (/^en [a-záéíóú]+ de \d{4}$/i.test(String(label || '').trim())) return null
  return <span className={styles.status} data-status={status}>{label}</span>
}

const WEEK = ['L', 'M', 'X', 'J', 'V', 'S', 'D']

// Dos semanas arriba (#igualas-fase-c): cada día con convocatoria filtra la lista.
function TwoWeekCalendar({ days = [], selected = '', onSelect }) {
  if (!days.length) return null
  const busy = days.filter((day) => day.count).length
  return (
    <section className={styles.twoWeeks} aria-labelledby="igualas-dos-semanas">
      <div className={styles.twoWeeksHead}>
        <h2 id="igualas-dos-semanas">Estas dos semanas</h2>
        <span>{busy ? `${busy} ${busy === 1 ? 'día' : 'días'} con convocatoria` : 'Sin convocatorias'}</span>
      </div>
      <div className={styles.twoWeeksGrid}>
        {WEEK.map((label) => <span key={label} className={styles.twoWeeksWeekday} aria-hidden="true">{label}</span>)}
        {days.map((day) => (day.count ? (
          <button
            type="button"
            key={day.date}
            className={styles.twoWeeksDay}
            data-level={day.count > 1 ? '2' : '1'}
            data-today={day.isToday ? 'true' : undefined}
            aria-pressed={selected === day.date}
            aria-label={`Día ${day.day}: ${day.count} ${day.count === 1 ? 'convocatoria' : 'convocatorias'}`}
            onClick={() => onSelect(selected === day.date ? '' : day.date)}
          >
            <strong>{day.day}</strong><small>{day.count}</small>
          </button>
        ) : (
          <span key={day.date} className={styles.twoWeeksDay} data-today={day.isToday ? 'true' : undefined} data-past={day.isPast ? 'true' : undefined}>
            <strong>{day.day}</strong>
          </span>
        )))}
      </div>
    </section>
  )
}

function EventCard({ event, isMine = false, onPhotoSaved }) {
  const time = event.timeText || event.startTime || 'Hora por confirmar'
  const primaryAgent = event.agents.find((item) => item.isPrimary) || event.agents[0]
  const hasPage = hasCrewEventPage(event.detailHref)
  const caption = crewPhotoCaption(event.photo)
  return (
    <article className={styles.card} id={event.anchor} data-photo={event.photo ? 'true' : undefined}>
      <CardVisual event={event} editSlot={<CrewFrontEdit kind="photo" eventId={event.id} eventName={event.title} hasPhoto={Boolean(event.photo)} onSaved={(photo) => onPhotoSaved?.(event.id, photo)} />} />

      <div className={styles.cardHead}>
        <div className={styles.cardTopline}>
          <span>{event.eventTypeLabel}</span>
          <CardStatus event={event} />
          {isMine ? <small className={followStyles.badge} title="Sigues a esta hermandad"><span aria-hidden="true">★</span> Tu hermandad</small> : null}
        </div>
        <p className={styles.where}>
          <PinIcon />
          <strong>{event.municipality}</strong>
          <span aria-hidden="true">·</span>
          <span className={styles.whenTime}>{time}</span>
        </p>
        <h3>{hasPage ? <Link href={event.detailHref} onClick={() => trackCrewOpen(event)}>{event.title}</Link> : event.title}</h3>
        {event.brotherhoodHref ? (
          <Link className={styles.brotherhood} href={event.brotherhoodHref} onClick={() => trackCrewBrotherhood(event)} data-analytics-skip-entity="true">{event.brotherhoodName}</Link>
        ) : <strong className={styles.brotherhood}>{event.brotherhoodName}</strong>}
      </div>

      <div className={styles.cardBody}>
        <div className={styles.relations} data-analytics-related-section="iguala_hilo" data-analytics-source-type="iguala">
          {primaryAgent ? <p className={styles.foreman}><b>{primaryAgent.roleName || 'Capataz'}</b><EntityNames items={[primaryAgent]} /></p> : null}
          {event.steps.length ? <p className={styles.stepLine}><b>Paso</b><EntityNames items={event.steps.map((entry) => ({ ...entry, name: shortCrewStepName(entry.name) }))} /></p> : null}
          {event.location ? <p className={styles.placeLine}><b>Lugar</b>{event.location}</p> : null}
        </div>
        <div className={styles.cardFooter}>
          {caption ? <small className={styles.photoCredit}>{caption}</small> : null}
          <CrewFrontEdit kind="data" eventId={event.id} eventName={event.title} />
          {hasPage ? <Link className={styles.detailLink} href={event.detailHref} onClick={() => trackCrewOpen(event)}>Ver convocatoria <span>→</span></Link> : null}
          <ShareActions compact iconsOnly className={styles.cardShare} share={crewEventShare(event, { hasPage })} contentType="iguala" analytics={{ event_type: event.eventType || event.eventTypeLabel, municipality: event.municipality }} />
        </div>
      </div>
    </article>
  )
}

export default function CrewEventDirectory({ events: sourceEvents, today = '' }) {
  // Foto recién guardada desde la web (#igualas-foto-front): se ve al momento
  // en su tarjeta y en la destacada, sin esperar a que se regenere la página.
  const [savedPhotos, setSavedPhotos] = useState({})
  const events = useMemo(
    () => sourceEvents.map((item) => (Object.hasOwn(savedPhotos, item.id) ? { ...item, photo: savedPhotos[item.id] } : item)),
    [sourceEvents, savedPhotos],
  )
  const savePhoto = (id, photo) => setSavedPhotos((current) => ({ ...current, [id]: photo }))
  const [phase, setPhase] = useState('upcoming')
  const [day, setDay] = useState('')
  const [expanded, setExpanded] = useState(() => new Set())

  // Links from Hermandades, Agenda or hubs point to /igualas-y-ensayos#convocatoria-…;
  // a past convocatoria is only rendered under «Celebradas», so open that tab.
  useEffect(() => {
    const anchor = decodeURIComponent(window.location.hash.slice(1))
    if (!anchor) return
    const target = events.find((item) => item.anchor === anchor)
    if (!target) return
    if (!target.isUpcoming) setPhase('archive')
    // El mes de la convocatoria se abre entero para que el enlace la encuentre.
    setExpanded((current) => new Set([...current, target.monthKey]))
    window.requestAnimationFrame(() => document.getElementById(anchor)?.scrollIntoView({ block: 'start' }))
  }, [events])
  const [month, setMonth] = useState('all')
  const [type, setType] = useState('all')
  const [brotherhood, setBrotherhood] = useState('all')
  const [step, setStep] = useState('all')
  const [agent, setAgent] = useState('all')
  const [municipality, setMunicipality] = useState('all')
  const { followed } = useFollowedBrotherhoods()
  const [mineOnly, setMineOnly] = useState(false)
  const followedSlugs = useMemo(() => new Set(followed.map((item) => item.slug)), [followed])
  const isMine = (item) => followedSlugs.has(brotherhoodSlugFromHref(item.brotherhoodHref))

  const upcoming = useMemo(() => events.filter((item) => item.isUpcoming), [events])
  const archived = useMemo(() => events.filter((item) => !item.isUpcoming), [events])
  const source = phase === 'upcoming' ? upcoming : [...archived].reverse()
  const months = uniqueOptions(source, (item) => [{ value: item.monthKey, label: item.monthLabel }])
  const brotherhoods = uniqueOptions(events, (item) => [{ value: item.brotherhoodId, label: item.brotherhoodName }])
  const steps = uniqueOptions(events, (item) => item.steps.map((entry) => ({ value: entry.id, label: entry.name })))
  const agents = uniqueOptions(events, (item) => item.agents.map((entry) => ({ value: entry.id, label: entry.name })))
  const municipalities = uniqueOptions(events, (item) => [{ value: item.municipalityId, label: item.municipality }])
  const typeOptions = CREW_EVENT_TYPES.map(([value, label]) => ({ value, label }))

  const filtered = source.filter((item) => (
    (month === 'all' || item.monthKey === month)
    && (type === 'all' || item.eventType === type)
    && (brotherhood === 'all' || item.brotherhoodId === brotherhood)
    && (step === 'all' || item.steps.some((entry) => entry.id === step))
    && (agent === 'all' || item.agents.some((entry) => entry.id === agent))
    && (municipality === 'all' || item.municipalityId === municipality)
    && (!mineOnly || isMine(item))
    && (!day || item.date === day)
  ))
  const hasFilters = Boolean(day) || mineOnly || [month, type, brotherhood, step, agent, municipality].some((value) => value !== 'all')
  const featured = upcoming[0] || null
  // La destacada no se repite como primera tarjeta de la lista sin filtros.
  const listed = phase === 'upcoming' && !hasFilters && featured ? filtered.filter((item) => item.id !== featured.id) : filtered
  const groups = previewMonthGroups(groupByMonth(listed), { expanded, showAll: hasFilters })
  const calendarDays = useMemo(() => crewTwoWeekCalendar(upcoming, today), [upcoming, today])

  function trackFilter(filterType, filterValue) {
    trackEvent('agenda_filter', {
      filter_type: filterType,
      filter_value: filterValue,
      agenda_type: AGENDA_TYPE,
    })
  }

  // El filtro guarda el valor (id) y la analítica recibe el nombre legible.
  // Antes el nombre iba también al estado y Hermandad, Paso, Capataz y
  // Localidad dejaban el calendario vacío (#igualas-filtros).
  function setTrackedFilter(setter, filterType, value, label = value) {
    setter(value)
    trackFilter(filterType, label)
  }

  function clearFilters() {
    setDay('')
    setMonth('all')
    setType('all')
    setBrotherhood('all')
    setStep('all')
    setAgent('all')
    setMunicipality('all')
    setMineOnly(false)
    trackFilter('filtros', 'restablecidos')
  }

  if (!events.length) {
    return (
      <div className={styles.initialEmpty}>
        <span className={styles.emptyMark} aria-hidden="true">I/E</span>
        <div>
          <strong>Aún no hay convocatorias publicadas</strong>
          <p>Las próximas igualás, ensayos y citas de cuadrilla aparecerán aquí cuando estén documentadas y verificadas.</p>
        </div>
      </div>
    )
  }

  return (
    <div className={styles.directory}>
      <TwoWeekCalendar
        days={calendarDays}
        selected={day}
        onSelect={(value) => {
          setDay(value)
          if (value) setPhase('upcoming')
          trackFilter('dia', value || 'todos')
          if (value) window.requestAnimationFrame(() => document.getElementById('calendario-igualas-ensayos')?.scrollIntoView({ block: 'start', behavior: 'smooth' }))
        }}
      />
      {featured ? (
        <article className={styles.featured} id={phase === 'upcoming' && !hasFilters ? featured.anchor : undefined} data-photo={featured.photo ? 'true' : undefined}>
          <div className={styles.featuredDate}>
            <time dateTime={featured.date}>
              <strong>{featured.dateParts.day}</strong>
              <span>{featured.dateParts.month}</span>
              <small>{featured.dateParts.year}</small>
            </time>
            <EventStatus event={featured} />
          </div>
          <div className={styles.featuredCopy}>
            <span className={styles.kicker}>Próxima convocatoria · {featured.eventTypeLabel}</span>
            <h2>{hasCrewEventPage(featured.detailHref) ? <Link href={featured.detailHref} onClick={() => trackCrewOpen(featured)}>{featured.title}</Link> : featured.title}</h2>
            <p className={styles.featuredBrotherhood}>{featured.brotherhoodName} · {featured.municipality}</p>
            <div className={styles.featuredFacts}>
              <span><b>Fecha</b>{featured.dateParts.weekdayLabel}</span>
              <span><b>Hora</b>{featured.timeText || featured.startTime || 'Por confirmar'}</span>
              <span><b>Paso</b>{featured.steps.length ? <EntityNames items={featured.steps.map((entry) => ({ ...entry, name: shortCrewStepName(entry.name) }))} /> : 'Por confirmar'}</span>
              <span><b>Capataz</b>{featured.agents.length ? <EntityNames items={featured.agents} /> : 'Por confirmar'}</span>
            </div>
            {hasCrewEventPage(featured.detailHref) ? <Link className={styles.primaryAction} href={featured.detailHref} onClick={() => trackCrewOpen(featured)}>Ver convocatoria <span>→</span></Link> : <a className={styles.primaryAction} href={`#${featured.anchor}`}>Ver en el calendario <span>→</span></a>}
            <ShareActions share={crewEventShare(featured, { hasPage: hasCrewEventPage(featured.detailHref) })} contentType="iguala" analytics={{ event_type: featured.eventType || featured.eventTypeLabel, municipality: featured.municipality, placement: 'featured' }} />
            <div className={styles.featuredEdit}>
              <CrewFrontEdit kind="data" eventId={featured.id} eventName={featured.title} />
              {featured.photo ? null : <CrewFrontEdit kind="photo" eventId={featured.id} eventName={featured.title} onSaved={(photo) => savePhoto(featured.id, photo)} className={styles.inlineEdit} />}
            </div>
          </div>
          {/* La destacada también enseña la foto (o el cartel) de la convocatoria;
              sin foto, el escudo como hasta ahora (#igualas-destacada-foto). */}
          {featured.photo ? (
            <div className={styles.featuredPhoto} style={{ '--photo-position': featured.photo.position || '50% 40%', '--photo-position-mobile': featured.photo.mobilePosition || featured.photo.position || '50% 40%' }}>
              <Image
                src={featured.photo.path}
                alt={featured.photo.alt || (featured.photo.name ? `Fotografía de ${featured.photo.name}` : '')}
                fill
                sizes="(max-width: 640px) 100vw, 360px"
                unoptimized={/\.svg(\?|$)/i.test(featured.photo.path)}
                style={{ objectFit: featured.photo.fit === 'contain' ? 'contain' : 'cover' }}
              />
              {crewPhotoCaption(featured.photo) ? <small className={styles.featuredCredit}>{crewPhotoCaption(featured.photo)}</small> : null}
              <CrewFrontEdit kind="photo" eventId={featured.id} eventName={featured.title} hasPhoto onSaved={(photo) => savePhoto(featured.id, photo)} />
            </div>
          ) : featured.crestPath ? (
            <Image className={styles.featuredCrest} src={featured.crestPath} alt={`Escudo de ${featured.brotherhoodName}`} width={150} height={150} />
          ) : null}
        </article>
      ) : null}

      <section className={styles.explorer} aria-labelledby="calendario-igualas-ensayos">
        <div className={styles.explorerHead}>
          <div><span className={styles.kicker}>Calendario</span><h2 id="calendario-igualas-ensayos">Convocatorias por fecha</h2></div>
          <p>Filtra el calendario por Hermandad, Paso, capataz, localidad o tipo de cita.</p>
        </div>

        <div className={styles.phaseTabs} aria-label="Filtrar por fecha de celebración">
          <button type="button" className={phase === 'upcoming' ? styles.active : ''} aria-pressed={phase === 'upcoming'} onClick={() => { setPhase('upcoming'); setMonth('all'); trackFilter('estado', 'proximas') }}>
            Próximas <small>{upcoming.length}</small>
          </button>
          <button type="button" className={phase === 'archive' ? styles.active : ''} aria-pressed={phase === 'archive'} onClick={() => { setPhase('archive'); setMonth('all'); trackFilter('estado', 'historico') }}>
            Histórico <small>{archived.length}</small>
          </button>
        </div>

        {followed.length ? (
          <div className={followStyles.bar}>
            <button type="button" className={`${followStyles.toggle} ${mineOnly ? followStyles.toggleActive : ''}`} aria-pressed={mineOnly} onClick={() => { setMineOnly(!mineOnly); trackFilter('mis_hermandades', mineOnly ? 'no' : 'si') }}>
              <span aria-hidden="true">★</span> Mis hermandades <b>{source.filter(isMine).length}</b>
            </button>
          </div>
        ) : null}

        <div className={styles.filters}>
          <SelectFilter label="Mes" value={month} onChange={(value) => setTrackedFilter(setMonth, 'mes', value)} options={months} allLabel="Todos" />
          <SelectFilter label="Tipo" value={type} onChange={(value) => setTrackedFilter(setType, 'tipo_evento', value)} options={typeOptions} allLabel="Todas" />
          <SelectFilter label="Hermandad" value={brotherhood} onChange={(value) => setTrackedFilter(setBrotherhood, 'hermandad', value, brotherhoods.find((item) => item.value === value)?.label || value)} options={brotherhoods} allLabel="Todas" />
          <SelectFilter label="Paso" value={step} onChange={(value) => setTrackedFilter(setStep, 'paso', value, steps.find((item) => item.value === value)?.label || value)} options={steps} allLabel="Todos" />
          <SelectFilter label="Capataz" value={agent} onChange={(value) => setTrackedFilter(setAgent, 'capataz', value, agents.find((item) => item.value === value)?.label || value)} options={agents} allLabel="Todos" />
          <SelectFilter label="Localidad" value={municipality} onChange={(value) => setTrackedFilter(setMunicipality, 'municipio', value, municipalities.find((item) => item.value === value)?.label || value)} options={municipalities} allLabel="Todas" />
        </div>

        <div className={styles.resultHead}>
          <div><strong>{filtered.length} convocatoria{filtered.length === 1 ? '' : 's'}</strong><span>{day ? `el ${Number(day.slice(8, 10))} de ${new Intl.DateTimeFormat('es-ES', { month: 'long', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`))}` : phase === 'upcoming' ? 'por celebrar' : 'en el histórico'}</span></div>
          {hasFilters ? <button type="button" onClick={clearFilters}>Limpiar filtros</button> : null}
        </div>

        {groups.length ? (
          <div className={styles.months}>
            {groups.map((group) => (
              <section className={styles.monthGroup} key={group.key} aria-labelledby={`crew-events-${group.key}`}>
                <div className={styles.monthHeading}><h3 id={`crew-events-${group.key}`}>{group.label}</h3><span>{group.items.length}</span></div>
                <div className={styles.list}>
                  {group.shown.map((event) => <EventCard event={event} key={event.id} isMine={isMine(event)} onPhotoSaved={savePhoto} />)}
                  {group.hidden ? (
                    <button type="button" className={styles.moreButton} onClick={() => setExpanded((current) => new Set([...current, group.key]))}>
                      Ver las {group.hidden} restantes de {group.label.split(' ')[0].toLocaleLowerCase('es')}
                    </button>
                  ) : null}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <div className={styles.filteredEmpty}><strong>No hay convocatorias con estos filtros</strong><span>Prueba con otra fecha, Hermandad o tipo de cita.</span></div>
        )}
      </section>
    </div>
  )
}
