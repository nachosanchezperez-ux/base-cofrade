import { createAdminClient } from '@/lib/supabase/admin'
import { CONTRIBUTION_BUCKET } from '@/lib/contributions/config'
import {
  PURGE_BATCH,
  attachmentShouldGo,
  contributionNeedsAnonymizing,
  cronAuthorized,
  purgeCutoffs,
  purgeEnabled,
} from '@/lib/contributions/purge'

// HC-PANEL-360 · C2 · Purga de Colabora. La llama Vercel Cron una vez al día.
// - Solo con el secreto CRON_SECRET; sin él responde 401.
// - ?dry=1 cuenta lo que haría sin tocar nada.
// - COLABORA_PURGE_ENABLED=false la detiene (responde «detenida»).
// - Cada ejecución real deja una línea en audit_log (object_type automation_run).

export const dynamic = 'force-dynamic'

const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' }

export async function GET(request) {
  if (!cronAuthorized(request.headers.get('authorization'), process.env.CRON_SECRET)) {
    return Response.json({ error: 'No autorizado' }, { status: 401, headers })
  }
  const dryRun = new URL(request.url).searchParams.get('dry') === '1'
  if (!purgeEnabled()) return Response.json({ status: 'detenida' }, { headers })

  const started = Date.now()
  const now = new Date()
  const cutoffs = purgeCutoffs(now)
  const supabase = createAdminClient()
  const result = { dryRun, anonymized: 0, attachments: 0, attempts: 0, errors: [] }

  // 1. Contacto de las aportaciones caducadas.
  const expired = await supabase
    .from('contributions')
    .select('id, expires_at, contact_name, contact_email, client_fingerprint_hash')
    .lte('expires_at', cutoffs.now)
    .or('contact_name.not.is.null,contact_email.not.is.null,client_fingerprint_hash.not.is.null')
    .limit(PURGE_BATCH)
  if (expired.error) result.errors.push(`caducadas: ${expired.error.message}`)
  const toAnonymize = (expired.data || []).filter((row) => contributionNeedsAnonymizing(row, now)).map((row) => row.id)
  result.anonymized = toAnonymize.length
  if (!dryRun && toAnonymize.length) {
    const update = await supabase.from('contributions')
      .update({ contact_name: null, contact_email: null, client_fingerprint_hash: null })
      .in('id', toAnonymize)
    if (update.error) result.errors.push(`anonimizar: ${update.error.message}`)
  }

  // 2. Archivos en cuarentena de rechazadas (30 días) o caducadas.
  const candidates = await supabase
    .from('contribution_attachments')
    .select('id, storage_path, deleted_at, contribution:contributions!inner(id, status, expires_at, reviewed_at, resolved_at, updated_at)')
    .is('deleted_at', null)
    .or(`status.eq.rejected,expires_at.lte.${cutoffs.now}`, { referencedTable: 'contributions' })
    .limit(PURGE_BATCH)
  if (candidates.error) result.errors.push(`archivos: ${candidates.error.message}`)
  const attachments = (candidates.data || []).filter((row) => attachmentShouldGo(row, row.contribution, now))
  result.attachments = attachments.length
  if (!dryRun && attachments.length) {
    const removed = await supabase.storage.from(CONTRIBUTION_BUCKET).remove(attachments.map((row) => row.storage_path))
    if (removed.error) result.errors.push(`borrar archivos: ${removed.error.message}`)
    else {
      const marked = await supabase.from('contribution_attachments')
        .update({ deleted_at: cutoffs.now, status: 'deleted' })
        .in('id', attachments.map((row) => row.id))
      if (marked.error) result.errors.push(`marcar archivos: ${marked.error.message}`)
    }
  }

  // 3. Intentos de envío antiguos.
  const attempts = await supabase.from('contribution_attempts')
    .select('id', { count: 'exact', head: true })
    .lt('attempted_at', cutoffs.attemptsBefore)
  if (attempts.error) result.errors.push(`intentos: ${attempts.error.message}`)
  result.attempts = attempts.count || 0
  if (!dryRun && result.attempts) {
    const deleted = await supabase.from('contribution_attempts').delete().lt('attempted_at', cutoffs.attemptsBefore)
    if (deleted.error) result.errors.push(`borrar intentos: ${deleted.error.message}`)
  }

  result.durationMs = Date.now() - started
  if (!dryRun) {
    await supabase.from('audit_log').insert({
      actor_label: 'Automatización · Purga de Colabora',
      action_type: 'update',
      object_type: 'automation_run',
      summary: `Purga de Colabora: ${result.anonymized} contactos anonimizados, ${result.attachments} archivos y ${result.attempts} intentos borrados${result.errors.length ? ` · ${result.errors.length} errores` : ''}`,
      changed_fields: { job: 'colabora-purge', ...result },
    })
  }
  if (result.errors.length) console.error('[Hilo Cofrade] Purga de Colabora con errores', result.errors)
  return Response.json(result, { status: result.errors.length ? 500 : 200, headers })
}
