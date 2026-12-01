import { eventScheduleChange } from '@/lib/event-schedule-change'
import EventScheduleNotice from '@/components/EventScheduleNotice'
import { previousEventStartDate } from '@/lib/event-schedule-change'
import { agendaEventPerformers, agendaEventSeoDescription, agendaEventSeoTitle, hasPublishedRoute } from '@/lib/agenda-event-seo'
import OutingRepertoireLinks from '@/components/OutingRepertoireLinks'
import Link from 'next/link'
import { cache } from 'react'
import { notFound, permanentRedirect, redirect } from 'next/navigation'
import { agendaEventDetailHref, isPreservedAgendaEventPath } from '@/lib/agenda-event-url-policy'
import JsonLd from '@/components/JsonLd'
import AgendaCofradeNav from '@/components/AgendaCofradeNav'
import AgendaRelationLinks from '@/components/AgendaRelationLinks'
import ProcessionRoute from '@/components/ProcessionRoute'
import { gloryDisplayTitle, gloryRepeatsBrotherhood } from '@/lib/glory-display'
import { buildProcessionRoute } from '@/lib/procession-route'
import { isActOnStreet } from '@/lib/procession-live-status'
import { getGloryDetail } from '@/lib/supabase/glory-directory'
import {
  absoluteUrl,
  breadcrumbJsonLd,
  pageTitle,
  organizationJsonLdRef,
  schemaEventStatus,
  seoDescription,
  socialMetadata,
} from '@/lib/seo'
import GloryHeroMedia from './GloryHeroMedia'
import BrotherhoodOutingMap from '@/components/BrotherhoodOutingMap'
import OutingShareBar from '@/components/OutingShareBar'
import OutingDayStatus from '@/components/OutingDayStatus'
import { brotherhoodFichaFeaturedOuting, outingSchedule } from '@/lib/brotherhood-featured-outing'
import { usesBrotherhoodChapters } from '@/lib/brotherhood-chapters-rollout'
import { madridDateKey } from '@/lib/relative-day'
import { getHermandadPageBySlug } from '@/lib/supabase/brotherhood-page'
import OutingOccasion from '@/components/OutingOccasion'
import { bandSegments, outingRouteStops } from '@/lib/brotherhood-featured-outing'
import { outingActionLinks } from '@/lib/outing-actions'
import outingStyles from '@/components/BrotherhoodChapterOuting.module.css'
import { noteSentences, routeMoments, routeStreets, sourceDateLabel } from '@/lib/glory-detail-presentation'
import styles from './glory-detail.module.css'

export const dynamic = 'force-static'
export const revalidate = 300

const getGlory = cache(getGloryDetail)

function formatDate(value) {
  if (!value) return ''
  const date = new Date(`${value}T12:00:00`)
  const label = new Intl.DateTimeFormat('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Madrid',
  }).format(date)
  return `${label.charAt(0).toUpperCase()}${label.slice(1)}`
}

function formatSeoDate(value) {
  if (!value) return ''
  return new Intl.DateTimeFormat('es-ES', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Madrid',
  }).format(new Date(`${value}T12:00:00`))
}

function madridUtcOffset(value) {
  if (!value) return '+00:00'
  const zone = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Madrid',
    timeZoneName: 'longOffset',
  }).formatToParts(new Date(`${value}T12:00:00Z`))
    .find((part) => part.type === 'timeZoneName')?.value || 'GMT+00:00'
  return zone.replace('GMT', '') || '+00:00'
}

function madridDateTime(date, time) {
  if (!date) return ''
  return time ? `${date}T${time}:00${madridUtcOffset(date)}` : date
}

