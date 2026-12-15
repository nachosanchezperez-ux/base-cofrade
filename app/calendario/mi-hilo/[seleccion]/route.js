import { buildAgendaCalendar, icsResponseHeaders, miHiloCalendarItems } from '@/lib/agenda-ics'
import { miHiloCalendarFollows } from '@/lib/agenda-ics-links'
import { getAgendaCofrade } from '@/lib/supabase/agenda-cofrade'
import { getCrewEventDirectory } from '@/lib/supabase/public-directory-cache'

// Calendario de Mi Hilo: webcal://hilocofrade.es/calendario/mi-hilo/h.<a>_b.<c>_l.<d>.ics
// Hermandades, bandas y localidades que se siguen en este móvil (máximo 40 en
// total), con sus actos y sus igualás y ensayos, como la agenda de Mi Hilo.
// Mismos datos en caché que la Agenda y las Igualás: sin consultas nuevas. Las
// entidades que no existan simplemente no coinciden con ningún acto.
// No se indexa ni entra en el sitemap (robots: /calendario/).
export const revalidate = 900

export async function GET(_request, { params }) {
  const { seleccion } = await params
  const follows = miHiloCalendarFollows(seleccion)
  const total = follows.brotherhoods.length + follows.bands.length + follows.municipalities.length

  if (!total) {
    return new Response('Selección no válida', { status: 404, headers: { 'X-Robots-Tag': 'noindex, nofollow' } })
  }

  const [{ items }, crewEvents] = await Promise.all([
    getAgendaCofrade(),
    // Sin Igualás temporalmente, el calendario sigue con los actos de la Agenda.
    getCrewEventDirectory().catch((error) => {
      console.error('[Hilo Cofrade] Calendario de Mi Hilo sin igualás temporalmente', { error: error instanceof Error ? error.message : String(error) })
      return []
    }),
  ])
  const body = buildAgendaCalendar({
    name: 'Mi Hilo · Hilo Cofrade',
    description: 'Próximos actos, igualás y ensayos de las hermandades, bandas y localidades que sigues en Hilo Cofrade.',
    items: miHiloCalendarItems(items, follows, crewEvents),
  })
  return new Response(body, { headers: icsResponseHeaders('mi-hilo.ics') })
}
