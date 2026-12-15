import { connection } from 'next/server'
import MiHilo from '@/components/MiHilo'
import { buildMiHiloAgenda, miHiloSuggestions } from '@/lib/mi-hilo'
import { getAgendaCofrade } from '@/lib/supabase/agenda-cofrade'
import { PLATFORM_UPDATES_EXTENDED_LIMIT } from '@/lib/platform-updates'
import { getPublicPlatformUpdates } from '@/lib/supabase/platform-updates'
import { getCrewEventDirectory } from '@/lib/supabase/public-directory-cache'

// Mi Hilo (HC-RECURRENCIA-365-01): el espacio personal sin registro. La página es
// la misma para todos y reutiliza las lecturas en caché de la Agenda (5 min), las
// Igualás (5 min) y las Novedades (1 min): ninguna consulta nueva a Supabase. Como
// Hoy, Mañana y las guías municipales, se compone en cada petición (connection())
// para que «hoy» sea siempre hoy. El navegador la cruza con lo que el usuario
// sigue en este móvil (localStorage).
// No se indexa: no tiene contenido propio para Google y depende de cada móvil.

export const metadata = {
  title: 'Mi Hilo',
  description: 'Las hermandades, bandas y localidades que sigues en Hilo Cofrade, con sus próximas citas y novedades. Sin registro: se guarda en tu móvil.',
  alternates: { canonical: '/mi-hilo' },
  robots: { index: false, follow: true },
}

export default async function MiHiloPage() {
  await connection()
  const [agenda, crewEvents, updates] = await Promise.all([
    getAgendaCofrade(),
    // Una fuente secundaria caída no deja la página sin agenda.
    getCrewEventDirectory().catch((error) => {
      console.error('[Hilo Cofrade] Mi Hilo sin igualás temporalmente', { error: error instanceof Error ? error.message : String(error) })
      return []
    }),
    // 40 avisos (la campana muestra 10): más margen para cruzar con lo seguido.
    getPublicPlatformUpdates(PLATFORM_UPDATES_EXTENDED_LIMIT).catch((error) => {
      console.error('[Hilo Cofrade] Mi Hilo sin novedades temporalmente', { error: error instanceof Error ? error.message : String(error) })
      return []
    }),
  ])
  const entries = buildMiHiloAgenda({ agendaItems: agenda.items, crewEvents, today: agenda.today })
  const suggestions = miHiloSuggestions(entries, { today: agenda.today })

  // Solo lo que pinta o cruza el navegador.
  const slimUpdates = updates.map((update) => ({
    id: update.id,
    title: update.title,
    summary: update.summary,
    label: update.categoryLabel || update.label,
    href: update.href,
    dateLabel: update.dateLabel,
    ...(update.follow ? { follow: update.follow } : {}),
  }))

  return <MiHilo entries={entries} updates={slimUpdates} suggestions={suggestions} />
}
