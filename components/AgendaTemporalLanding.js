import Link from 'next/link'
import AgendaEditorialRoutes from '@/components/AgendaEditorialRoutes'
import AgendaTemporalNav from '@/components/AgendaTemporalNav'
import AgendaTemporalEventList from '@/components/AgendaTemporalEventList'
import SiteBreadcrumb from '@/components/SiteBreadcrumb'
import JsonLd from '@/components/JsonLd'
import { agendaEventListJsonLd } from '@/lib/agenda-event-jsonld'
import { absoluteUrl, breadcrumbJsonLd, collectionPageJsonLd } from '@/lib/seo'
import styles from './AgendaTemporalLanding.module.css'

// Con pocas citas no hay nada que filtrar: la lista va directamente tras el periodo.
const FILTERS_FROM = 4

const PERIOD_LABEL = { today: 'Hoy', tomorrow: 'Mañana', weekend: 'Fin de semana', advent: 'Adviento y Navidad', cuaresma: 'Cuaresma', rosaries: 'Rosarios y traslados', besamanos: 'Besamanos' }
const PERIOD_PHRASE = { today: 'hoy', tomorrow: 'mañana', weekend: 'este fin de semana', advent: 'este Adviento todavía', cuaresma: 'la próxima Cuaresma' }
const OTHER_PERIODS = [
  { key: 'today', href: '/agenda-cofrade/hoy', label: 'Ver hoy' },
  { key: 'tomorrow', href: '/agenda-cofrade/manana', label: 'Ver mañana' },
  { key: 'weekend', href: '/agenda-cofrade/fin-de-semana', label: 'Ver el fin de semana' },
]

function queryHref(period, params) {
  return `/agenda-cofrade?${new URLSearchParams({ periodo: period, ...params }).toString()}#agenda`
}

// Selección compacta antes del listado (#1264): zona y tipo en una sola fila. Cada
// enlace abre la Agenda completa con ese periodo y ese filtro, con el mismo recuento.
function PeriodFilters({ landing }) {
  const zones = [
    { key: 'capital', label: 'Sevilla capital', count: landing.capitalCount },
    { key: 'province', label: 'Provincia', count: landing.provinceCount },
  ].filter((zone) => zone.count > 0)

  return (
    <nav className={styles.filters} aria-label={landing.filterHeading}>
      <div className="shell">
        <div className={styles.chips}>
          {zones.map((zone) => (
            <Link href={queryHref(landing.queryPeriod, { territorio: zone.key })} data-kind="zone" key={zone.key}>
              <span>{zone.label}</span><strong>{zone.count}</strong>
            </Link>
          ))}
          {landing.categories.map((category) => (
            <Link href={queryHref(landing.queryPeriod, { categoria: category.key })} data-category={category.key} key={category.key}>
              <span>{category.label}</span><strong>{category.count}</strong>
            </Link>
          ))}
        </div>
      </div>
    </nav>
  )
}

// Adviento: accesos a los días grandes de la temporada que tienen actos.
function KeyDays({ days = [] }) {
  if (!days.length) return null
  return (
    <nav className={styles.keyDays} aria-label="Días grandes de Adviento y Navidad">
      <div className="shell">
        {days.map((day) => (
          <a href={`#agenda-dia-${day.date}`} key={day.date}>
            <strong>{day.label}</strong>
            <small>{day.caption}</small>
          </a>
        ))}
      </div>
    </nav>
  )
}

