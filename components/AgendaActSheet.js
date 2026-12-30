'use client'

// Ficha de un acto con el diseño C (HC-AGENDA-DIA-02): foto grande con tipo y
// estado, franja azul con la Hermandad, Cuándo / Dónde / Hermandad y el resto
// de la ficha debajo. La usan la Agenda y todas las vistas con el tablero del
// día (HC-AGENDA-DIA-06), dentro de un diálogo a pantalla completa en el móvil.
import Link from 'next/link'
import { useEffect, useRef } from 'react'
import { eventScheduleChange } from '@/lib/event-schedule-change'
import { agendaScheduleDateLabel } from '@/lib/agenda-schedule-steps'
import { agendaTemporalDateInfo } from '@/lib/agenda-temporal-display'
import { agendaDirectionsHref, agendaEventAnchor } from '@/lib/agenda-event-presentation'
import { agendaItemShare } from '@/lib/share'
import { addBoardDays, boardEntry } from '@/lib/agenda-day-board'
import EventScheduleNotice from '@/components/EventScheduleNotice'
import ShareActions from '@/components/ShareActions'
import AgendaEventThread from '@/components/AgendaEventThread'
import AgendaFrontEdit from '@/components/AgendaFrontEdit'
import { ActVisual, StatusTag } from '@/components/AgendaDayBoard'
import { ConcertRepertoire, EventActions, EventFollow, EventRoute } from '@/components/AgendaActDetailParts'
import mobileStyles from './AgendaCofradeDirectoryMobile.module.css'
import boardStyles from './AgendaDayBoard.module.css'

function shortDate(value) {
  return new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', timeZone: 'Europe/Madrid' }).format(new Date(`${value}T12:00:00Z`))
}

// Dos actos del mismo tipo ese día, con foto antes.
export function sameKindOthers(board, item) {
  if (!board) return []
  return [board.featured, ...board.groups.flatMap((group) => [...group.cards, ...group.rows])]
    .filter((other) => other && other.key !== item.key && other.item.category === item.category)
    .sort((a, b) => Number(Boolean(b.item.imagePath)) - Number(Boolean(a.item.imagePath)))
    .slice(0, 2)
}

