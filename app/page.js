import { connection } from 'next/server'
import HomePageV2 from '@/components/HomePageV2'
import { DEFAULT_DESCRIPTION, HOME_TITLE } from '@/lib/seo'
import { getHomeSnapshot } from '@/lib/supabase/home-snapshot'
import { getHomeReleases } from '@/lib/supabase/home-releases'
import { getPublicMusicChanges2027 } from '@/lib/supabase/public-directory-cache'
import { latestMusicChanges } from '@/lib/home-dynamic'

export const revalidate = 60

export const metadata = {
  alternates: { canonical: '/' },
  openGraph: { title: HOME_TITLE, description: DEFAULT_DESCRIPTION, url: '/' },
  twitter: { title: HOME_TITLE, description: DEFAULT_DESCRIPTION },
}

function getTodayLabel() {
  const formatter = new Intl.DateTimeFormat('es-ES', {
    timeZone: 'Europe/Madrid',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
  const parts = formatter.formatToParts(new Date())
  const value = (type) => parts.find((part) => part.type === type)?.value || ''
  const weekday = value('weekday')
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} · ${value('day')} de ${value('month')} de ${value('year')}`
}

export default async function HomePage() {
  await connection()
  const today = getTodayLabel()
  // Portada dinámica: cambios musicales y estrenos, en paralelo con el resto y
  // con sus propias cachés. Si fallan, la portada omite ese bloque.
  const [snapshot, allMusicChanges, releases] = await Promise.all([
    getHomeSnapshot(),
    getPublicMusicChanges2027().catch(() => []),
    getHomeReleases().catch((error) => {
      console.error('[Hilo Cofrade] Estrenos omitidos de la portada', { error: error instanceof Error ? error.message : String(error) })
      return []
    }),
  ])
  const {
    todayContent,
    upcomingAgenda,
    homeTemporal,
    featuredBriefing,
    editorialFeaturedOutingId,
    editorialHighlights,
    discoveryThreads,
    exploreStats,
    news,
    crewCalls,
    pulse,
    inmaculada,
    agendaTypes,
  } = snapshot

  return (
    <HomePageV2
      today={today}
      todayContent={todayContent}
      upcomingAgenda={upcomingAgenda}
      homeTemporal={homeTemporal}
      featuredBriefing={featuredBriefing}
      editorialFeaturedOutingId={editorialFeaturedOutingId}
      editorialHighlights={editorialHighlights}
      discoveryThreads={discoveryThreads}
      exploreStats={exploreStats}
      news={news}
      crewCalls={crewCalls}
      pulse={pulse}
      inmaculada={inmaculada}
      agendaTypes={agendaTypes}
      musicChanges={latestMusicChanges(allMusicChanges)}
      musicChangesTotal={allMusicChanges.length}
      releases={releases}
    />
  )
}
