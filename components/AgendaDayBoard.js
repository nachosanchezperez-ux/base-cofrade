'use client'

import Image from 'next/image'
import Link from 'next/link'
import { agendaEventAnchor } from '@/lib/agenda-event-presentation'
import { useState } from 'react'
import AgendaFrontEdit from '@/components/AgendaFrontEdit'
import { formatBoardTime, URGENCY_LABELS } from '@/lib/agenda-day-board'
import styles from './AgendaDayBoard.module.css'

// Tablero del día de la Agenda (HC-AGENDA-DIA-01): la imagen cuenta qué es cada
// acto antes de leer nada. Foto (o cartel) → escudo → lámina con el tipo de
// acto escrito en grande; nunca un hueco gris. El estado va sobre la imagen:
// verde si está abierto, rojo si urge (solo hoy, último día), azul si es luego.
// Al tocar un acto se abre su ficha completa (la misma tarjeta de siempre, con
// compartir, calendario, hilo y recorrido): onOpen la pinta en un diálogo.

function cap(text = '') {
  return text ? `${text.charAt(0).toUpperCase()}${text.slice(1)}` : ''
}

export function ActVisual({ item, sizes, priority = false }) {
  const [failed, setFailed] = useState(false)
  const kind = failed ? (item.imageFallbackPath ? 'crest' : 'fallback') : item.imageKind
  const src = failed ? item.imageFallbackPath : item.imagePath
  if (src && (kind === 'photo' || kind === 'poster')) {
    return (
      <span className={styles.visual} data-kind={kind}>
        <Image src={src} alt={item.imageAlt || item.title} fill sizes={sizes} priority={priority} className={kind === 'poster' ? styles.poster : styles.photo} onError={() => setFailed(true)} />
      </span>
    )
  }
  if (src && kind === 'crest') {
    return (
      <span className={styles.visual} data-kind="crest">
        <Image src={src} alt={item.imageAlt || ''} width={160} height={180} className={styles.crest} onError={() => setFailed(true)} />
      </span>
    )
  }
  return (
    <span className={styles.visual} data-kind="plate">
      <strong>{item.categoryLabel || 'Acto'}</strong>
      {item.place ? <small>{item.place}</small> : null}
    </span>
  )
}

export function StatusTag({ entry, urgent }) {
  const open = entry.state.kind === 'open'
  const tone = urgent ? 'urgent' : open ? 'open' : 'later'
  const label = urgent ? `${URGENCY_LABELS[entry.urgency]} · ${entry.statusLabel.charAt(0).toLowerCase()}${entry.statusLabel.slice(1)}` : entry.statusLabel
  return (
    <span className={styles.status} data-tone={tone}>
      {open && !urgent ? <i aria-hidden="true" /> : null}
      {label}
    </span>
  )
}

// Tarjeta del tablero para calendarios que no son de la Agenda (Glorias,
// Extraordinarias, Igualás, portada): misma imagen, etiqueta de tipo, aviso de
// estado o fecha sobre la foto y el título debajo (HC-AGENDA-DIA-06). Enlaza a
// la ficha de su calendario.
export function BoardTile({ id, visual, href = '', onClick, typeLabel = '', tag = '', tagTone = 'later', title, organizer = '', subline = '', hero = false, priority = false, mine = false, highlighted = false, children }) {
  const plate = !(visual?.imagePath && visual.imageKind !== 'fallback')
  const body = (
    <>
      <span className={styles.frame}>
        <ActVisual item={visual} sizes={hero ? '(max-width: 720px) 100vw, 720px' : '(max-width: 720px) 50vw, 260px'} priority={priority} />
        {!plate && typeLabel ? <span className={styles.type}>{typeLabel}</span> : null}
        {tag ? <span className={styles.status} data-tone={tagTone}>{tagTone === 'open' ? <i aria-hidden="true" /> : null}{tag}</span> : null}
      </span>
      <span className={styles.text}>
        <strong>{title}</strong>
        {organizer ? <span className={styles.organizer}>{organizer}</span> : null}
        {subline ? <span className={styles.subline}>{subline}</span> : null}
        {mine ? <span className={styles.mine}><span aria-hidden="true">★</span> Tu hermandad</span> : null}
      </span>
    </>
  )
  return (
    <article id={id} className={hero ? styles.hero : styles.card} data-category={visual?.category} data-highlight={highlighted ? 'true' : undefined}>
      {href
        ? <Link href={href} className={styles.hit} onClick={onClick}>{body}</Link>
        : <button type="button" className={styles.hit} onClick={onClick}>{body}</button>}
      {children}
    </article>
  )
}

function Subline({ entry, withOrganizer = false }) {
  const { item } = entry
  const urgency = entry.urgency ? URGENCY_LABELS[entry.urgency].toLowerCase() : ''
  const parts = [withOrganizer ? item.organizer : '', item.place, entry.detailLabel].filter(Boolean)
  return (
    <span className={styles.subline}>
      {parts.join(' · ')}
      {urgency ? <>{parts.length ? ' · ' : ''}<b>{urgency}</b></> : null}
    </span>
  )
}

