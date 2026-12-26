import { createAdminClient } from '@/lib/supabase/admin'
import { cronAuthorized } from '@/lib/contributions/purge'
import { INGEST_CONTRACT_ID, STRUCTURED_MODEL_NAME } from '@/lib/ingest/structured/contract'
import { computeStructuredReview, resolveStructuredReferences } from '@/lib/panel/structured-ingestion'
import { madridToday } from '@/lib/integrity/model'
import { watchEnabled } from '@/lib/source-watch/circuit'
import { loadPendingActs } from '@/lib/panel/pending-acts'
import { loadUpcomingOwners } from '@/lib/source-watch/run'
import { countQueries, runSourceWatch, supabaseWatchStore } from '@/lib/source-watch/cycle'

// HC-AUTOMATION-02 · Vigía de fuentes programado.
// - Solo con el secreto CRON_SECRET (el mismo de la purga de Colabora); sin él, 401.
// - APAGADO por defecto: solo trabaja con SOURCE_WATCH_ENABLED=true.
// - ?dry=1 hace todo el recorrido sin escribir nada (también con el vigía apagado).
// - Lo único que escribe: propuestas en Ingesta estructurada (document_imports en
//   «review», como «Preparar revisión» del Panel) y su línea en audit_log
//   (object_type automation_run). Nunca crea lotes ni publica.
// - Pausa inmediata desde Panel → Automatizaciones, sin volver a desplegar.
// - No está en vercel.json: programarlo es una decisión aparte.

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' }

export async function GET(request) {
  if (!cronAuthorized(request.headers.get('authorization'), process.env.CRON_SECRET)) {
    return Response.json({ error: 'No autorizado' }, { status: 401, headers })
  }
  const params = new URL(request.url).searchParams
  const dryRun = params.get('dry') === '1'
  if (!dryRun && !watchEnabled()) return Response.json({ status: 'detenido' }, { headers })

  const supabase = createAdminClient()
  const counted = countQueries(supabase)
  try {
    const summary = await runSourceWatch({
      client: counted.client,
      supabaseRequests: counted.count,
      store: supabaseWatchStore(counted.client, { modelName: STRUCTURED_MODEL_NAME }),
      engine: { resolveStructuredReferences, computeStructuredReview, loadPendingActs, loadUpcomingOwners },
      contract: INGEST_CONTRACT_ID,
      modelName: STRUCTURED_MODEL_NAME,
      today: madridToday(new Date()),
      dryRun,
      skipFresh: true,
    })
    const { checkpoint, ...visible } = summary
    if (summary.errors.length) console.error('[Hilo Cofrade] Vigía de fuentes con avisos', summary.errors)
    return Response.json(visible, { headers })
  } catch (cause) {
    if (cause?.code === 'watch-paused') return Response.json({ status: 'en pausa' }, { headers })
    const message = cause instanceof Error ? cause.message : String(cause)
    console.error('[Hilo Cofrade] Vigía de fuentes falló', message)
    if (!dryRun) {
      await supabase.from('audit_log').insert({
        actor_label: 'Automatización · Vigía de fuentes',
        action_type: 'create',
        object_type: 'automation_run',
        summary: `Vigía de fuentes: fallo · ${message}`.slice(0, 500),
        changed_fields: { job: 'source-watch', dryRun: false, failed: true, errors: [message] },
      })
    }
    return Response.json({ error: message }, { status: 500, headers })
  }
}
