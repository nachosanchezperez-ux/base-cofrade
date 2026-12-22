import Link from 'next/link'
import { connection } from 'next/server'
import { defaultAgendaPeriod } from '@/lib/agenda-day-board'
import AgendaCofradeDirectoryV4 from '@/components/AgendaCofradeDirectoryV4'
import AgendaCofradeNav from '@/components/AgendaCofradeNav'
import AgendaTemporalNav from '@/components/AgendaTemporalNav'
import SiteBreadcrumb from '@/components/SiteBreadcrumb'
import JsonLd from '@/components/JsonLd'
import { agendaEventListJsonLd } from '@/lib/agenda-event-jsonld'
import { contributionReadiness } from '@/lib/contributions/security'
import { absoluteUrl, breadcrumbJsonLd, collectionPageJsonLd, filteredViewRobots, pageTitle, seoDescription } from '@/lib/seo'
import { agendaSeoCopy, madridYear } from '@/lib/seo-calendar'
import { getAgendaCofrade } from '@/lib/supabase/agenda-cofrade'
import { getIndexableBrotherhoodDirectory } from '@/lib/supabase/indexable-brotherhood-directory'
import { agendaTypeLinks, buildTerritorialNavigation } from '@/lib/territorial-navigation'
import { cuaresmaSeason } from '@/lib/cuaresma-season'
import TerritorialExplorer from '@/components/TerritorialExplorer'
import { agendaInitialStateFromParams } from '@/lib/agenda-cofrade-url-state'
import { isAgendaItemOver } from '@/lib/agenda-clock'
import styles from './agenda-cofrade.module.css'
import v4Styles from './agenda-cofrade-v4.module.css'

export async function generateMetadata({ searchParams } = {}) {
  const params = await searchParams
  const { title, description } = agendaSeoCopy(madridYear())
  const robots = filteredViewRobots(params, ['categoria', 'periodo', 'territorio', 'municipio'])
  return {
    title,
    description,
    alternates: { canonical: '/agenda-cofrade' },
    openGraph: { title: pageTitle(title), description, url: '/agenda-cofrade' },
    twitter: { card: 'summary_large_image', title: pageTitle(title), description },
    ...(robots ? { robots } : {}),
  }
}

function compactAgendaItem(item) {
  return {
    // Identificadores para el lápiz del tablero del día (HC-AGENDA-LAPIZ-02):
    // convocatoria, culto y Hermandad. No se pintan; solo los usa el editor.
    id: item.id,
    cultId: item.cultId || '',
    brotherhoodId: item.brotherhoodId || '',
    crestPath: item.crestPath || '',
    key: item.key,
    date: item.date,
    endDate: item.endDate,
    dateInfo: item.dateInfo,
    startTime: item.startTime,
    endTime: item.endTime,
    timeText: item.timeText,
    daySchedules: item.daySchedules,
    title: item.title,
    summary: item.summary,
    routeText: item.routeText,
    schedule: item.schedule,
    music: item.music,
    relations: item.relations,
    category: item.category,
    categoryLabel: item.categoryLabel,
    categoryHref: item.categoryHref,
    isExtraordinary: item.isExtraordinary,
    eventStatus: item.eventStatus,
    scheduleChange: item.scheduleChange,
    isPostponed: item.isPostponed,
    isUpcoming: item.isUpcoming,
    isCancelled: item.isCancelled,
    monthKey: item.monthKey,
    monthLabel: item.monthLabel,
    municipality: item.municipality,
    scope: item.scope,
    municipalityHref: item.municipalityHref,
    organizer: item.organizer,
    organizerHref: item.organizerHref,
    place: item.place,
    href: item.href,
    actionLabel: item.actionLabel,
    imagePath: item.imagePath,
    imageFallbackPath: item.imageFallbackPath,
    imageKind: item.imageKind,
    imageAlt: item.imageAlt,
    // Crédito de la foto (acto o titular); el escudo no lleva.
    imageCredit: item.photo?.credit || '',
    // Origen de la foto (acto o titular): decide el lápiz de la imagen (HC-AGENDA-LAPIZ-01).
    imageSource: item.photo?.source || '',
    relatedBrotherhoodHref: item.relatedBrotherhoodHref,
    relatedBrotherhoodName: item.relatedBrotherhoodName,
    repertoireText: item.repertoireText,
    programs: (item.programs || []).map((program) => ({
      id: program.id,
      title: program.title,
      programKind: program.programKind,
      bandEntityId: program.bandEntityId,
      bandName: program.bandName,
      bandHref: program.bandHref,
      notes: program.notes,
      entries: (program.entries || []).map((entry) => ({
        id: entry.id,
        order: entry.order,
        title: entry.title,
        author: entry.author,
        premiereLabel: entry.premiereLabel,
        notes: entry.notes,
        marchEntityId: entry.marchEntityId,
        href: entry.href,
      })),
    })),
    bands: (item.bands || []).map((band) => ({
      id: band.id,
      name: band.name,
      href: band.href,
    })),
  }
}

