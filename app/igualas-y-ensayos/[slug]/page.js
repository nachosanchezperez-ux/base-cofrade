import { previousEventStartDate } from '@/lib/event-schedule-change'
import Link from 'next/link'
import ContributeToEntity from '@/components/ContributeToEntity'
import { notFound, permanentRedirect } from 'next/navigation'
import { cache } from 'react'
import CrewFrontEdit from '@/components/CrewFrontEdit'
import JsonLd from '@/components/JsonLd'
import SiteBreadcrumb from '@/components/SiteBreadcrumb'
import AgendaCofradeNav from '@/components/AgendaCofradeNav'
import AgendaRelationLinks from '@/components/AgendaRelationLinks'
import { crewEventDisplayStatus } from '@/lib/crew-events'
import {
  absoluteUrl,
  breadcrumbJsonLd,
  contextualEntitySeoTitle,
  pageTitle,
  organizationJsonLdRef,
  schemaEventStatus,
  seoDescription,
  socialMetadata,
} from '@/lib/seo'
import { getCrewEventDetail } from '@/lib/supabase/crew-events'
import { hasCrewEventPage, isIndexableCrewEventPage } from '@/lib/crew-event-url-policy'
import styles from './crew-event-detail.module.css'

export const dynamic = 'force-static'
export const revalidate = 300

const getCrewEvent = cache(getCrewEventDetail)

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

// Date before municipality: an igualá is searched by «cuándo». The helper drops
// the municipality, then keeps the bare name, instead of cutting a date mid-way.
function eventSeoTitle(event) {
  return contextualEntitySeoTitle(event.title, {
    context: event.dateParts?.label,
    locality: event.municipality,
  })
}

function cleanSeoSentence(value) {
  return String(value || '').trim().replace(/[.!?…]+$/u, '')
}

function includesSeoDetail(value, detail) {
  if (!value || !detail) return false
  return cleanSeoSentence(value).toLocaleLowerCase('es')
    .includes(cleanSeoSentence(detail).toLocaleLowerCase('es'))
}

function eventSeoDescription(event) {
  const lead = cleanSeoSentence(
    event.summary || event.description || `${event.eventTypeLabel} de ${event.brotherhoodName}`
  )
  const parts = [lead]

  if (event.dateParts.label && !includesSeoDetail(lead, event.dateParts.label)) {
    parts.push(`${event.dateParts.label}${event.startTime ? ` a las ${event.startTime}` : ''}`)
  } else if (event.startTime && !includesSeoDetail(lead, event.startTime)) {
    parts.push(`Hora: ${event.startTime}`)
  }

  if (event.brotherhoodName && !includesSeoDetail(lead, event.brotherhoodName)) {
    parts.push(`Hermandad: ${event.brotherhoodName}`)
  }
  if (event.location && !includesSeoDetail(lead, event.location)) {
    parts.push(`Lugar: ${event.location}`)
  }

  const stepNames = event.steps.map((step) => step.name).filter(Boolean)
  if (stepNames.length && !stepNames.every((name) => includesSeoDetail(lead, name))) {
    parts.push(`Paso: ${stepNames.join(', ')}`)
  }

  const agentNames = event.agents.map((agent) => agent.name).filter(Boolean)
  if (agentNames.length && !agentNames.every((name) => includesSeoDetail(lead, name))) {
    parts.push(`${agentNames.length === 1 ? 'Responsable' : 'Responsables'}: ${agentNames.join(', ')}`)
  }

  return seoDescription(parts.map(cleanSeoSentence).filter(Boolean).join('. '))
}

export async function generateMetadata({ params }) {
  const { slug } = await params
  const event = await getCrewEvent(slug)
  if (!event) return { title: 'Convocatoria no encontrada', robots: { index: false, follow: false } }
  if (!hasCrewEventPage(event.detailHref)) permanentRedirect(event.detailHref)
  const title = eventSeoTitle(event)
  const description = eventSeoDescription(event)
  const canonical = `/igualas-y-ensayos/${event.slug}`

  return {
    title,
    description,
    ...socialMetadata({ title, description, path: canonical, type: 'article' }),
    ...(isIndexableCrewEventPage(event) ? {} : { robots: { index: false, follow: true } }),
  }
}