function entryLabel(item) {
  if (item.returnTime) return item.returnTime
  const row = item.schedule.find((scheduleItem) => {
    const label = String(scheduleItem.label || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLocaleLowerCase('es')
    return label.includes('entrada') || label.includes('recogida') || label.includes('fin de la procesion')
  })
  return row?.time || row?.timeText || ''
}

function statusLabel(item, entry = '') {
  if (eventScheduleChange(item).withdrawn) return eventScheduleChange(item).label
  if (item.isCancelled) return 'Cancelada'
  if (item.isCelebrated) return 'Celebrada'
  if (item.isPast) return 'Fecha pasada'
  if (isActOnStreet({ date: item.date, returnDate: item.returnDate, departureTime: item.departureTime, returnTime: entry })) return 'En la calle'
  return item.urgencyLabel || 'Próxima'
}

function seoCoverage(item) {
  const coverage = ['fecha']
  if (item.schedule.length || item.departureTime || item.returnTime) coverage.push('horarios')
  if (item.routeSummary) coverage.push('recorrido')
  if (item.processionalMusic.length) coverage.push('bandas')
  if (item.sources.length) coverage.push('fuentes')
  return coverage.join(', ')
}

export async function generateMetadata({ params }) {
  const { slug } = await params
  const item = await getGlory(slug)
  if (item && !isPreservedAgendaEventPath(`/procesiones-de-gloria/${slug}`)) permanentRedirect(agendaEventDetailHref(item, 'procesiones-de-gloria'))

  if (!item) {
    return {
      title: 'Procesión de Gloria no encontrada',
      robots: { index: false, follow: false },
    }
  }

  // Título y descripción conservan qué acto es, de quién, dónde y cuándo.
  const title = agendaEventSeoTitle({
    title: item.title,
    year: item.year,
    municipality: item.municipality,
    brotherhoodName: item.brotherhoodName,
    prefix: 'Procesión de',
  })
  const description = seoDescription(agendaEventSeoDescription({
    title: item.title,
    year: item.year,
    kindLabel: 'Procesión de Gloria',
    brotherhoodName: item.brotherhoodName,
    municipality: item.municipality,
    date: item.date,
    time: item.departureTime,
    origin: item.origin,
    coverage: [
      hasPublishedRoute(item.route, item.routeSummary) ? 'recorrido' : '',
      item.schedule?.length || item.departureTime ? 'horario' : '',
      item.music?.length || item.processionalMusic?.length ? 'música' : '',
    ],
  }))
  const canonical = item.detailHref

  return {
    title,
    description,
    ...socialMetadata({
      title,
      description,
      path: canonical,
      type: 'article',
      images: item.heroImagePath ? [{ url: item.heroImagePath, alt: item.heroImageAlt }] : undefined,
    }),
  }
}

async function fichaOutingHref(item) {
  const match = /^\/hermandades\/([^/#?]+)$/.exec(item?.brotherhoodHref || '')
  if (!match || !usesBrotherhoodChapters(item.brotherhoodId)) return ''
  const hermandad = await getHermandadPageBySlug(match[1]).catch(() => null)
  const featured = hermandad ? brotherhoodFichaFeaturedOuting(hermandad, madridDateKey()) : null
  return featured?.id && featured.id === item.id ? `${item.brotherhoodHref}#salida` : ''
}

export default async function GloryDetailPage({ params }) {
  const { slug } = await params
  const item = await getGlory(slug)
  if (item && !isPreservedAgendaEventPath(`/procesiones-de-gloria/${slug}`)) permanentRedirect(agendaEventDetailHref(item, 'procesiones-de-gloria'))
  if (!item) notFound()
  // Una sola página por salida: si la ficha de la Hermandad (en modo
  // aplicación) ya destaca esta salida, con su mapa, horarios y bandas, la
  // Agenda lleva allí en lugar de repetirla.
  const fichaHref = await fichaOutingHref(item)
  if (fichaHref) redirect(fichaHref)

  const canonicalPath = item.detailHref
  const canonicalUrl = absoluteUrl(canonicalPath)
  const entry = entryLabel(item)
  const dateLabel = formatDate(item.date)
  const displayTitle = gloryDisplayTitle(item.title, item.year)
  const processionRoute = buildProcessionRoute({
    route: item.route,
    routeSummary: item.routeSummary,
    origin: item.origin,
    destination: item.destination,
    schedule: item.schedule,
  })
  // Mapa, tramo de cada banda y acciones (mismos componentes que la ficha de
  // la Hermandad), en los colores de la propia Hermandad.
  const outingRoute = outingRouteStops(item.routeSummary, { origin: item.origin, destination: item.destination })
  const outingSegments = bandSegments(item.processionalMusic?.length ? item.processionalMusic : (item.music || []), outingRoute)
  const actions = outingActionLinks(item)
  const moments = routeMoments(item.routePoints || [])
  const streets = routeStreets(item.routeSummary)
  const pageDescription = seoDescription([
    `${item.title}${item.municipality ? ` · ${item.municipality}` : ''}`,
    formatSeoDate(item.date),
    item.description || 'Procesión de Gloria de Sevilla.',
  ].filter(Boolean).join('. '))
  const pageJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    '@id': `${canonicalUrl}#webpage`,
    url: canonicalUrl,
    name: pageTitle(item.title),
    description: pageDescription,
    inLanguage: 'es',
    isPartOf: { '@id': `${absoluteUrl('/')}#website` },
    ...(item.date ? { mainEntity: { '@id': `${canonicalUrl}#event` } } : {}),
    ...(item.heroImagePath ? { primaryImageOfPage: { '@type': 'ImageObject', url: absoluteUrl(item.heroImagePath) } } : {}),
  }
  const eventJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Event',
    '@id': `${canonicalUrl}#event`,
    url: canonicalUrl,
    name: item.title,
    startDate: madridDateTime(item.date, item.departureTime),
    ...(item.returnDate || item.returnTime ? {
      endDate: madridDateTime(item.returnDate || item.date, item.returnTime),
    } : {}),
    description: item.description || pageDescription,
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    ...(previousEventStartDate(item) ? { previousStartDate: previousEventStartDate(item) } : {}),
    ...(schemaEventStatus(item) ? { eventStatus: schemaEventStatus(item) } : {}),
    ...(item.heroImagePath ? { image: [absoluteUrl(item.heroImagePath)] } : {}),
    organizer: organizationJsonLdRef({
      name: item.brotherhoodName,
      path: item.brotherhoodHref ? item.brotherhoodHref : '',
    }),
    location: {
      '@type': 'Place',
      name: item.origin || item.municipality || 'Sevilla',
      address: {
        '@type': 'PostalAddress',
        addressLocality: item.municipality,
        addressRegion: 'Sevilla',
        addressCountry: 'ES',
      },
    },
    ...(agendaEventPerformers(item.music).length ? { performer: agendaEventPerformers(item.music) } : {}),
    mainEntityOfPage: { '@id': `${canonicalUrl}#webpage` },
  }

  return (
    <div className={styles.page}>
      <JsonLd data={breadcrumbJsonLd([
        { name: 'Inicio', path: '/' },
        { name: 'Procesiones de Gloria', path: '/procesiones-de-gloria' },
        { name: item.title, path: canonicalPath },
      ])} />
      <JsonLd data={pageJsonLd} />
      {/* Sin fecha (actos históricos) no se publica un Event inválido. */}
      {item.date ? <JsonLd data={eventJsonLd} /> : null}
      <EventScheduleNotice item={item} />

      <section className={styles.hero}>
        <div className={`shell ${styles.heroGrid}`}>
          <div className={styles.heroCopy}>
            <Link className={styles.backLink} href="/procesiones-de-gloria">← Calendario de Glorias</Link>
            <div className={styles.topline}>
              <span>{item.municipality || 'Sevilla y provincia'}</span>
              <span data-status={statusLabel(item, entry) === 'En la calle' ? 'live' : item.eventStatus}>{statusLabel(item, entry)}</span>
            </div>
            <h1>{displayTitle}</h1>
            {item.brotherhoodHref
              ? <Link className={styles.brotherhood} href={item.brotherhoodHref}>{gloryRepeatsBrotherhood(displayTitle, item.brotherhoodName) ? 'Ficha de la hermandad →' : item.brotherhoodName}</Link>
              : gloryRepeatsBrotherhood(displayTitle, item.brotherhoodName) ? null : <strong className={styles.brotherhood}>{item.brotherhoodName}</strong>}
            {item.description ? <p className={styles.lead}>{item.description}</p> : null}

            <div className={styles.keyFacts}>
              <div className={styles.dateFact}><span>Fecha</span><strong>{dateLabel}</strong></div>
              <div><span>Salida</span><strong>{item.departureTime || 'Por confirmar'}</strong></div>
              <div><span>Entrada</span><strong>{entry || 'Por confirmar'}</strong></div>
            </div>
          </div>

          <div className={styles.heroVisual}>
            <GloryHeroMedia
              src={item.heroImagePath}
              alt={item.heroImageAlt}
              credit={item.heroImageCredit}
              crestPath={item.crestPath}
              brotherhoodName={item.brotherhoodName}
              dateParts={item.dateParts}
            />
          </div>
        </div>
      </section>

      <div className={`shell ${styles.body}`}>
        <section className={`${styles.section} ${outingStyles.tools}`} aria-label="Guarda y comparte esta salida">
          <OutingDayStatus outing={{ eventStatus: item.eventStatus, date: item.date, departureTime: item.departureTime, returnTime: item.returnTime, schedule: outingSchedule(item) }} className={outingStyles.dayStatusLight} />
          <OutingShareBar
            share={actions.share}
            calendarHref={actions.calendarHref}
            storyHref={actions.storyHref}
            storyName={actions.storyName}
            directionsHref={actions.directionsHref}
            analytics={{ placement: 'agenda_gloria' }}
          />
        </section>

        {item.occasion ? (
          <div className={`${styles.section} ${outingStyles.tools} ${outingStyles.occasionStandalone}`}>
            <OutingOccasion occasion={item.occasion} music={item.processionalMusic} names={[item.brotherhoodName]} />
          </div>
        ) : null}

        {/* Hermandad, localidad, fecha y estado ya están en la cabecera y en
            «Relacionado con este acto»: aquí solo queda la información práctica. */}
        {item.publicNotes ? (
          <section className={styles.section} aria-labelledby="datos-procesion-gloria">
            <div className={styles.sectionHead}>
              <span className="eyebrow">Información</span>
              <h2 id="datos-procesion-gloria">Información práctica</h2>
            </div>
            {/* Frase a frase: en el móvil, un bloque largo no se lee. */}
            <ul className={styles.notesList}>
              {noteSentences(item.publicNotes).map((sentence) => <li key={sentence}>{sentence}</li>)}
            </ul>
          </section>
        ) : null}

        {(processionRoute.summary || processionRoute.legs.length) ? (
          <section className={styles.section} aria-labelledby="recorrido-procesion-gloria">
            <div className={styles.sectionHead}>
              <span className="eyebrow">Itinerario</span>
              <h2 id="recorrido-procesion-gloria">Recorrido</h2>
            </div>
            <div className={styles.routeBody}>
              <div className={outingStyles.tools}>
                <BrotherhoodOutingMap points={item.routePoints || []} segments={outingSegments} title={item.title} />
              </div>
              {moments.length ? (
                <ol className={styles.moments} aria-label="Momentos del recorrido">
                  {moments.map((moment) => (
                    <li key={moment.id}>
                      {moment.time ? <time>{moment.time}</time> : null}
                      <strong>{moment.label}</strong>
                      {moment.notes ? <span>{moment.notes}</span> : null}
                    </li>
                  ))}
                </ol>
              ) : null}
              {streets.length ? <p className={styles.streets}>{streets.join(' · ')}</p> : null}
              {/* El detalle punto a punto (con horarios), plegado: el mapa y la
                  línea de calles ya cuentan el recorrido. */}
              <details className={styles.routeDetails} open={!streets.length}>
                <summary>{processionRoute.totalPoints ? `Ver el recorrido punto a punto (${processionRoute.totalPoints})` : 'Ver el recorrido punto a punto'}</summary>
                <ProcessionRoute route={processionRoute} />
              </details>
            </div>
          </section>
        ) : null}

        <section className={styles.section} aria-labelledby="musica-procesion-gloria">
          <div className={styles.sectionHead}>
            <span className="eyebrow">Acompañamiento</span>
            <h2 id="musica-procesion-gloria">Música</h2>
          </div>
          {item.processionalMusic.length ? (
            <div className={styles.musicList}>
              {item.processionalMusic.map((music, index) => (
                <article key={music.id || `${music.name}-${index}`}>
                  <span>{String(index + 1).padStart(2, '0')}</span>
                  <div>
                    {music.href ? <Link href={music.href}>{music.name}</Link> : <strong>{music.name}</strong>}
                    {music.context ? <p>{music.context}</p> : null}
                    {music.notes ? <small>{music.notes}</small> : null}
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <p className={styles.pending}>Acompañamiento musical por confirmar.</p>
          )}
          <OutingRepertoireLinks outingId={item.id} />
        </section>

        <section className={styles.section} aria-labelledby="fuentes-procesion-gloria">
          <div className={styles.sectionHead}>
            <span className="eyebrow">Referencias</span>
            <h2 id="fuentes-procesion-gloria">Fuentes consultadas</h2>
          </div>
          {item.sources.length ? (
            <ol className={styles.sourceList}>
              {item.sources.map((source) => (
                <li key={source.id}>
                  {source.url
                    ? <a href={source.url} target="_blank" rel="noreferrer">{source.name} <span aria-hidden="true">↗</span></a>
                    : <strong>{source.name}</strong>}
                  <small>{[source.publisher, sourceDateLabel(source.publicationDate), source.scope].filter(Boolean).join(' · ')}</small>
                </li>
              ))}
            </ol>
          ) : (
            <p className={styles.pending}>No constan fuentes publicadas para esta salida.</p>
          )}
        </section>
      </div>

      {/* Navegación de la Agenda y relaciones, al final: lo primero es la salida. */}
      <AgendaRelationLinks
        brotherhoodName={item.brotherhoodName}
        brotherhoodHref={item.brotherhoodHref}
        municipality={item.municipality}
        bands={item.music}
        calendarHref="/procesiones-de-gloria"
        calendarLabel="Glorias"
      />
      <AgendaCofradeNav activeSection="glories" sticky={false} />
    </div>
  )
}