export default async function AgendaCofradePage({ searchParams } = {}) {
  // La disponibilidad de Supabase no debe bloquear la compilación de la web.
  // La caché de datos se mantiene en getAgendaCofrade, también en esta ruta dinámica.
  await connection()
  const { title, description } = agendaSeoCopy(madridYear())
  const agendaData = await getAgendaCofrade()
  // Las Hermandades indexables (lectura cacheada) dicen qué guías municipales son
  // permanentes. Si falla, la Agenda se pinta igual, con las localidades de sus actos.
  const brotherhoods = await getIndexableBrotherhoodDirectory().catch((error) => {
    console.error('[Hilo Cofrade] Guías municipales omitidas temporalmente en la Agenda', error)
    return []
  })
  const { items, today } = agendaData
  const now = new Date()
  const nowIso = now.toISOString()
  // «Solo lo que está por venir»: fuera también lo de hoy que ya terminó.
  const upcoming = items.filter((item) => item.isUpcoming && !item.isCancelled && !isAgendaItemOver(item, now))
  const interactiveItems = upcoming.map(compactAgendaItem)
  const eventList = agendaEventListJsonLd(upcoming, { name: 'Próximos actos cofrades en Sevilla y su provincia', url: absoluteUrl('/agenda-cofrade'), limit: 30 })
  // La página ya se genera en cada petición (connection()): los filtros de la URL se
  // leen aquí. Antes se leían en el navegador dentro de un Suspense cuya reserva
  // repetía el listado completo, que viajaba dos veces en el HTML (~310 KB, 15/10/2026).
  const params = (await searchParams) || {}
  const { stateKey, ...initialState } = agendaInitialStateFromParams((name) => params[name])
  // Sin ?periodo, hoy; de noche, cuando ya no queda nada, el siguiente día con
  // actos (HC-AGENDA-DIA-02). El navegador recibe ese mismo valor por defecto.
  const defaultPeriod = defaultAgendaPeriod(upcoming, today)
  if (!params.periodo) initialState.initialPeriod = defaultPeriod
  const places = buildTerritorialNavigation({ agendaItems: items, brotherhoods, today, now })

  return (
    <div className={styles.page}>
      <JsonLd data={breadcrumbJsonLd([{ name: 'Inicio', path: '/' }, { name: 'Agenda Cofrade', path: '/agenda-cofrade' }])} />
      <JsonLd data={collectionPageJsonLd({ path: '/agenda-cofrade', name: pageTitle(title), description, items: upcoming.filter((item) => item.href).map((item) => ({ name: item.title, path: item.href })) })} />
      {/* Los próximos actos como eventos (#agenda-google). */}
      {eventList ? <JsonLd data={eventList} /> : null}

      {/* Migas y entrada siguen en el documento sin verse; el H1 va visible,
          pequeño, sobre la cabecera azul (HC-AGENDA-DIA-02, HC-AGENDA-DIA-05). */}
      <header className={`${styles.hero} ${v4Styles.heroQuiet}`}>
        <div className="shell">
          <SiteBreadcrumb
            items={[
              { label: 'Inicio', href: '/' },
              { label: 'Agenda Cofrade' },
            ]}
            tone="dark"
            showAccent={false}
          />
          <div className={styles.heroCopy}><span className={styles.eyebrow}>Qué ver · Qué sale · Dónde ir</span><p>Elige tu día. Encuentra tu próxima cita en Sevilla y su provincia.</p></div>
        </div>
      </header>

      <div className={v4Styles.desktopNavigation}>
      <AgendaCofradeNav />
      </div>

      <div className={`shell ${styles.content} ${v4Styles.contentV4}`}>
        {/* H1 visible y discreto sobre la cabecera azul (HC-AGENDA-DIA-05). */}
        <div className={v4Styles.pageTitle}><h1>Agenda Cofrade de Sevilla y provincia</h1></div>
        <AgendaCofradeDirectoryV4 key={stateKey} items={interactiveItems} today={today} initialNowIso={nowIso} defaultPeriod={defaultPeriod} {...initialState} />
        {/* Los accesos por fecha van tras la agenda: arriba ya están el día y la semana (HC-AGENDA-DIA-03). */}
        <div className={v4Styles.dateLinks}><AgendaTemporalNav /></div>
        <TerritorialExplorer places={places} types={agendaTypeLinks(cuaresmaSeason(today)?.year)} />
        <section className={styles.relatedCalendar} aria-labelledby="calendar-cuadrillas"><div><span>Calendario especializado</span><h2 id="calendar-cuadrillas">Igualás y ensayos</h2><p>Las convocatorias de cuadrillas quedan en un espacio propio, conectado con sus Hermandades y separado de la agenda de interés general.</p></div><Link href="/igualas-y-ensayos">Ver próximas convocatorias <span>→</span></Link></section>
        <nav className={styles.relatedLinks} aria-label="Explorar contenidos relacionados"><span>Seguir explorando</span><Link href="/hermandades">Hermandades</Link><Link href="/bandas">Bandas</Link><Link href="/procesiones-de-gloria">Calendario de Glorias</Link><Link href="/extraordinarias">Calendario de extraordinarias</Link>{contributionReadiness().enabled ? <Link href="/colabora/acto">¿Falta un acto? Envíalo</Link> : null}</nav>
        <section className={styles.seoCopy} aria-labelledby="agenda-sevilla"><span>Agenda actualizada</span><h2 id="agenda-sevilla">Qué ver hoy y este fin de semana en la Sevilla cofrade</h2><p>{seoDescription('Hilo Cofrade reúne únicamente los próximos actos públicos de Sevilla capital y sus municipios en una cronología común. Procesiones, romerías, traslados, rosarios, besamanos, besapiés y conciertos permanecen conectados con sus calendarios, Bandas y Hermandades.')}</p></section>
      </div>
    </div>
  )
}
