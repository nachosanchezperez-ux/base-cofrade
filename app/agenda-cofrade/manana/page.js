import { connection } from 'next/server'
import AgendaTemporalLanding from '@/components/AgendaTemporalLanding'
import { buildAgendaTemporalLanding, TEMPORAL_AGENDA_PAGES } from '@/lib/agenda-temporal-landing'
import { socialMetadata } from '@/lib/seo'
import { getAgendaCofrade } from '@/lib/supabase/agenda-cofrade'
import { getCrewEventDirectory } from '@/lib/supabase/public-directory-cache'
import { crewCallsForPeriod } from '@/lib/agenda-crew-period'

export const revalidate = 300

const config = TEMPORAL_AGENDA_PAGES.tomorrow

export const metadata = {
  title: config.title,
  description: config.description,
  ...socialMetadata({ title: config.title, description: config.description, path: `/agenda-cofrade/${config.slug}`, images: null }),
}

export default async function TemporalAgendaPage() {
  await connection()
  // Las igualás no bloquean la página: si su calendario falla, se omiten.
  const [agendaData, crewEvents] = await Promise.all([
    getAgendaCofrade(),
    getCrewEventDirectory().catch(() => []),
  ])
  const landing = buildAgendaTemporalLanding({
    period: 'tomorrow',
    items: agendaData.items,
    today: agendaData.today,
    now: new Date(),
  })

  const crewCalls = crewCallsForPeriod(crewEvents, { period: 'tomorrow', today: agendaData.today, now: new Date() })

  return <AgendaTemporalLanding landing={landing} crewCalls={crewCalls} />
}
