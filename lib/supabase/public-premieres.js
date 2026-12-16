import 'server-only'
import { unstable_cache } from 'next/cache'
import { createPublicClient } from '@/lib/supabase/public'
import { loadPublicRowsInBatches, loadPublicRowsInPages } from '@/lib/supabase/public-query-batches'
import { buildPremiereDirectory, premiereYears } from '@/lib/music-premieres'

async function loadPremieres() {
  const supabase = createPublicClient()
  const all = (table, columns, modify = (query) => query) => loadPublicRowsInPages(
    (from, to) => modify(supabase.from(table).select(columns)).order('id').range(from, to), table
  )
  const batch = (table, columns, key, values, modify = (query) => query) => loadPublicRowsInBatches(
    values, (ids) => modify(supabase.from(table).select(columns).in(key, ids)), table
  )
  const published = (query) => query.eq('status', 'published')
  const premieres = await all('band_premieres', 'id,band_entity_id,march_entity_id,title,composer_name,premiere_year,premiere_date,venue_text,municipality_text,video_url,description,source_id,status,created_at,updated_at', published)
  const bandIds = premieres.map((row) => row.band_entity_id)
  const marchIds = premieres.map((row) => row.march_entity_id)
  const [bands, marches, municipalities, authors, dedications, sources] = await Promise.all([
    batch('bands', 'entity_id,band_type,municipality_id,logo_path,logo_background_color', 'entity_id', bandIds),
    batch('marches', 'entity_id,work_type', 'entity_id', marchIds),
    all('municipalities', 'id,name,province'),
    batch('march_authors', 'march_entity_id,agent_entity_id,author_role,status', 'march_entity_id', marchIds, published),
    batch('march_dedications', 'march_entity_id,dedicatee_entity_id,dedication_text,status', 'march_entity_id', marchIds, published),
    batch('sources', 'id,name,url', 'id', premieres.map((row) => row.source_id)),
  ])
  const entities = await batch('entities', 'id,name,slug,entity_type,status', 'id', [
    ...bandIds, ...marchIds, ...authors.map((row) => row.agent_entity_id), ...dedications.map((row) => row.dedicatee_entity_id),
  ], published)
  return buildPremiereDirectory({ premieres, entities, bands, marches, municipalities, authors, dedications, sources })
}

export const getPublicPremieres = unstable_cache(loadPremieres, ['public-music-premieres-v2-band-location'], {
  revalidate: 300, tags: ['public-music-premieres'],
})

export async function getPublicPremiereSitemapEntries() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    if (process.env.VERCEL) throw new Error('Falta la configuración pública de Supabase para el sitemap de Estrenos')
    return []
  }
  const items = await getPublicPremieres()
  return premiereYears(items).map((year) => ({
    year, updatedAt: items.filter((item) => item.year === year).map((item) => item.updatedAt).sort().at(-1),
  }))
}
