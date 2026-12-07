import 'server-only'

// HC-PUBLISH-AUTO-01 · Invalidación conectada.
//
// Un solo punto para que un cambio editorial llegue a todas las secciones
// públicas que lo muestran: toma de la matriz de propagación las cachés y rutas
// de cada tipo y las invalida. No consulta la base de datos ni copia datos:
// cada sección vuelve a leer el registro canónico en su siguiente visita.

import { revalidatePath, revalidateTag } from 'next/cache'
import { kindsForRecords, revalidationPlan, tagProfile } from '@/lib/publication/propagation-matrix'

/**
 * @param {string|string[]} kinds  tipos de la matriz (iguala, culto, procesion,
 *   extraordinaria, concierto, cambio_musical, estreno_patrimonial,
 *   restauracion, estreno_marcha, cambio_capataz)
 * @returns {{ kinds: string[], tags: string[], paths: {path: string, type: string}[] }}
 */
export function revalidatePublication(kinds) {
  const plan = revalidationPlan(kinds)
  for (const tag of plan.tags) {
    try {
      // Fichas: stale-while-revalidate; listados: caducidad inmediata.
      revalidateTag(tag, tagProfile(tag) === 'max' ? 'max' : { expire: 0 })
    } catch (error) {
      console.error('[Hilo Cofrade] No se pudo invalidar la caché pública', { tag, error: error instanceof Error ? error.message : String(error) })
    }
  }
  for (const { path, type } of plan.paths) {
    try {
      revalidatePath(path, type)
    } catch (error) {
      console.error('[Hilo Cofrade] No se pudo invalidar la ruta pública', { path, error: error instanceof Error ? error.message : String(error) })
    }
  }
  return plan
}

// Lotes del importador gobernado: tipos deducidos de las tablas aplicadas.
export function revalidatePublicationForRecords(records = []) {
  const kinds = kindsForRecords(records)
  return kinds.length ? revalidatePublication(kinds) : { kinds: [], tags: [], paths: [] }
}