export default async function CrewEventDetailPage({ params }) {
  const { slug } = await params
  const event = await getCrewEvent(slug)
  if (!event) notFound()
  // Only the pages frozen on 13/10/2026 keep a URL; newer convocatorias live
  // in the shared calendar card.
  if (!hasCrewEventPage(event.detailHref)) permanentRedirect(event.detailHref)

  const canonicalUrl = absoluteUrl(event.detailHref)
  const description = eventSeoDescription(event)
  const pageJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    '@id': `${canonicalUrl}#webpage`,
    url: canonicalUrl,
    name: pageTitle(eventSeoTitle(event)),
    description,
    inLanguage: 'es',
    isPartOf: { '@id': `${absoluteUrl('/')}#website` },
    mainEntity: { '@id': `${canonicalUrl}#event` },
  }
  const eventJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Event',
    '@id': `${canonicalUrl}#event`,
    name: event.title,
    startDate: madridDateTime(event.date, event.startTime),
    ...(event.endTime ? { endDate: madridDateTime(event.date, event.endTime) } : {}),
    description,
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    ...(previousEventStartDate(event) ? { previousStartDate: previousEventStartDate(event) } : {}),
    ...(schemaEventStatus(event) ? { eventStatus: schemaEventStatus(event) } : {}),
    url: canonicalUrl,
    organizer: {
      ...organizationJsonLdRef({
        name: event.brotherhoodName,
        path: event.brotherhoodHref ? event.brotherhoodHref : '',
      }),
      ...(event.brotherhoodHref ? { url: absoluteUrl(event.brotherhoodHref) } : {}),
    },
    location: {
      '@type': 'Place',
      name: event.location || event.municipality || 'Sevilla',
      address: {
        '@type': 'PostalAddress',
        addressLocality: event.municipality,
        addressRegion: event.province || 'Sevilla',
        addressCountry: 'ES',
      },
    },
    mainEntityOfPage: { '@id': `${canonicalUrl}#webpage` },
  }

  return (
    <article className={`section page-top ${styles.page}`}>
      <JsonLd data={breadcrumbJsonLd([
        { name: 'Inicio', path: '/' },
        { name: 'Igualás y Ensayos', path: '/igualas-y-ensayos' },
        { name: event.title, path: event.detailHref },
      ])} />
      <JsonLd data={pageJsonLd} />
      <JsonLd data={eventJsonLd} />
      <div className="shell">
        <SiteBreadcrumb
          items={[
            { label: 'Igualás y Ensayos', href: '/igualas-y-ensayos' },
            { label: event.title },
          ]}
          tone="light"
        />

        <header className={styles.hero}>
          <div className={styles.datePanel}>
            <time dateTime={event.date}><strong>{event.dateParts.day}</strong><span>{event.dateParts.month}</span><small>{event.dateParts.year}</small></time>
            <span className={styles.status} data-status={crewEventDisplayStatus(event).status}>{crewEventDisplayStatus(event).label}</span>
          </div>
          <div className={styles.heroCopy}>
            <span className="eyebrow">{event.eventTypeLabel} · {event.municipality}</span>
            <h1>{event.title}</h1>
            {event.brotherhoodHref ? <Link className={styles.brotherhood} href={event.brotherhoodHref}>{event.brotherhoodName}</Link> : <strong className={styles.brotherhood}>{event.brotherhoodName}</strong>}
            {event.summary ? <p>{event.summary}</p> : null}
            {/* Solo con sesión del Panel (#igualas-edicion-rapida). */}
            <div className={styles.frontEdit}>
              <CrewFrontEdit kind="data" eventId={event.id} eventName={event.title} />
              <CrewFrontEdit kind="photo" eventId={event.id} eventName={event.title} hasPhoto={Boolean(event.photo)} className={styles.inlineEdit} />
            </div>
          </div>
        </header>
      </div>

      <AgendaCofradeNav activeSection="crew" sticky={false} />

      <AgendaRelationLinks
        brotherhoodName={event.brotherhoodName}
        brotherhoodHref={event.brotherhoodHref}
        municipality={event.municipality}
        steps={event.steps}
        calendarHref="/igualas-y-ensayos"
        calendarLabel="Igualás y ensayos"
      />

      <div className="shell">
        <div className={styles.layout}>
          <div className={styles.main}>
            <section className={styles.facts} aria-labelledby="datos-convocatoria">
              <div className={styles.sectionHeading}><span className="eyebrow">Convocatoria</span><h2 id="datos-convocatoria">Datos principales</h2></div>
              <dl>
                <div><dt>Fecha</dt><dd>{event.dateParts.weekdayLabel}</dd></div>
                <div><dt>Hora</dt><dd>{event.timeText || event.startTime || 'Por confirmar'}{event.endTime ? ` – ${event.endTime}` : ''}</dd></div>
                <div><dt>Localidad</dt><dd>{event.municipality}</dd></div>
                <div><dt>Lugar</dt><dd>{event.location || 'Por confirmar'}</dd></div>
              </dl>
            </section>

            {event.steps.length ? (
              <section className={styles.section} aria-labelledby="pasos-convocados"><div className={styles.sectionHeading}><span className="eyebrow">Relaciones</span><h2 id="pasos-convocados">Paso{event.steps.length === 1 ? '' : 's'}</h2></div><div className={styles.relationList}>{event.steps.map((step) => <article key={step.id}><span>Paso vinculado</span>{step.href ? <Link href={step.href}>{step.name}</Link> : <strong>{step.name}</strong>}{step.notes ? <p>{step.notes}</p> : null}</article>)}</div></section>
            ) : null}

            {event.agents.length ? (
              <section className={styles.section} aria-labelledby="capataces-convocatoria"><div className={styles.sectionHeading}><span className="eyebrow">Equipo responsable</span><h2 id="capataces-convocatoria">Capataces y responsables</h2></div><div className={styles.relationList}>{event.agents.map((agent) => <article key={`${agent.id}-${agent.roleName}`}><span>{agent.roleName}</span><strong>{agent.name}</strong>{agent.notes ? <p>{agent.notes}</p> : null}</article>)}</div></section>
            ) : null}

            {event.description || event.requirements || event.publicNotes ? (
              <section className={styles.section} aria-labelledby="informacion-convocatoria"><div className={styles.sectionHeading}><span className="eyebrow">Información</span><h2 id="informacion-convocatoria">Indicaciones de la convocatoria</h2></div>{event.description ? <p>{event.description}</p> : null}{event.requirements ? <div className={styles.notice}><strong>Indicaciones para la cuadrilla</strong><p>{event.requirements}</p></div> : null}{event.publicNotes ? <p>{event.publicNotes}</p> : null}</section>
            ) : null}

            {event.sources.length ? (
              <section className={styles.section} aria-labelledby="fuentes-convocatoria"><div className={styles.sectionHeading}><span className="eyebrow">Documentación</span><h2 id="fuentes-convocatoria">Fuentes</h2></div><ol className={styles.sources}>{event.sources.map((source) => <li key={source.id}>{source.url ? <a href={source.url} target="_blank" rel="noreferrer">{source.name}</a> : <strong>{source.name}</strong>}<span>{source.author_or_publisher || source.source_type || ''}</span></li>)}</ol></section>
            ) : null}
          </div>

          <aside className={styles.aside}>
            <span className="eyebrow">Hilo relacional</span><h2>En esta convocatoria</h2>
            <div><span>Hermandad</span><strong>{event.brotherhoodName}</strong></div>
            <div><span>Pasos</span><strong>{event.steps.length || 'Por documentar'}</strong></div>
            <div><span>Responsables</span><strong>{event.agents.length || 'Por documentar'}</strong></div>
            <Link href="/igualas-y-ensayos">Volver al calendario <span>→</span></Link>
          </aside>
        </div>
      </div>
      <ContributeToEntity
        path={event.brotherhoodHref || ''}
        name={event.brotherhoodName}
        lead={<><strong>¿Ha cambiado algo de esta convocatoria?</strong> Hora, lugar, aplazamiento o una foto: lo revisamos antes de publicarlo.</>}
        actions={[
          { label: 'Aportar un cambio', category: 'igualas' },
          { label: 'Enviar foto o cartel', category: 'documentos' },
        ]}
      />
    </article>
  )
}
