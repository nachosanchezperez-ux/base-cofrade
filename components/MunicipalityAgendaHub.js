import Image from 'next/image'
import Link from 'next/link'
import AgendaCofradeNav from '@/components/AgendaCofradeNav'
import CalendarSubscribeLinks from '@/components/CalendarSubscribeLinks'
import { localityCalendarPath } from '@/lib/agenda-ics-links'
import ContextAgendaSection from '@/components/ContextAgendaSection'
import DirectoryBreadcrumb from '@/components/DirectoryBreadcrumb'
import JsonLd from '@/components/JsonLd'
import MunicipalityTemporalSpotlight from '@/components/MunicipalityTemporalSpotlight'
import MunicipalityEditorialSpotlight from '@/components/MunicipalityEditorialSpotlight'
import { localityGuideSeo } from '@/lib/locality-seo'
import { absoluteUrl, breadcrumbJsonLd, collectionPageJsonLd, municipalityPlaceJsonLd } from '@/lib/seo'
import styles from './MunicipalityAgendaHub.module.css'
import { pluralWord } from '@/lib/plural'
import { calendarSections } from '@/lib/brotherhood-locality-calendar'
import { buildMunicipalityTemporal } from '@/lib/municipality-temporal'
import { displayName } from '@/lib/brotherhood-directory'

function EntityGroup({ label, singular, items, hrefFor, nameFor, directoryHref = '' }) {
  if (!items.length) return null

  return (
    <section className={styles.entityGroup}>
      <header>
        <div><span>{label}</span><strong>{items.length}</strong></div>
        {directoryHref ? <Link href={directoryHref}>Ver directorio →</Link> : null}
      </header>
      <div className={styles.entityGrid}>
        {items.slice(0, 6).map((item) => (
          <Link href={hrefFor(item)} key={item.id}>
            <small>{singular || label}</small>
            <strong>{nameFor(item)}</strong>
            <span>Ver ficha →</span>
          </Link>
        ))}
      </div>
    </section>
  )
}

