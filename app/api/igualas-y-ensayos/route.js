import { connection } from 'next/server'
import { compactCrewEventForClient } from '@/lib/crew-event-client'
import { getCrewEventDirectoryWithPhotos } from '@/lib/supabase/public-directory-cache'

// Todas las convocatorias de /igualas-y-ensayos (HC-MOBILE-AGENDA-01). La página
// trae solo lo que se ve al abrirla; el navegador pide esto cuando el usuario
// filtra, abre un mes, pasa al histórico o llega con un enlace a una
// convocatoria que no venía en la primera carga. Misma caché de datos que la
// página (etiqueta public-crew-events): el Panel la refresca al guardar.
export async function GET() {
  await connection()
  try {
    const events = await getCrewEventDirectoryWithPhotos()
    return Response.json({ events: events.map(compactCrewEventForClient) }, {
      headers: {
        'Cache-Control': 'public, max-age=0, s-maxage=60, stale-while-revalidate=60',
        'X-Robots-Tag': 'noindex, nofollow',
      },
    })
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudieron servir las igualás', {
      error: error instanceof Error ? error.message : String(error),
    })
    return Response.json({ events: [] }, { status: 503, headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } })
  }
}
