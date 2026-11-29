import { connection } from 'next/server'
import AgendaTemporalLanding from '@/components/AgendaTemporalLanding'
import { buildAgendaTemporalLanding, TEMPORAL_AGENDA_PAGES } from '@/lib/agenda-temporal-landing'
import { socialMetadata } from '@/lib/seo'
import { getAgendaCofrade } from '@/lib/supabase/agenda-cofrade'

// Página por tipo de acto (29/11/2026): permanente e indexable, sin URL por
// acto. Lee la Agenda ya cacheada (sin consultas nuevas).
export const revalidate = 300

const config = TEMPORAL_AGENDA_PAGES.rosaries

export const metadata = {
  title: config.title,
  description: config.description,
  ...socialMetadata({ title: config.title, description: config.description, path: `/agenda-cofrade/${config.slug}`, images: null }),
}

export default async function RosariesAgendaPage() {
  await connection()
  const agendaData = await getAgendaCofrade()
  const landing = buildAgendaTemporalLanding({
    period: 'rosaries',
    items: agendaData.items,
    today: agendaData.today,
    now: new Date(),
  })

  return <AgendaTemporalLanding landing={landing} />
}
