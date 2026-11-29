import 'server-only'

import { unstable_cache } from 'next/cache'
import { createPublicClient } from '@/lib/supabase/public'
import { selectAllRows } from '@/lib/supabase/query-all'

// Colores publicados de todas las hermandades (unas 400 filas), en orden, para
// pintar cada acto de la portada con su identidad. Una sola lectura cacheada una
// hora; el Panel invalida 'home-public' al guardar.
async function loadBrotherhoodColors() {
  const supabase = createPublicClient()
  const result = await selectAllRows(() => supabase
    .from('brotherhood_colors')
    .select('id, brotherhood_entity_id, hex_value, sort_order')
    .eq('status', 'published')
    .order('brotherhood_entity_id')
    .order('sort_order'))
  if (result.error) throw new Error(`No se pudieron consultar los colores de las hermandades: ${result.error.message}`)
  const byId = {}
  for (const row of result.data || []) {
    if (!row.brotherhood_entity_id || !row.hex_value) continue
    ;(byId[row.brotherhood_entity_id] ||= []).push({ hex: row.hex_value, order: Number(row.sort_order || 0) })
  }
  return Object.fromEntries(Object.entries(byId).map(([id, colors]) => [id, colors.sort((a, b) => a.order - b.order).map((color) => color.hex)]))
}

const getCachedBrotherhoodColors = unstable_cache(loadBrotherhoodColors, ['hilo-cofrade-brotherhood-colors-v1'], {
  revalidate: 3600,
  tags: ['home-public'],
})

export async function getBrotherhoodColorsMap() {
  try {
    return new Map(Object.entries(await getCachedBrotherhoodColors()))
  } catch (error) {
    // Sin colores, la portada sigue: cada acto usa el azul de Hilo Cofrade.
    console.error('[Hilo Cofrade] Colores de hermandades no disponibles en la portada', {
      error: error instanceof Error ? error.message : String(error),
    })
    return new Map()
  }
}
