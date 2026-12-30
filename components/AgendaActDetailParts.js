'use client'

// Piezas de la ficha de un acto de la Agenda (seguir, acciones, recorrido y
// programa musical). Las comparten la Agenda y las demás vistas con el
// tablero del día (HC-AGENDA-DIA-06).
import Link from 'next/link'
import { routeSummarySections } from '@/lib/procession-route'
import { agendaItemSharePath } from '@/lib/share'
import { brotherhoodSlugFromHref } from '@/lib/followed-brotherhoods'
import FollowBrotherhoodButton from '@/components/FollowBrotherhoodButton'
import CalendarSubscribeLinks from '@/components/CalendarSubscribeLinks'
import { brotherhoodCalendarPath } from '@/lib/agenda-ics-links'
import { trackEvent } from '@/lib/analytics/client'
import followStyles from './AgendaMyBrotherhoods.module.css'
import styles from './AgendaCofradeDirectoryV4.module.css'
import concertStyles from './AgendaCofradeDirectoryV4Concerts.module.css'
import routeStyles from './AgendaCofradeDirectoryV4Routes.module.css'

const AGENDA_TYPE = 'agenda_cofrade'

// Seguir la Hermandad del acto y añadir todos sus actos al calendario
// (#agenda-mi-agenda), desde el detalle de la cita.
export function EventFollow({ item }) {
  const concert = item.category === 'concerts'
  const slug = brotherhoodSlugFromHref(concert ? item.relatedBrotherhoodHref : item.organizerHref)
  const name = concert ? item.relatedBrotherhoodName : item.organizer
  if (!slug || !name) return null
  return (
    <div className={followStyles.eventFollow}>
      <FollowBrotherhoodButton slug={slug} name={name} municipality={item.municipality || ''} placement="agenda_detalle" compact />
      <CalendarSubscribeLinks path={brotherhoodCalendarPath(slug)} label={name} scope="brotherhood" className={followStyles.subscribe} />
    </div>
  )
}

export function trackAgendaEventOpen(item) {
  trackEvent('agenda_event_open', {
    event_name: item.title,
    event_type: item.category,
    municipality: item.municipality,
    event_date: item.date,
    agenda_type: AGENDA_TYPE,
  })
}

export function trackAgendaEntityClick(item, destinationType, destinationName, linkContext) {
  trackEvent('entity_click', {
    source_entity_type: 'evento',
    source_entity_name: item.title,
    destination_entity_type: destinationType,
    destination_entity_name: destinationName,
    link_context: linkContext,
  })
}

// Acciones del detalle: la ficha propia del acto, si la tiene, y su calendario
// especializado. Hermandad, imágenes, pasos, bandas y guía local van en el hilo
// (AgendaEventThread), con su nombre.
export function EventActions({ item }) {
  const ownPage = agendaItemSharePath(item)
  const hasOwnPage = Boolean(item.href) && ownPage === item.href && !ownPage.startsWith('/agenda-cofrade#')
  const showCalendar = item.categoryHref && item.categoryHref !== item.href && item.category !== 'concerts'
  if (!hasOwnPage && !showCalendar) return null
  return (
    <div className={styles.cardActions}>
      {hasOwnPage ? <Link href={item.href} onClick={() => trackAgendaEventOpen(item)}>Ver ficha publicada <span>→</span></Link> : null}
      {showCalendar ? (
        <Link
          href={item.categoryHref}
          onClick={() => trackEvent('related_content_click', {
            source_type: 'evento',
            destination_type: 'agenda',
            destination_name: 'Calendario',
            section_name: 'agenda_event_actions',
          })}
        >Ver calendario</Link>
      ) : null}
    </div>
  )
}