// Con enlace propio (eventHref), la tarjeta es un enlace de verdad: lo siguen
// los buscadores y se abre en otra pestaña con Ctrl o el botón central. Un
// toque normal abre la ficha en el diálogo (HC-AGENDA-DIA-06).
function Hit({ item, onOpen, className, label, children }) {
  if (item.eventHref) {
    return (
      <a
        href={item.eventHref}
        className={className}
        aria-label={label}
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
          event.preventDefault()
          onOpen(item)
        }}
      >{children}</a>
    )
  }
  return <button type="button" className={className} onClick={() => onOpen(item)} aria-label={label}>{children}</button>
}

function Card({ entry, size, onOpen, isMine, anchors = false }) {
  const { item } = entry
  const hero = size === 'hero'
  const urgent = hero && (entry.urgency === 'solo-hoy' || entry.urgency === 'ultimo-dia')
  const plate = !(item.imagePath && item.imageKind !== 'fallback')
  return (
    <article id={anchors ? agendaEventAnchor(item) : undefined} className={hero ? styles.hero : styles.card} data-category={item.category}>
      <Hit item={item} onOpen={onOpen} className={styles.hit} label={`${item.title}. ${entry.statusLabel}`}>
        <span className={styles.frame}>
          <ActVisual item={item} sizes={hero ? '(max-width: 720px) 100vw, 720px' : '(max-width: 720px) 50vw, 260px'} priority={hero} />
          {!plate ? <span className={styles.type}>{item.categoryLabel}</span> : null}
          <StatusTag entry={entry} urgent={urgent} />
        </span>
        <span className={styles.text}>
          <strong>{item.title}</strong>
          {hero && item.organizer ? <span className={styles.organizer}>{item.organizer}</span> : null}
          <Subline entry={entry} />
          {isMine ? <span className={styles.mine}><span aria-hidden="true">★</span> Tu hermandad</span> : null}
        </span>
      </Hit>
      <AgendaFrontEdit item={item} />
    </article>
  )
}

function Row({ entry, onOpen, muted, anchors = false }) {
  const { item, state } = entry
  const minutes = state.kind === 'open' ? state.until : state.kind === 'upcoming' ? state.at : state.sessions?.[0]?.start
  const lead = state.kind === 'open'
    ? (state.knownEnd ? 'hasta' : 'en curso')
    : state.kind === 'upcoming' && state.reopens ? 'reabre' : state.kind === 'upcoming' && item.category === 'devotions' && /besaman|besapi/i.test(item.categoryLabel || '') ? 'abre' : ''
  const crest = item.imageKind === 'crest' ? item.imagePath : item.imageFallbackPath
  return (
    <li id={anchors ? agendaEventAnchor(entry.item) : undefined} className={styles.rowItem} data-muted={muted ? 'true' : undefined}>
      <Hit item={item} onOpen={onOpen} className={styles.row}>
        {state.kind !== 'relative' ? <span className={styles.time} data-open={state.kind === 'open' ? 'true' : undefined}>
          <small>{lead}</small>
          <strong>{minutes !== undefined && minutes !== null && !(state.kind === 'open' && !state.knownEnd) ? formatBoardTime(minutes) : '—'}</strong>
        </span> : null}
        <span className={styles.rowText}>
          <strong>{item.title}</strong>
          {state.kind === 'relative' ? <span className={styles.subline}>{entry.statusLabel}</span> : null}
          <Subline entry={entry} />
        </span>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {crest ? <img className={styles.rowCrest} src={crest} alt="" loading="lazy" width="36" height="40" /> : null}
      </Hit>
      <AgendaFrontEdit item={item} placement="row" />
    </li>
  )
}

// En escritorio el tablero va a dos columnas: a la izquierda lo que se ve
// (destacado y tarjetas, con las filas de su grupo); a la derecha, el resto
// del día como horario. El orden del HTML no cambia, así que el móvil lo
// sigue leyendo de arriba abajo igual que antes.
export function splitBoardGroups(groups = []) {
  let last = -1
  groups.forEach((group, index) => { if (group.cards.length) last = index })
  return { lead: groups.slice(0, last + 1), aside: groups.slice(last + 1) }
}

function Group({ group, onOpen, isMine, anchors }) {
  return (
    <section aria-label={group.title}>
      <h3 className={styles.groupTitle} data-live={group.key === 'open' ? 'true' : undefined}>{group.key === 'open' ? <i aria-hidden="true" /> : null}{group.title}</h3>
      {group.cards.length ? (
        <div className={styles.grid}>
          {group.cards.map((entry) => <Card key={entry.key} entry={entry} size="half" onOpen={onOpen} isMine={isMine(entry.item)} anchors={anchors} />)}
        </div>
      ) : null}
      {group.rows.length ? (
        <ul className={styles.rows}>
          {group.rows.map((entry) => <Row key={entry.key} entry={entry} onOpen={onOpen} muted={group.key === 'ended'} anchors={anchors} />)}
        </ul>
      ) : null}
    </section>
  )
}