// Igualás y ensayos del periodo (Hoy, Mañana, Fin de semana): vienen del
// calendario de cuadrillas, no de la Agenda, y antes no aparecían aquí.
function CrewCalls({ calls = [], period }) {
  if (!calls.length) return null
  const showDay = period === 'weekend'
  return (
    <section className={styles.crewCalls} aria-labelledby="agenda-periodo-igualas">
      <div className="shell">
        <header>
          <h2 id="agenda-periodo-igualas">Igualás y ensayos {PERIOD_PHRASE[period]}</h2>
          <Link href="/igualas-y-ensayos">Calendario completo <span aria-hidden="true">→</span></Link>
        </header>
        <ul>
          {calls.map((call) => (
            <li key={call.id}>
              <Link href={call.href}>
                <time dateTime={call.date}>{showDay && call.weekday ? <small>{call.weekday}</small> : null}{call.time}</time>
                <span>
                  <strong>{call.title}</strong>
                  <small>{[call.type, call.brotherhood, call.municipality].filter(Boolean).join(' · ')}{call.isPostponed ? ' · Aplazada' : ''}</small>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

function EmptyPeriod({ landing, hasCrewCalls = false }) {
  const heading = hasCrewCalls
    ? `No hay cultos ni salidas documentados para ${PERIOD_PHRASE[landing.period]}`
    : `No hay citas documentadas para ${PERIOD_PHRASE[landing.period]}`
  return (
    <section className={styles.empty} aria-labelledby="agenda-periodo-vacio">
      <div className="shell">
        <h2 id="agenda-periodo-vacio">{landing.emptyHeading || heading}</h2>
        {landing.dateCaption ? <time>{landing.dateCaption}</time> : null}
        <p>Prueba con otro día o consulta todos los próximos actos de Sevilla y su provincia.</p>
        <div className={styles.emptyActions}>
          {OTHER_PERIODS.filter((item) => item.key !== landing.period).map((item) => (
            <Link href={item.href} key={item.key}>{item.label}</Link>
          ))}
          <Link href="/agenda-cofrade" data-primary="true">Todos los próximos actos <span aria-hidden="true">→</span></Link>
        </div>
      </div>
    </section>
  )
}

export default function AgendaTemporalLanding({ landing, crewCalls = [] }) {
  // El enlace visible de cada cita (eventHref), sin repetir los de varios días.
  const structuredItems = [...new Map(landing.items
    .filter((item) => item.eventHref)
    .map((item) => [item.eventHref, { name: item.title, path: item.eventHref }])).values()]
  const eventList = agendaEventListJsonLd(landing.items, { name: landing.title, url: absoluteUrl(landing.path) })
  const count = landing.count ?? landing.items.length

  return (
    <div className={styles.page}>
      <JsonLd data={breadcrumbJsonLd([
        { name: 'Inicio', path: '/' },
        { name: 'Agenda Cofrade', path: '/agenda-cofrade' },
        { name: landing.heading, path: landing.path },
      ])} />
      <JsonLd data={{
        ...collectionPageJsonLd({
          path: landing.path,
          name: landing.title,
          description: landing.summaryWithPlaces || landing.description,
          items: structuredItems,
        }),
        // La frase completa, sin el recorte a 160 caracteres de las meta descriptions.
        ...(landing.summaryWithPlaces ? { description: landing.summaryWithPlaces } : {}),
        ...(landing.temporalCoverage ? { temporalCoverage: landing.temporalCoverage } : {}),
      }} />
      {eventList ? <JsonLd data={eventList} /> : null}

      <header className={styles.hero}>
        <div className="shell">
          <SiteBreadcrumb
            items={[
              { label: 'Inicio', href: '/' },
              { label: 'Agenda Cofrade', href: '/agenda-cofrade' },
              { label: PERIOD_LABEL[landing.period] },
            ]}
            tone="dark"
            showAccent={false}
          />
          <h1>{landing.heading}</h1>
          {/* Con actos: la frase ya lleva la fecha; sin actos, la fecha va en el aviso. */}
          {count ? <p>{landing.summary}</p> : null}
        </div>
      </header>

      <AgendaTemporalNav active={landing.period} />

      {landing.related?.length ? (
        <nav className={styles.keyDays} aria-label="Relacionado">
          <div className="shell">
            {landing.related.map((item) => (
              <Link href={item.href} key={item.href}>
                <strong>{item.label}</strong>
                <small>{item.copy}</small>
              </Link>
            ))}
          </div>
        </nav>
      ) : null}

      <AgendaEditorialRoutes landing={landing} />
      <CrewCalls calls={crewCalls} period={landing.period} />

      {count ? (
        <>
          <KeyDays days={landing.keyDays} />
          {count >= FILTERS_FROM && landing.queryPeriod ? <PeriodFilters landing={landing} /> : null}
          <AgendaTemporalEventList landing={landing} />
        </>
      ) : <EmptyPeriod landing={landing} hasCrewCalls={crewCalls.length > 0} />}

      {landing.municipalities.length ? (
        <section className={styles.localGuides} aria-labelledby="agenda-temporal-municipios">
          <div className="shell">
            <header>
              <span>Guías locales</span>
              <h2 id="agenda-temporal-municipios">Municipios con actividad</h2>
              <small className={styles.scrollHint}>Desliza →</small>
            </header>
            <div>
              {landing.municipalities.map((municipality) => (
                <Link href={municipality.href} key={municipality.slug}>
                  <span>{municipality.label}</span><strong>{municipality.count}</strong><small>Guía local →</small>
                </Link>
              ))}
            </div>
          </div>
        </section>
      ) : null}
    </div>
  )
}
