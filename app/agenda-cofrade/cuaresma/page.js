import { connection } from 'next/server'
import AgendaTemporalLanding from '@/components/AgendaTemporalLanding'
import { buildAgendaTemporalLanding, TEMPORAL_AGENDA_PAGES } from '@/lib/agenda-temporal-landing'
import { cuaresmaSeason } from '@/lib/cuaresma-season'
import { socialMetadata } from '@/lib/seo'
import { getAgendaCofrade } from '@/lib/supabase/agenda-cofrade'

export const revalidate = 300

const config = TEMPORAL_AGENDA_PAGES.cuaresma
const path = '/agenda-cofrade/cuaresma'
function madridToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date())
}
function seasonalConfig(today) {
  const year = cuaresmaSeason(today)?.year
  return { title: `Cuaresma ${year} en Sevilla y provincia: calendario de cultos`, heading: `Cuaresma ${year} en Sevilla y su provincia`, description: config.description }
}

export async function generateMetadata() {
  const { title, description } = seasonalConfig(madridToday())
  return { title, description, ...socialMetadata({ title, description, path, images: null }) }
}

export default async function CuaresmaAgendaPage() {
  await connection()
  const data = await getAgendaCofrade()
  const landing = buildAgendaTemporalLanding({ period: 'cuaresma', items: data.items, today: data.today, now: new Date() })
  return <AgendaTemporalLanding landing={{ ...landing, ...seasonalConfig(data.today) }} />
}