export function EventRoute({ item, inline = false }) {
  const routeText = String(item.routeText || '').trim()
  if (!routeText) return null

  const sections = routeSummarySections(routeText)
  const pointCount = sections.reduce((total, section) => total + section.points.length, 0)
  const Container = inline ? 'section' : 'details'
  const Heading = inline ? 'h5' : 'summary'

  return (
    <Container className={routeStyles.route}>
      <Heading>
        <span>{inline ? 'Recorrido' : 'Ver recorrido'}</span>
        <small>{pointCount ? `${pointCount} ${pointCount === 1 ? 'punto' : 'puntos'}` : item.categoryLabel || 'Recorrido'}</small>
      </Heading>
      {sections.length ? (
        <div className={routeStyles.routeSections}>
          {sections.map((section) => (
            <section className={routeStyles.routeSection} key={section.id}>
              <strong>{section.label}</strong>
              <ol className={routeStyles.routePoints}>
                {section.points.map((point, index) => (
                  <li key={`${section.id}-${index}-${point}`}>{point}</li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      ) : (
        <p className={routeStyles.routeFallback}>{routeText}</p>
      )}
    </Container>
  )
}

export function repertoireData(value = '') {
  const raw = String(value).trim()
  if (!raw) return { entries: [], presenter: '' }

  const presenterMatch = raw.match(/(?:^|[.;]\s*|\n\s*)Presenta:\s*(.+?)\.?\s*$/i)
  const presenter = presenterMatch?.[1]?.trim().replace(/\.$/, '') || ''
  const repertoireText = (presenterMatch ? raw.slice(0, presenterMatch.index) : raw)
    .trim()
    .replace(/^repertorio\s*:\s*/i, '')

  const entries = repertoireText
    .split(/\n|;\s*/)
    .map((line) => line.trim())
    .filter(Boolean)
    .filter((line) => !/^repertorio\s*:?$/i.test(line))
    .map((line, index) => {
      const premiereMatch = line.match(/\((estreno(?: absoluto)?)\)/i)
      const clean = line
        .replace(/\s*\(estreno(?: absoluto)?\)\s*/i, ' ')
        .replace(/^repertorio\s*:\s*/i, '')
        .trim()
      const [title, ...authorParts] = clean.split(/\s+—\s+/)
      const author = authorParts.join(' — ').trim().replace(/\.$/, '')

      return {
        key: `${index}-${clean}`,
        title: title || clean,
        author,
        premiereLabel: premiereMatch
          ? premiereMatch[1].replace(/^./, (letter) => letter.toUpperCase())
          : '',
      }
    })

  return { entries, presenter }
}

export function concertProgramsForDisplay(item) {
  const structured = Array.isArray(item.programs)
    ? item.programs.filter((program) => Array.isArray(program.entries) && program.entries.length)
    : []

  if (structured.length) {
    return {
      structured: true,
      presenter: '',
      programs: structured.map((program) => ({
        ...program,
        entries: program.entries.map((entry, index) => ({
          ...entry,
          key: entry.id || `${program.id || 'program'}-${entry.order || index + 1}-${entry.title}`,
        })),
      })),
    }
  }

  const legacy = repertoireData(item.repertoireText)
  if (!legacy.entries.length) return { structured: false, presenter: '', programs: [] }

  return {
    structured: false,
    presenter: legacy.presenter,
    programs: [{
      id: 'legacy',
      title: 'Repertorio',
      programKind: 'legacy',
      bandName: '',
      entries: legacy.entries,
    }],
  }
}

export function ConcertRepertoire({ item, inline = false }) {
  const { structured, presenter, programs } = concertProgramsForDisplay(item)
  const entryCount = programs.reduce((total, program) => total + program.entries.length, 0)
  if (!entryCount) return null

  const Container = inline ? 'section' : 'details'
  const Heading = inline ? 'h5' : 'summary'
  const headingLabel = structured
    ? (inline ? 'Programa musical' : 'Ver programa')
    : (inline ? 'Repertorio' : 'Ver repertorio')

  return (
    <Container className={concertStyles.repertoire}>
      <Heading>
        <span>{headingLabel}</span>
        <small>{entryCount} {entryCount === 1 ? 'marcha' : 'marchas'}</small>
      </Heading>
      <div className={concertStyles.programGroups}>
        {programs.map((program) => (
          <section className={concertStyles.programGroup} key={program.id || program.title}>
            {structured ? (
              <div className={concertStyles.programGroupHeader}>
                <div>
                  <strong>{program.title || 'Programa musical'}</strong>
                  {program.bandName ? <small>{program.bandName}</small> : null}
                </div>
                <span>{program.programKind === 'performed' ? 'Interpretado' : 'Programa anunciado'}</span>
              </div>
            ) : null}
            <ol className={concertStyles.repertoireList}>
              {program.entries.map((entry) => (
                <li className={concertStyles.repertoireItem} key={entry.key}>
                  <span className={concertStyles.repertoireNumber} aria-hidden="true" />
                  <div>
                    <strong>
                      {entry.href ? (
                        <Link
                          href={entry.href}
                          onClick={() => trackAgendaEntityClick(item, 'marcha', entry.title, 'agenda_concert_program')}
                          data-analytics-skip-entity="true"
                        >{entry.title}</Link>
                      ) : entry.title}
                    </strong>
                    {entry.author ? <span>{entry.author}</span> : null}
                  </div>
                  {entry.premiereLabel ? <b>{entry.premiereLabel}</b> : null}
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>
      {presenter ? (
        <p className={concertStyles.repertoirePresenter}>
          <span>Presenta</span>
          <strong>{presenter}</strong>
        </p>
      ) : null}
    </Container>
  )
}
