'use server'

import { revalidatePath } from 'next/cache'
import { requirePanelAdmin } from '@/lib/panel/auth'
import { createClient } from '@/lib/supabase/server'
import { INGEST_CONTRACT_ID, STRUCTURED_MODEL_NAME } from '@/lib/ingest/structured/contract'
import { computeStructuredReview, resolveStructuredReferences } from '@/lib/panel/structured-ingestion'
import { madridToday } from '@/lib/integrity/model'
import { runSourceWatch, supabaseWatchStore } from '@/lib/source-watch/cycle'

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
    const supabase = await createClient()
    const summary = await runSourceWatch({
      client: supabase,
      store: supabaseWatchStore(supabase, { modelName: STRUCTURED_MODEL_NAME }),
      engine: { resolveStructuredReferences, computeStructuredReview },
      contract: INGEST_CONTRACT_ID,
      modelName: STRUCTURED_MODEL_NAME,
      today: madridToday(new Date()),
      dryRun: mode !== 'real',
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
