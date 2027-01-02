import 'server-only'

import { createPublicClient } from '@/lib/supabase/public'
import { loadPublicRowsInBatches } from '@/lib/supabase/public-query-batches'

async function resolvePublishedBrotherhoodCrest({ entityId = '', slug = '', throwOnError = false } = {}) {
  if (!entityId && !slug) return ''

  try {
    const supabase = createPublicClient()
    let entityQuery = supabase
      .from('entities')
      .select('id')
      .eq('entity_type', 'brotherhood')
      .eq('status', 'published')

    entityQuery = entityId
      ? entityQuery.eq('id', entityId)
      : entityQuery.eq('slug', slug)

    const entityResult = await entityQuery.maybeSingle()

    if (entityResult.error) throw entityResult.error
    if (!entityResult.data) return ''

    const brotherhoodResult = await supabase
      .from('brotherhoods')
      .select('crest_path')
      .eq('entity_id', entityResult.data.id)
      .maybeSingle()

    if (brotherhoodResult.error) throw brotherhoodResult.error
    return brotherhoodResult.data?.crest_path || ''
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo resolver el escudo autoritativo de la Hermandad', {
      entityId,
      slug,
      error: error instanceof Error ? error.message : String(error),
    })
    if (throwOnError) throw error
    return ''
  }
}

export async function getPublishedBrotherhoodCrestPath(entityId, { throwOnError = false } = {}) {
  return resolvePublishedBrotherhoodCrest({ entityId, throwOnError })
}

export async function getPublishedBrotherhoodCrestPathBySlug(slug) {
  return resolvePublishedBrotherhoodCrest({ slug })
}

// Escudos de varias Hermandades en una sola lectura (HC-STABILITY-2027-01).
// Quien llama pasa identificadores de Hermandades ya filtradas como publicadas.
// Uno a uno eran dos consultas por Hermandad: el 31/12/2026, con unas 70 en El
// Hilo se mueve, sumaron la mitad de las lecturas durante el pico de las 13:10.
export async function getPublishedBrotherhoodCrestPathMap(entityIds = []) {
  try {
    const supabase = createPublicClient()
    const rows = await loadPublicRowsInBatches(
      entityIds,
      (ids) => supabase.from('brotherhoods').select('entity_id, crest_path').in('entity_id', ids),
      'No se pudieron consultar los escudos de las Hermandades'
    )
    return new Map(rows.map((row) => [row.entity_id, row.crest_path || '']))
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudieron resolver los escudos de las Hermandades', {
      total: entityIds.length,
      error: error instanceof Error ? error.message : String(error),
    })
    return new Map()
  }
}
