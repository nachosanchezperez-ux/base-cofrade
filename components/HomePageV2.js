import HomeFeaturedOuting from '@/components/HomeFeaturedOuting'
import HomeHero from '@/components/HomeHero'
import Link from 'next/link'
import { esperanzaWindow, ESPERANZA_ROUTE_PATH } from '@/lib/esperanza-route'
import seasonalStyles from './HomeInmaculada.module.css'
import HomeInmaculada from '@/components/HomeInmaculada'
import HomeAgendaNow from '@/components/HomeAgendaNow'
import HomeCrewCalls from '@/components/HomeCrewCalls'
import HomeAgendaTypes from '@/components/HomeAgendaTypes'
import { withoutHighlightedOutings } from '@/lib/home-agenda-types'
import HomeDiscover from '@/components/HomeDiscover'
import HomeUpdatesLink from '@/components/HomeUpdatesLink'
import HomeTodayV2 from '@/components/HomeTodayV2'
import HomeMarchOfDay from '@/components/HomeMarchOfDay'
import HomeRecentUploads from '@/components/HomeRecentUploads'
import HomeSeason2027 from '@/components/HomeSeason2027'
import HomeMusicChanges from '@/components/HomeMusicChanges'
import HomeReleases from '@/components/HomeReleases'
import { buildHomeArchiveFigures } from '@/lib/home-archive'
import { buildHomeAgendaNow, homeLiveFocus, selectHomeFeaturedOuting } from '@/lib/home-agenda-now'
import styles from '@/app/home.module.css'
import liveStyles from './HomeExtraordinaryLive.module.css'
import polishStyles from './HomeResponsivePolish.module.css'

// Portada dinámica (Tarea 2 · fase 2, 07/12/2026). Lo de consulta diaria,
// primero y con más peso; lo de fondo, después y más compacto:
//   1. Cabecera y buscador
//   2. Hoy (Agenda: Ahora · Hoy · Mañana · Fin de semana)
//   3. Destacados del Panel / procesión en curso, solo si los hay
//   4. Próximos actos (salidas, besamanos, rosarios, conciertos)
//   5. Igualás y ensayos
//   6. Especial de temporada (Inmaculada), si toca
//   7. Cambios musicales 2027 · 8. Estrenos
//   9. Semana Santa 2027 (reloj y cifras) · Novedades · Marcha del día · Descubre
export default function HomePageV2({
  today,
  todayContent,
  upcomingAgenda = [],
  homeTemporal = null,
  featuredBriefing,
  editorialFeaturedOutingId = '',
  editorialHighlights = [],
  discoveryThreads,
  exploreStats,
  news = [],
  crewCalls = null,
  pulse = [],
  inmaculada = null,
  agendaTypes = null,
  musicChanges = [],
  musicChangesTotal = 0,
  releases = [],
}) {
  // La procesión en curso con su horario y bandas, salvo que ya figure entre los
  // destacados del Panel (selectHomeFeaturedOuting evita la repetición).
  const live = selectHomeFeaturedOuting({ upcomingAgenda, editorialFeaturedOutingId, editorialHighlights })
  // Un solo foco (#1253): la salida en curso se muestra dentro de la Agenda, como
  // su cita principal, con el siguiente horario, las bandas y la guía. El bloque
  // aparte solo queda si la Agenda no la encuentra (red de seguridad) o para los
  // destacados elegidos en el Panel.
  const liveFocus = live?.isLive ? homeLiveFocus({ outing: live.outing, briefing: featuredBriefing }) : null
  const agendaNow = buildHomeAgendaNow(homeTemporal, { liveFocus })
  const liveInAgenda = Boolean(liveFocus && agendaNow?.liveFocusMatched)
  const highlights = [
    ...(live && featuredBriefing && !liveInAgenda ? [{ outing: live.outing, briefing: featuredBriefing, isLive: live.isLive }] : []),
    ...editorialHighlights,
  ]

  const dateKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date())
  const esperanzaVisible = esperanzaWindow(dateKey)?.homeVisible
  return (
    <div className={styles.home}>
      <HomeHero pulse={pulse} archive={buildHomeArchiveFigures(exploreStats)} showSeason={false} />

      {agendaNow ? <HomeAgendaNow agenda={agendaNow} /> : null}

      {highlights.length ? (
        <section
          className={`${styles.section} ${styles.featuredExtraordinary} ${polishStyles.extraordinarySection}`}
          id="extraordinarias"
          aria-labelledby="destacados-title"
        >
          <div className="shell">
            <header className={styles.upcomingAgendaHead}>
              <h2 id="destacados-title">{live?.isLive && !liveInAgenda && !editorialHighlights.length ? 'Procesión en curso' : 'Destacados'}</h2>
            </header>
            <div className={liveStyles.editorialHighlights}>
              {highlights.map(({ outing, briefing, followUps }) => (
                <HomeFeaturedOuting key={outing.id} featuredOuting={outing} featuredBriefing={briefing} followUps={followUps} />
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {/* Portada v2 (29/11/2026): salidas, besamanos, rosarios y conciertos, cada uno con su forma. */}
      <HomeAgendaTypes types={withoutHighlightedOutings(agendaTypes, new Set(highlights.map((item) => item.outing?.id).filter(Boolean)))} />

      <HomeCrewCalls calls={crewCalls} />

      {/* Destacado de la Inmaculada (02/12/2026): del 25 de noviembre al 13 de diciembre. */}
      <HomeInmaculada data={inmaculada} />
      {esperanzaVisible ? (
        <section className={seasonalStyles.section} aria-labelledby="esperanza-title">
          <div className="shell">
            <div className={seasonalStyles.card}>
              <div className={seasonalStyles.intro}>
                <p className={seasonalStyles.eyebrow}>Festividad de la Expectación</p>
                <div className={seasonalStyles.titleRow}>
                  <span className={seasonalStyles.feast} aria-hidden="true"><b>18</b>DIC</span>
                  <div><h2 id="esperanza-title" className={seasonalStyles.title}>Besamanos de la Esperanza</h2><p>Las Esperanzas, La O y el Sol · Horarios y ruta de visitas</p></div>
                </div>
                <div className={seasonalStyles.actions}><Link className={seasonalStyles.primary} href={ESPERANZA_ROUTE_PATH}>Ver especial y preparar mi ruta →</Link></div>
              </div>
            </div>
          </div>
        </section>
      ) : null}

      <HomeMusicChanges changes={musicChanges} total={musicChangesTotal} />

      <HomeReleases releases={releases} />

      <HomeSeason2027 pulse={pulse} />

      <HomeUpdatesLink news={news}>
        <HomeRecentUploads threads={discoveryThreads} />
      </HomeUpdatesLink>

      {/* Portada v2 (paso 5): la marcha del día, protagonista y con bloque propio. */}
      <HomeMarchOfDay march={todayContent?.march} />

      <HomeDiscover stats={exploreStats}>
        <HomeTodayV2 today={today} content={todayContent ? { ...todayContent, march: null } : todayContent} embedded />
      </HomeDiscover>
    </div>
  )
}