function PeriodList({ periods = [] }) {
  return (
    <div className={styles.periods}>
      {periods.map((period) => (
        <section className={styles.period} key={period.key}>
          {period.label ? <h4>{period.label}</h4> : null}
          <ul>
            {period.items.map((item) => (
              <li key={item.id || item.slug}><Link href={`/hermandades/${item.slug}`}>{displayName(item)}</Link></li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

function HeritageCard({ item, kind }) {
  return (
    <Link className={styles.heritageCard} href={item.href}>
      <div className={styles.heritageVisual}>
        {item.coverPath ? (
          <Image
            src={item.coverPath}
            alt={item.coverAlt || item.name}
            fill
            sizes="(max-width: 560px) 34vw, (max-width: 900px) 24vw, 180px"
          />
        ) : <span aria-hidden="true">{kind === 'image' ? 'IMG' : 'PAS'}</span>}
      </div>
      <div>
        <small>{kind === 'image' ? item.type || 'Imagen' : item.type || 'Paso'}</small>
        <strong>{item.name}</strong>
        {item.brotherhoodName ? <span>{item.brotherhoodName}</span> : null}
      </div>
    </Link>
  )
}

export default function MunicipalityAgendaHub({ hub }) {
  const filteredAgendaHref = hub.slug === 'sevilla-capital'
    ? '/agenda-cofrade?territorio=capital#agenda'
    : `/agenda-cofrade?municipio=${hub.slug}#agenda`
  const todayHref = hub.slug === 'sevilla-capital'
    ? '/agenda-cofrade?territorio=capital&periodo=today#agenda'
    : `/agenda-cofrade?municipio=${hub.slug}&periodo=today#agenda`
  const tomorrowHref = hub.slug === 'sevilla-capital'
    ? '/agenda-cofrade?territorio=capital&periodo=tomorrow#agenda'
    : `/agenda-cofrade?municipio=${hub.slug}&periodo=tomorrow#agenda`
  const weekendHref = hub.slug === 'sevilla-capital'
    ? '/agenda-cofrade?territorio=capital&periodo=weekend#agenda'
    : `/agenda-cofrade?municipio=${hub.slug}&periodo=weekend#agenda`

  const brotherhoodDirectoryHref = hub.brotherhoods.length >= 3
    ? `/hermandades/localidad/${hub.brotherhoodDirectorySlug}`
    : ''
  const bandDirectoryHref = hub.bands.length
    ? `/bandas/localidad/${hub.bandDirectorySlug}`
    : ''
  const imageDirectoryHref = hub.imageDirectoryReady
    ? `/imagenes/localidad/${hub.imageDirectorySlug}`
    : ''
  const stepDirectoryHref = hub.stepDirectoryReady
    ? `/pasos/localidad/${hub.stepDirectorySlug}`
    : ''

  const path = `/agenda-cofrade/localidad/${hub.slug}`
  // Recuentos reales (hermandades, bandas, imágenes, pasos y citas próximas).
  const { description } = localityGuideSeo(hub)
  const placeId = `${absoluteUrl(path)}#place`
  const placeJsonLd = municipalityPlaceJsonLd({
    path,
    name: hub.label,
  })
  const structuredItems = [
    ...hub.items.filter((item) => item.href).map((item) => ({ name: item.title, path: item.href })),
    ...hub.brotherhoods.slice(0, 12).map((item) => ({ name: item.nombrePopular || item.nombreOficial, path: `/hermandades/${item.slug}` })),
    ...hub.bands.slice(0, 12).map((item) => ({ name: item.popularName || item.officialName, path: `/bandas/${item.slug}` })),
    ...hub.images.slice(0, 8).map((item) => ({ name: item.name, path: item.href })),
    ...hub.steps.slice(0, 8).map((item) => ({ name: item.name, path: item.href })),
  ]

  // Las igualás tienen su propio bloque (5); aquí solo los calendarios con citas.
  const agendaItems = hub.items.filter((item) => item.calendarKey !== 'crew')
  const crewItems = hub.items.filter((item) => item.calendarKey === 'crew')
  const spotlightHub = { ...hub, temporal: { ...buildMunicipalityTemporal(agendaItems, hub.temporal?.today || ''), closestItems: [] } }
  const concerts = agendaItems.filter((item) => item.category === 'concerts').length
  const concertsHref = hub.slug === 'sevilla-capital'
    ? '/agenda-cofrade?territorio=capital&categoria=concerts#agenda'
    : `/agenda-cofrade?municipio=${hub.slug}&categoria=concerts#agenda`
  const calendarCards = [
    { key: 'agenda', label: 'Agenda Cofrade', count: hub.calendarCounts.agenda, href: filteredAgendaHref, copy: 'Cultos, rosarios, procesiones y conciertos.' },
    { key: 'concerts', label: 'Conciertos', count: concerts, href: concertsHref, copy: 'Conciertos de marchas y música cofrade.' },
    { key: 'glories', label: 'Glorias', count: hub.calendarCounts.glories, href: '/procesiones-de-gloria', copy: 'Salidas de Gloria documentadas.' },
    { key: 'extraordinary', label: 'Extraordinarias', count: hub.calendarCounts.extraordinary, href: '/extraordinarias', copy: 'Traslados y salidas extraordinarias.' },
  ].filter((card) => card.count > 0)

  // Hermandades por calendario: penitencia por día (Semana Santa) y el resto aparte.
  const sections = calendarSections(hub.brotherhoods)
  const holyWeek = sections.find((section) => section.key === 'semana-santa') || null
  const holyWeekCount = holyWeek ? holyWeek.periods.reduce((total, period) => total + period.items.length, 0) : 0
  // Sin repetir: una Hermandad de penitencia que también figura en Glorias se queda arriba.
  const inHolyWeek = new Set((holyWeek?.periods || []).flatMap((period) => period.items.map((item) => item.id || item.slug)))
  const otherSections = sections
    .filter((section) => section.key !== 'semana-santa')
    .map((section) => ({
      ...section,
      periods: section.periods
        .map((period) => ({ ...period, items: period.items.filter((item) => !inHolyWeek.has(item.id || item.slug)) }))
        .filter((period) => period.items.length),
    }))
    .filter((section) => section.periods.length)
  const otherCount = otherSections.reduce((total, section) => total + section.periods.reduce((sum, period) => sum + period.items.length, 0), 0)

  return (
    <div className={styles.page}>
      <JsonLd data={breadcrumbJsonLd([
        { name: 'Inicio', path: '/' },
        { name: 'Agenda Cofrade', path: '/agenda-cofrade' },
        { name: hub.label, path },
      ])} />
      <JsonLd data={placeJsonLd} />
      <JsonLd data={collectionPageJsonLd({
        path,
        name: `Guía cofrade de ${hub.label}`,
        description,
        items: structuredItems,
        about: { '@id': placeId },
        spatialCoverage: { '@id': placeId },
      })} />

      <section className={styles.hero}>
        <div className="shell">
          <DirectoryBreadcrumb showAccent={false} items={[
            { label: 'Agenda Cofrade', href: '/agenda-cofrade' },
            { label: hub.label },
          ]} />
          <span>Cofradías, hermandades y agenda</span>
          <h1>Guía y agenda cofrade de {hub.label}</h1>
          <p>{description}</p>

          <nav className={styles.quickActions} aria-label={`Qué ver en ${hub.label}`}>
            <Link href={todayHref}><small>Ahora</small><strong>Qué ver hoy</strong><span>→</span></Link>
            <Link href={weekendHref}><small>Planifica</small><strong>Este fin de semana</strong><span>→</span></Link>
            <Link href={filteredAgendaHref}><small>Calendario</small><strong>Próximos actos</strong><span>→</span></Link>
          </nav>

          <div className={styles.stats}>
            {[
              [hub.items.length, 'próxima cita', 'próximas citas'],
              [hub.brotherhoods.length, 'Hermandad', 'Hermandades'],
              [hub.bands.length, 'Banda', 'Bandas'],
              [hub.images.length, 'Imagen', 'Imágenes'],
              [hub.steps.length, 'Paso', 'Pasos'],
            ].filter(([count]) => count > 0).map(([count, singular, pluralForm]) => (
              <strong key={pluralForm}><b>{count}</b> {pluralWord(count, singular, pluralForm)}</strong>
            ))}
          </div>
        </div>
      </section>

      <AgendaCofradeNav activeSection="agenda" sticky={false} />

      {/* Resumen de hoy, mañana y fin de semana: solo con citas de la Agenda y sin la
          lista de «próximas», que ya es el bloque siguiente (evita repetirlas). */}
      {agendaItems.length ? <MunicipalityTemporalSpotlight
        hub={spotlightHub}
        todayHref={todayHref}
        tomorrowHref={tomorrowHref}
        weekendHref={weekendHref}
        filteredAgendaHref={filteredAgendaHref}
      /> : null}

      {/* 1 · Próximas citas (sin las igualás, que tienen bloque propio más abajo). */}
      {agendaItems.length ? (
        <ContextAgendaSection
          id="proximas-citas"
          eyebrow={hub.label}
          title={`Próximas citas en ${hub.label}`}
          description={`Qué ver próximamente en ${hub.label}, reuniendo en una cronología común los calendarios públicos de Hilo Cofrade.`}
          items={agendaItems}
          showMunicipality={false}
          maxItems={12}
          links={[{ href: filteredAgendaHref, label: 'Abrir agenda completa filtrada' }]}
        />
      ) : (
        <section className={styles.noAgenda} id="proximas-citas">
          <div className="shell">
            <span>Agenda abierta</span>
            <h2>Próximas citas en {hub.label}</h2>
            {crewItems.length ? (
              <p><strong>Sin cultos ni procesiones publicados por ahora.</strong> Hay {crewItems.length} {pluralWord(crewItems.length, 'convocatoria de cuadrilla', 'convocatorias de cuadrilla')} en <a href="#igualas">Igualás y convocatorias</a>. Cuando se publique una nueva cita documentada aparecerá aquí automáticamente.</p>
            ) : (
              <p><strong>Sin próximas citas publicadas por ahora.</strong> La guía de {hub.label} sigue disponible a través de sus entidades y patrimonio. Cuando se publique una nueva cita documentada aparecerá aquí automáticamente.</p>
            )}
            <Link href={filteredAgendaHref}>Consultar Agenda Cofrade →</Link>
          </div>
        </section>
      )}

      {calendarCards.length ? (
        <section className={styles.calendars} aria-labelledby="guia-ambitos">
          <div className="shell">
            <header className={styles.sectionHeading}>
              <span>Todo conectado</span>
              <h2 id="guia-ambitos">La agenda de {hub.label}, por ámbitos</h2>
              <p>Cada calendario con sus citas en {hub.label}.</p>
            </header>
            <div className={styles.calendarGrid}>
              {calendarCards.map((item) => (
                <Link href={item.href} key={item.key}>
                  <span>{item.label}</span>
                  <strong>{item.count}</strong>
                  <p>{item.copy}</p>
                  <small>Explorar →</small>
                </Link>
              ))}
            </div>
            {(hub.calendarCounts.agenda + hub.calendarCounts.glories + hub.calendarCounts.extraordinary) > 0 ? (
              <CalendarSubscribeLinks
                className={styles.subscribe}
                path={localityCalendarPath(hub.slug)}
                label={hub.label}
                scope="locality"
              />
            ) : null}
          </div>
        </section>
      ) : null}

      {/* 2 · Semana Santa: Hermandades de penitencia por día de salida. */}
      {holyWeek ? (
        <section className={styles.calendarSection} id="semana-santa" aria-labelledby="guia-semana-santa">
          <div className="shell">
            <header className={styles.sectionHeading}>
              <span>Semana Santa</span>
              <h2 id="guia-semana-santa">Semana Santa en {hub.label}</h2>
              <p>{holyWeekCount} {pluralWord(holyWeekCount, 'Hermandad de penitencia', 'Hermandades de penitencia')} por día de salida.</p>
            </header>
            <PeriodList periods={holyWeek.periods} />
            {hub.slug === 'sevilla-capital' || stepDirectoryHref ? (
              <nav className={styles.sectionLinks} aria-label={`Semana Santa en ${hub.label}`}>
                {hub.slug === 'sevilla-capital' ? <Link href="/semana-santa-sevilla-2027">Programa de mano de la Semana Santa 2027 →</Link> : null}
                {stepDirectoryHref ? <Link href={stepDirectoryHref}>Pasos de {hub.label} →</Link> : null}
              </nav>
            ) : null}
          </div>
        </section>
      ) : null}

      {/* 3 · Hermandades: Glorias y otras corporaciones (las de penitencia ya van arriba). */}
      {otherSections.length ? (
        <section className={styles.calendarSection} id="hermandades" aria-labelledby="guia-hermandades">
          <div className="shell">
            <header className={styles.sectionHeading}>
              <span>Hermandades</span>
              <h2 id="guia-hermandades">{holyWeek ? `Glorias y otras Hermandades de ${hub.label}` : `Hermandades de ${hub.label}`}</h2>
              <p>{otherCount} {pluralWord(otherCount, 'corporación', 'corporaciones')}{holyWeek ? ' además de las de Semana Santa' : ''}.</p>
            </header>
            {otherSections.map((section) => (
              <div className={styles.calendarBlock} key={section.key}>
                {otherSections.length > 1 || holyWeek ? <h3>{section.label}</h3> : null}
                <PeriodList periods={section.periods} />
              </div>
            ))}
            {brotherhoodDirectoryHref ? <nav className={styles.sectionLinks} aria-label={`Hermandades de ${hub.label}`}><Link href={brotherhoodDirectoryHref}>Directorio de Hermandades de {hub.label} →</Link></nav> : null}
          </div>
        </section>
      ) : brotherhoodDirectoryHref && holyWeek ? (
        <nav className={`shell ${styles.sectionLinks}`} aria-label={`Hermandades de ${hub.label}`}><Link href={brotherhoodDirectoryHref}>Directorio de Hermandades de {hub.label} →</Link></nav>
      ) : null}

      {/* 4 · Bandas de música. */}
      {hub.bands.length ? (
        <section className={styles.entities} id="bandas" aria-labelledby="guia-bandas">
          <div className="shell">
            <header className={styles.sectionHeading}>
              <span>Música</span>
              <h2 id="guia-bandas">Bandas de {hub.label}</h2>
              <p>Formaciones con sede en {hub.label}, con su ficha, repertorio y acompañamientos.</p>
            </header>
            <div className={`${styles.entityGroups} ${styles.singleGroup}`}>
              <EntityGroup
                label="Bandas"
                singular="Banda"
                items={hub.bands}
                hrefFor={(item) => `/bandas/${item.slug}`}
                nameFor={(item) => item.popularName || item.officialName}
                directoryHref={bandDirectoryHref}
              />
            </div>
          </div>
        </section>
      ) : null}

      {/* 5 · Igualás y convocatorias de cuadrilla. */}
      <ContextAgendaSection
        id="igualas"
        eyebrow="Cuadrillas"
        title={`Igualás y convocatorias en ${hub.label}`}
        description={`Igualás, ensayos y convocatorias de cuadrilla publicadas en ${hub.label}.`}
        items={crewItems}
        showMunicipality={false}
        maxItems={8}
        links={[{ href: '/igualas-y-ensayos', label: 'Calendario de igualás y ensayos' }]}
      />

      {/* 6 · Información editorial del municipio (solo en las guías del piloto). */}
      <MunicipalityEditorialSpotlight slug={hub.slug} label={hub.label} />

      {(hub.images.length || hub.steps.length) ? (
        <section className={styles.heritage}>
          <div className="shell">
            <header className={styles.sectionHeading}>
              <span>Patrimonio cofrade</span>
              <h2>Imágenes y Pasos de {hub.label}</h2>
              <p>La guía territorial continúa por el patrimonio documentado, enlazando titulares, pasos procesionales, Hermandades y autorías.</p>
            </header>

            <div className={styles.heritageGroups}>
              {hub.images.length ? (
                <section>
                  <div className={styles.groupTitle}>
                    <div><span>Imágenes</span><strong>{hub.images.length}</strong></div>
                    {imageDirectoryHref ? <Link href={imageDirectoryHref}>Ver todas →</Link> : <Link href="/imagenes">Explorar Imágenes →</Link>}
                  </div>
                  <div className={styles.heritageGrid}>
                    {hub.images.slice(0, 4).map((item) => <HeritageCard item={item} kind="image" key={item.id} />)}
                  </div>
                </section>
              ) : null}

              {hub.steps.length ? (
                <section>
                  <div className={styles.groupTitle}>
                    <div><span>Pasos</span><strong>{hub.steps.length}</strong></div>
                    {stepDirectoryHref ? <Link href={stepDirectoryHref}>Ver todos →</Link> : <Link href="/pasos">Explorar Pasos →</Link>}
                  </div>
                  <div className={styles.heritageGrid}>
                    {hub.steps.slice(0, 4).map((item) => <HeritageCard item={item} kind="step" key={item.id} />)}
                  </div>
                </section>
              ) : null}
            </div>
          </div>
        </section>
      ) : null}

      <section className={styles.footerLinks}>
        <div className="shell">
          <span>Seguir explorando {hub.label}</span>
          <nav>
            <Link href={filteredAgendaHref}>Agenda completa</Link>
            {brotherhoodDirectoryHref ? <Link href={brotherhoodDirectoryHref}>Hermandades</Link> : null}
            {bandDirectoryHref ? <Link href={bandDirectoryHref}>Bandas</Link> : null}
            {imageDirectoryHref ? <Link href={imageDirectoryHref}>Imágenes</Link> : null}
            {stepDirectoryHref ? <Link href={stepDirectoryHref}>Pasos</Link> : null}
          </nav>
        </div>
      </section>
    </div>
  )
}
