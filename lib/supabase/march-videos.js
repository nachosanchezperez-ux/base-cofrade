import 'server-only'

import { unstable_cache } from 'next/cache'
import { MARCH_VIDEOS } from '@/lib/march-video-registry'
import {
  activeMarchVideoEntry,
  activeMarchVideoKey,
  marchVideoSitemapEntry,
  normalizeYoutubeId,
  resolveMainMarchVideo,
} from '@/lib/march-video'
import { absoluteUrl } from '@/lib/seo'
import { createPublicClient } from '@/lib/supabase/public'

function rows(result, label) {
  if (result.error) throw new Error(`${label}: ${result.error.message}`)
  return result.data || []
}

// Vídeo principal por marcha: la entrada verificada, solo si ese mismo vídeo
// sigue publicado para esa misma marcha. Lo comparten la ficha y el sitemap.
export async function loadMainMarchVideos(supabase, marchIds) {
  const ids = marchIds.filter((id) => activeMarchVideoEntry(id))
  if (!ids.length) return new Map()

  const [recordings, premieres, profiles] = await Promise.all([
    supabase
      .from('march_recordings')
      .select('march_entity_id, band_entity_id, youtube_video_id, external_url')
      .in('march_entity_id', ids)
      .eq('status', 'published'),
    supabase
      .from('band_premieres')
      .select('march_entity_id, band_entity_id, video_url')
      .in('march_entity_id', ids)
      .eq('status', 'published'),
    supabase
      .from('marches')
      .select('entity_id, youtube_video_id')
      .in('entity_id', ids),
  ])
  const candidates = [
    ...rows(recordings, 'No se pudieron cargar las grabaciones con vídeo')
      .map((item) => ({ marchId: item.march_entity_id, bandId: item.band_entity_id, videoId: normalizeYoutubeId(item.youtube_video_id || item.external_url) })),
    ...rows(premieres, 'No se pudieron cargar los estrenos con vídeo')
      .map((item) => ({ marchId: item.march_entity_id, bandId: item.band_entity_id, videoId: normalizeYoutubeId(item.video_url) })),
    ...rows(profiles, 'No se pudieron cargar los vídeos de las Marchas')
      .map((item) => ({ marchId: item.entity_id, bandId: null, videoId: normalizeYoutubeId(item.youtube_video_id) })),
  ]

  return new Map(ids.flatMap((id) => {
    const video = resolveMainMarchVideo(
      activeMarchVideoEntry(id),
      candidates.filter((item) => item.marchId === id && item.videoId)
    )
    return video ? [[id, video]] : []
  }))
}

async function buildMarchVideoSitemapEntries() {
  const supabase = createPublicClient()
  const videos = await loadMainMarchVideos(supabase, MARCH_VIDEOS.map((item) => item.marchId))
  if (!videos.size) return []
  // El slug sale de la base, no del registro: la URL es siempre la canónica.
  const marches = rows(
    await supabase
      .from('entities')
      .select('id, slug')
      .in('id', [...videos.keys()])
      .eq('entity_type', 'march')
      .eq('status', 'published')
      .not('slug', 'is', null)
      .order('slug'),
    'No se pudieron cargar las Marchas del sitemap de vídeo'
  )
  return marches.map((march) => marchVideoSitemapEntry(videos.get(march.id), absoluteUrl(`/marchas/${march.slug}`)))
}

export const getMarchVideoSitemapEntries = unstable_cache(
  buildMarchVideoSitemapEntries,
  ['hilo-cofrade-march-video-sitemap-v1', ...MARCH_VIDEOS.map((item) => activeMarchVideoKey(item.slug))],
  { revalidate: 900, tags: ['seo-sitemap'] }
)