export function AgendaActSheet({ item, day, today, now, others = [], onOpen = () => {}, mine = false }) {
  const entry = boardEntry(item, day, now)
  const urgent = entry.urgency === 'solo-hoy' || entry.urgency === 'ultimo-dia'
  const dayInfo = agendaTemporalDateInfo(day)
  const dayLabel = day === today ? 'Hoy' : day === addBoardDays(today, 1) ? 'Mañana' : dayInfo.weekdayLabel
  const timeText = item.timeText || (item.startTime ? `${item.startTime}${item.endTime ? `–${item.endTime}` : ''} h` : '')
  const directions = agendaDirectionsHref(item.place, item.municipality)
  return (
    <article className={boardStyles.sheet} data-category={item.category}>
      <div className={boardStyles.sheetHero}>
        <ActVisual item={item} sizes="(max-width: 720px) 100vw, 680px" priority />
        <span className={boardStyles.sheetTags}>
          <span className={boardStyles.sheetType}>{item.categoryLabel}</span>
          <StatusTag entry={entry} urgent={urgent} />
        </span>
        <AgendaFrontEdit item={item} />
      </div>
      <div className={boardStyles.sheetBand}>
        {item.organizer ? <p>{item.organizer}</p> : null}
        <h2>{item.title}</h2>
        {mine ? <small><span aria-hidden="true">★</span> Tu hermandad</small> : null}
      </div>
      <div className={boardStyles.sheetActions}>
        <ShareActions compact calendarFirst share={agendaItemShare(item)} contentType="agenda" analytics={{ event_type: item.category, municipality: item.municipality }} calendarHref={item.date ? `/calendario/acto/${agendaEventAnchor(item)}.ics` : ''} />
      </div>
      {eventScheduleChange(item).status !== 'announced' ? <EventScheduleNotice item={item} /> : null}
      <dl className={boardStyles.sheetRows}>
        <div>
          <dt>Cuándo</dt>
          <dd><strong>{dayLabel}{timeText ? `, ${timeText}` : ''}</strong><span>{item.endDate && item.endDate !== item.date ? `Del ${shortDate(item.date)} al ${shortDate(item.endDate)}` : dayInfo.weekdayLabel}{entry.urgency ? <b> · {entry.urgency === 'solo-hoy' ? 'solo este día' : entry.urgency === 'ultimo-dia' ? 'último día' : 'mañana es el último día'}</b> : null}</span></dd>
        </div>
        <div>
          <dt>Dónde</dt>
          <dd><strong>{item.place || item.municipality || 'Por confirmar'}</strong>{item.place && item.municipality ? <span>{item.municipality}</span> : null}</dd>
          {directions ? <a href={directions} target="_blank" rel="noreferrer">Cómo llegar</a> : null}
        </div>
        {item.organizer ? (
          <div>
            <dt>{item.category === 'concerts' ? 'Organiza' : 'Hermandad'}</dt>
            <dd><strong>{item.organizer}</strong></dd>
            {item.organizerHref ? <Link href={item.organizerHref}>Abrir</Link> : null}
          </div>
        ) : null}
      </dl>
      <div className={`${boardStyles.sheetMore} ${mobileStyles.eventDetailBody}`}>
        {item.daySchedules?.length > 1 ? (
          <section className={mobileStyles.daySchedules} aria-label="Horarios por día">
            <h5>Horarios por día</h5>
            {item.daySchedules.map((scheduleDay, index) => (
              <p key={`${scheduleDay.celebrationDate}-${index}`}><time dateTime={scheduleDay.celebrationDate}>{agendaTemporalDateInfo(scheduleDay.celebrationDate).weekdayLabel}</time><strong>{scheduleDay.timeText || (scheduleDay.startTime ? `${scheduleDay.startTime}${scheduleDay.endTime ? `–${scheduleDay.endTime}` : ''} h` : 'Por confirmar')}</strong></p>
            ))}
          </section>
        ) : null}
        {item.schedule?.length ? <section className={mobileStyles.eventTimetable}><h5>Horarios del acto</h5>{item.schedule.map((row) => <div key={row.id}><strong>{row.time || row.timeText || 'Por confirmar'}</strong><span>{row.label}<small>{agendaScheduleDateLabel(row, item)}</small>{row.notes ? <small>{row.notes}</small> : null}</span></div>)}</section> : null}
        {item.music?.length ? <section className={mobileStyles.eventMusic}><h5>Acompañamiento musical</h5>{item.music.map((band, index) => <p key={band.id || index}>{band.href ? <Link href={band.href}>{band.name}</Link> : <strong>{band.name}</strong>}{band.context ? <small>{band.context}</small> : null}</p>)}</section> : null}
        {item.summary && item.summary !== item.routeText ? <p>{item.summary}</p> : null}
        {item.imageCredit ? <p className={mobileStyles.photoCredit}>{item.imageKind === 'poster' ? item.imageCredit.replace(/^Fotografía/, 'Cartel') : item.imageCredit}</p> : null}
        {item.routeText && ['processions', 'transfers', 'rosaries', 'romeries'].includes(item.category) ? <EventRoute item={item} inline /> : null}
        {item.category === 'concerts' ? <ConcertRepertoire item={item} inline /> : null}
        <a href={`#${agendaEventAnchor(item)}`}>Enlace a este acto</a>
        <AgendaEventThread item={item} includeMunicipality />
        <EventFollow item={item} />
        <EventActions item={item} />
      </div>
      {others.length ? (
        <section className={boardStyles.sheetOthers} aria-label={`Otros actos de ${item.categoryLabel?.toLowerCase() || 'este tipo'}`}>
          <h3>{item.category === 'devotions' ? 'Otros cultos y besamanos' : `Más ${item.categoryLabel?.toLowerCase() || 'actos'}`} {day === today ? 'hoy' : 'ese día'}</h3>
          <div className={boardStyles.grid}>
            {others.map((other) => (
              <button type="button" key={other.key} className={boardStyles.hit} onClick={() => onOpen(other.item)}>
                <span className={boardStyles.frame}><ActVisual item={other.item} sizes="(max-width: 720px) 50vw, 300px" /><StatusTag entry={other} urgent={false} /></span>
                <span className={boardStyles.text}><strong>{other.item.title}</strong><span className={boardStyles.subline}>{other.item.place}</span></span>
              </button>
            ))}
          </div>
        </section>
      ) : null}
    </article>
  )
}


// Diálogo con la ficha: se abre al recibir un acto y avisa al cerrarse.
export function AgendaActDialog({ item, onClose, closeLabel = 'Volver a la agenda', children }) {
  const ref = useRef(null)
  useEffect(() => {
    if (!item) return
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
    if (dialog) dialog.scrollTop = 0
  }, [item])
  return (
    <dialog ref={ref} className={boardStyles.detail} aria-label={item?.title || 'Acto'} onClose={onClose} onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close() }}>
      <button type="button" className={boardStyles.detailClose} onClick={() => ref.current?.close()} aria-label={closeLabel}><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg></button>
      <div className={boardStyles.detailBody}>{item ? children : null}</div>
    </dialog>
  )
}
