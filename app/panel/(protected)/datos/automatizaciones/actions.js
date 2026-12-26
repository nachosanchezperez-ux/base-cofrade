'use server'

import { revalidatePath } from 'next/cache'
import { requirePanelAdmin } from '@/lib/panel/auth'
import { createClient } from '@/lib/supabase/server'
import { INGEST_CONTRACT_ID, STRUCTURED_MODEL_NAME } from '@/lib/ingest/structured/contract'
import { computeStructuredReview, resolveStructuredReferences } from '@/lib/panel/structured-ingestion'
import { madridToday } from '@/lib/integrity/model'
import { WATCH_JOB } from '@/lib/source-watch/circuit'
import { loadPendingActs } from '@/lib/panel/pending-acts'
import { loadUpcomingOwners } from '@/lib/source-watch/run'
import { WATCH_CONTROL, countQueries, runSourceWatch, supabaseWatchStore } from '@/lib/source-watch/cycle'

// HC-AUTOMATION-03 · El vigía lanzado a mano desde el Panel, con la sesión de
// quien lo lanza (solo administración). Sin secreto en ninguna parte:
// - «Simular»: el recorrido completo sin escribir nada.
// - «Ejecutar»: deja las propuestas en Ingesta estructurada (revisión), a nombre
//   de quien la lanza, y su línea en el historial. Nunca crea lotes ni publica.
// No depende de SOURCE_WATCH_ENABLED: esa variable gobierna solo el cron.
export async function runSourceWatchFromPanel(_previous, formData) {
  const mode = formData.get('mode') === 'real' ? 'real' : 'dry'
  try {
    const user = await requirePanelAdmin()
    if (mode === 'real' && formData.get('confirm') !== 'si') {
      return { ok: false, mode, error: 'Marca la confirmación para dejar propuestas en Ingesta estructurada.' }
    }
    const counted = countQueries(await createClient())
    const summary = await runSourceWatch({
      client: counted.client,
      supabaseRequests: counted.count,
      store: supabaseWatchStore(counted.client, { modelName: STRUCTURED_MODEL_NAME }),
      engine: { resolveStructuredReferences, computeStructuredReview, loadPendingActs, loadUpcomingOwners },
      contract: INGEST_CONTRACT_ID,
      modelName: STRUCTURED_MODEL_NAME,
      today: madridToday(new Date()),
      dryRun: mode !== 'real',
      onlyFailed: formData.get('failed') === 'si',
      actor: { label: `${user.name} · Vigía de fuentes (manual)`, userId: user.id },
      trigger: 'panel',
    })
    if (mode === 'real') {
      revalidatePath('/panel/datos/automatizaciones')
      revalidatePath('/panel/datos/ingestion/estructurada')
      revalidatePath('/panel')
    }
    const { checkpoint, ...visible } = summary
    return { ok: true, mode, summary: visible }
  } catch (cause) {
    return { ok: false, mode, error: cause instanceof Error ? cause.message : String(cause) }
  }
}

// Parada inmediata: la última línea de control manda sobre las ejecuciones
// reales, a mano o programadas. Simular sigue disponible.
export async function setSourceWatchPaused(formData) {
  const user = await requirePanelAdmin()
  const paused = formData.get('paused') === 'si'
  const supabase = await createClient()
  const { error } = await supabase.from('audit_log').insert({
    actor_user_id: user.id,
    actor_label: user.name,
    action_type: 'update',
    object_type: WATCH_CONTROL,
    summary: paused ? 'Vigía de fuentes en pausa' : 'Vigía de fuentes reanudado',
    changed_fields: { job: WATCH_JOB, paused },
  })
  if (error) throw new Error(`No se pudo ${paused ? 'pausar' : 'reanudar'} el vigía: ${error.message}`)
  revalidatePath('/panel/datos/automatizaciones')
}