// anchors: cada acto lleva su ancla (#acto-…) cuando aparece una sola vez en la
// página, como en «Próximos»; así los enlaces compartidos y la vuelta atrás lo encuentran.
export function AgendaDayBoardSection({ board, title = '', titleId = undefined, onOpen, isMine = () => false, anchors = false }) {
  if (!board.total) return null
  const { lead, aside } = splitBoardGroups(board.groups)
  const hasLead = Boolean(board.featured || lead.length)
  const split = hasLead && aside.length > 0
  return (
    <div className={styles.board} data-split={split ? 'true' : undefined}>
      {title ? <h3 className={styles.dayTitle} id={titleId}>{title}</h3> : null}
      {hasLead ? (
        <div className={styles.lead}>
          {board.featured ? (
            <section aria-label="Destacado">
              <h3 className={styles.groupTitle}>Destacado</h3>
              <Card entry={board.featured} size="hero" onOpen={onOpen} isMine={isMine(board.featured.item)} anchors={anchors} />
            </section>
          ) : null}
          {lead.map((group) => <Group key={group.key} group={group} onOpen={onOpen} isMine={isMine} anchors={anchors} />)}
        </div>
      ) : null}
      {aside.length ? (
        <div className={styles.aside}>
          {aside.map((group) => <Group key={group.key} group={group} onOpen={onOpen} isMine={isMine} anchors={anchors} />)}
        </div>
      ) : null}
    </div>
  )
}

// Cabecera azul: el día elegido en grande, la semana con un punto en los días
// con actos y, aparte, Fin de semana y Próximos.
export function AgendaDayHeader({ today, period, week, counts, onPeriod, periodDates }) {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(period) ? period : period === 'tomorrow' ? week[1]?.day : period === 'today' ? today : ''
  const date = day ? new Date(`${day}T12:00:00Z`) : null
  const format = (options) => new Intl.DateTimeFormat('es-ES', { ...options, timeZone: 'Europe/Madrid' }).format(date)
  const kicker = date
    ? [day === today ? 'Hoy' : day === week[1]?.day ? 'Mañana' : '', cap(format({ weekday: 'long' }))].filter(Boolean).join(' · ')
    : period === 'weekend' ? `Fin de semana · ${periodDates.weekend}` : 'Todas las fechas'
  const title = date ? format({ day: 'numeric', month: 'long' }) : period === 'weekend' ? 'Este fin de semana' : 'Próximos actos'
  const choose = (value) => onPeriod(value === today ? 'today' : value === week[1]?.day ? 'tomorrow' : value)
  return (
    <div className={styles.header}>
      <div className={styles.headerTop}>
        <p className={styles.kicker}>{kicker}</p>
        <div className={styles.headerLinks}>
          <button type="button" aria-pressed={period === 'weekend'} onClick={() => onPeriod('weekend')}>Fin de semana</button>
          <button type="button" aria-pressed={period === 'upcoming'} onClick={() => onPeriod('upcoming')}>Próximos</button>
        </div>
      </div>
      <h2 id="agenda-v4-title" className={styles.headerTitle}>{title}</h2>
      <nav className={styles.week} aria-label="Elegir día">
        {week.map((entry) => {
          const selected = entry.day === day
          const total = counts[entry.day] || 0
          return (
            <button type="button" key={entry.day} aria-pressed={selected} onClick={() => choose(entry.day)} aria-label={`${cap(entry.weekday)} ${entry.number}: ${total} ${total === 1 ? 'acto' : 'actos'}`}>
              <small>{entry.weekday === 'miércoles' ? 'X' : entry.weekday.charAt(0).toUpperCase()}</small>
              <strong data-selected={selected ? 'true' : undefined}>{entry.number}</strong>
              <i aria-hidden="true" data-has={total ? 'true' : undefined} />
            </button>
          )
        })}
      </nav>
    </div>
  )
}

// Tipos de acto en pestañas; la elegida lleva un punto rojo debajo.
export function AgendaKindTabs({ options, category, counts, onCategory }) {
  return (
    <nav className={styles.tabs} aria-label="Tipo de acto">
      {[['all', 'Todo'], ...options].map(([value, label]) => (
        <button type="button" key={value} data-category={value} aria-pressed={category === value} onClick={() => onCategory(value)} data-empty={value !== 'all' && !counts[value] ? 'true' : undefined}>
          <span>{label}</span>
          <i aria-hidden="true" />
        </button>
      ))}
    </nav>
  )
}

export { formatBoardTime }
