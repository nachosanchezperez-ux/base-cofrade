import 'server-only'

import { unstable_cache } from 'next/cache'
import { loadBandFormationLinks } from '@/lib/bands/formation-links'
import { PUBLIC_DETAIL_DATA_REVALIDATE } from '@/lib/public-detail-cache'
import { createPublicClient } from '@/lib/supabase/public'

const getCachedBandFormationLinks = unstable_cache(
  (bandId) => loadBandFormationLinks(createPublicClient(), bandId),
  ['hilo-cofrade-public-band-formation-links-v1'],
  { revalidate: PUBLIC_DETAIL_DATA_REVALIDATE, tags: ['public-band-detail'] }
)

export async function getPublicBandFormationLinks(bandId) {
  try {
    return await getCachedBandFormationLinks(bandId)
  } catch (error) {
    console.error('[Hilo Cofrade] Vínculos entre formaciones omitidos temporalmente', {
      bandId,
      error: error instanceof Error ? error.message : String(error),
    })
    return []
  }
}
