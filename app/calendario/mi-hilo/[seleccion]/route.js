import { buildAgendaCalendar, icsResponseHeaders, miHiloCalendarItems } from '@/lib/agenda-ics'
import { miHiloCalendarFollows } from '@/lib/agenda-ics-links'
import { getAgendaCofrade } from '@/lib/supabase/agenda-cofrade'

// Calendario de Mi Hilo: webcal://hilocofrade.es/calendario/mi-hilo/h.<a>_b.<c>_l.<d>.ics
// Hermandades, bandas y localidades que se siguen en este móvil (máximo 40 en
// total). Mismos datos en caché que la Agenda: sin consultas nuevas. Las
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

  const { items } = await getAgendaCofrade()
  const body = buildAgendaCalendar({
    name: 'Mi Hilo · Hilo Cofrade',
    description: 'Próximos actos de las hermandades, bandas y localidades que sigues en Hilo Cofrade.',
    items: miHiloCalendarItems(items, follows),
  })
  return new Response(body, { headers: icsResponseHeaders('mi-hilo.ics') })
}
