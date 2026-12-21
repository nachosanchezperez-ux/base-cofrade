import { NextResponse } from 'next/server'
import { parseEntityKinds, searchContributionEntities } from '@/lib/contributions/entity-search'
import { getPublicEntityDirectory } from '@/lib/supabase/public-directory-cache'

// Buscador de fichas del formulario de Colabora. Lee el directorio público ya
// cacheado (15 min): ninguna tecla consulta la base de datos. Solo fichas
// publicadas y solo los campos necesarios para elegir.
export async function GET(request) {
  const query = String(request.nextUrl.searchParams.get('q') || '').slice(0, 80)
  const kinds = parseEntityKinds(request.nextUrl.searchParams.get('tipos'))
  const headers = { 'X-Robots-Tag': 'noindex, nofollow' }
  if (query.trim().length < 2) {
    return NextResponse.json({ items: [] }, { headers: { ...headers, 'Cache-Control': 'public, max-age=60' } })
  }
  try {
    const items = searchContributionEntities(await getPublicEntityDirectory(), query, { kinds })
    return NextResponse.json({ items }, {
      headers: { ...headers, 'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=3600' },
    })
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo buscar fichas para Colabora', {
      error: error instanceof Error ? error.message : String(error),
    })
    return NextResponse.json({ items: [], unavailable: true }, { status: 503, headers: { ...headers, 'Cache-Control': 'no-store' } })
  }
}
