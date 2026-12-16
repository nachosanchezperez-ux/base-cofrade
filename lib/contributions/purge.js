// HC-PANEL-360 · C2: conservación limitada de Colabora (lo que promete la
// política de privacidad). Lógica pura; la ejecuta app/api/cron/colabora-purge.
//
// - Aportación caducada (expires_at, 12 meses): se anonimiza el contacto y la
//   huella antiabuso. La aportación editorial (qué se aportó) se conserva.
// - Archivos en cuarentena: se borran a los 30 días de rechazar la aportación,
//   y siempre al caducar. Los de una aportación aceptada se conservan hasta que
//   caduque (la foto publicada ya vive en Multimedia).
// - Intentos de envío (límite antiabuso, ventana de 24 h): se borran a los 7 días.

export const REJECTED_ATTACHMENT_DAYS = 30
export const ATTEMPT_RETENTION_DAYS = 7
export const PURGE_BATCH = 200

const DAY = 86_400_000

export function purgeCutoffs(now = new Date()) {
  const time = now.getTime()
  return {
    now: new Date(time).toISOString(),
    rejectedBefore: new Date(time - REJECTED_ATTACHMENT_DAYS * DAY).toISOString(),
    attemptsBefore: new Date(time - ATTEMPT_RETENTION_DAYS * DAY).toISOString(),
  }
}

export function contributionNeedsAnonymizing(contribution, now = new Date()) {
  if (!contribution?.expires_at || Date.parse(contribution.expires_at) > now.getTime()) return false
  return Boolean(contribution.contact_name || contribution.contact_email || contribution.client_fingerprint_hash)
}

export function attachmentShouldGo(attachment, contribution, now = new Date()) {
  if (!attachment || attachment.deleted_at) return false
  if (!contribution) return false
  const time = now.getTime()
  if (contribution.expires_at && Date.parse(contribution.expires_at) <= time) return true
  if (contribution.status !== 'rejected') return false
  const decided = Date.parse(contribution.reviewed_at || contribution.resolved_at || contribution.updated_at || '')
  return Number.isFinite(decided) && time - decided >= REJECTED_ATTACHMENT_DAYS * DAY
}

export function purgeEnabled(env = process.env) {
  return String(env.COLABORA_PURGE_ENABLED || '').toLowerCase() !== 'false'
}

// Vercel Cron manda «Authorization: Bearer <CRON_SECRET>». Sin secreto, nada.
export function cronAuthorized(header, secret) {
  if (!secret || secret.length < 16) return false
  return header === `Bearer ${secret}`
}
