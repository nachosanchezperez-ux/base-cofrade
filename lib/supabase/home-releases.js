import 'server-only'

import { unstable_cache } from 'next/cache'
import { directoryColorMap } from '@/lib/brotherhood-directory-color'
import { homeReleaseCards } from '@/lib/home-dynamic'
import { getPublishedEntityCoverMediaMap } from '@/lib/supabase/entity-media'
import { createPublicClient } from '@/lib/supabase/public'

// Estrenos para la portada (Tarea 2 · fase 2): los últimos publicados en la
// cronología de las Hermandades (heritage_updates), con el color de la
// Hermandad y, si la pieza tiene foto publicada, esa foto. Una consulta por
// tabla, sin N+1; se cachea con las fichas de Hermandad.
const POOL = 30

function rows(result, label) {
  if (result?.error) throw new Error(`${label}: ${result.error.message}`)
  return result?.data || []
}

async function loadHomeReleases() {
  const supabase = createPublicClient()
  const updates = rows(await supabase
    .from('heritage_updates')
    .select('id, brotherhood_entity_id, title, year, target_entity_id, created_at')
    .eq('status', 'published')
    .eq('update_type', 'estreno')
    .order('year', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(POOL), 'No se pudieron consultar los estrenos de la portada')
  if (!updates.length) return []

  const brotherhoodIds = [...new Set(updates.map((row) => row.brotherhood_entity_id).filter(Boolean))]
  const targetIds = [...new Set(updates.map((row) => row.target_entity_id).filter(Boolean))]
  const [entities, profiles, colors, assets, media] = await Promise.all([
    supabase.from('entities').select('id, name, slug').in('id', brotherhoodIds).eq('status', 'published'),
    supabase.from('brotherhoods').select('entity_id, popular_name').in('entity_id', brotherhoodIds),
    supabase.from('brotherhood_colors').select('brotherhood_entity_id, hex_value, color_role, sort_order').in('brotherhood_entity_id', brotherhoodIds),
    targetIds.length
      ? supabase.from('heritage_assets').select('entity_id, public_image_path, public_image_alt').in('entity_id', targetIds)
      : { data: [] },
    // Solo piezas, imágenes y pasos: la portada de la Hermandad no ilustra un estreno.
    getPublishedEntityCoverMediaMap(targetIds).catch(() => new Map()),
  ])
  const entityById = new Map(rows(entities, 'No se pudieron consultar las Hermandades de los estrenos').map((row) => [row.id, row]))
  const popularById = new Map((profiles?.data || []).map((row) => [row.entity_id, row.popular_name]))
  const colorById = directoryColorMap(colors?.error ? [] : colors?.data || [])
  const assetById = new Map((assets?.data || []).map((row) => [row.entity_id, row]))

  return homeReleaseCards(updates.map((row) => {
    const owner = entityById.get(row.brotherhood_entity_id)
    const asset = assetById.get(row.target_entity_id)
    const cover = row.target_entity_id && row.target_entity_id !== row.brotherhood_entity_id ? media.get(row.target_entity_id) : null
    const photo = asset?.public_image_path
      ? { src: asset.public_image_path, alt: asset.public_image_alt || row.title }
      : cover?.path ? { src: cover.path, alt: cover.alt || row.title } : null
    return {
      id: row.id,
      title: row.title,
      year: row.year,
      createdAt: row.created_at,
      brotherhoodName: popularById.get(row.brotherhood_entity_id) || owner?.name || '',
      brotherhoodSlug: owner?.slug || '',
      color: colorById.get(row.brotherhood_entity_id) || '#112339',
      photo,
    }
  }))
}

export const getHomeReleases = unstable_cache(
  () => loadHomeReleases(),
  ['home-releases-v1'],
  { revalidate: 900, tags: ['home-public', 'public-brotherhood-detail'] },
)
