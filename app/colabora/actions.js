'use server'

import { createHash, randomUUID } from 'node:crypto'
import { headers } from 'next/headers'
import { CONTRIBUTION_BUCKET, CONTRIBUTION_PRIVACY_VERSION } from '@/lib/contributions/config'
import { validateContributionAttachment } from '@/lib/contributions/attachment-validation'
import {
  contributionFingerprint,
  contributionReadiness,
  hasTrustedContributionOrigin,
  requestIp,
  verifyContributionFormTicket,
  verifyTurnstile,
} from '@/lib/contributions/security'
import {
  ContributionValidationError,
  hasHoneypotValue,
  parseContributionForm,
} from '@/lib/contributions/validation'
import { composeCategoryContribution, contributionCategory, contributionPayload } from '@/lib/contributions/categories'
import { createAdminClient } from '@/lib/supabase/admin'

const GENERIC_ERROR = 'No hemos podido recibir la aportación de forma segura. Espera unos minutos y vuelve a intentarlo.'

function submissionHash(payload, attachments) {
  const normalized = JSON.stringify({
    type: payload.contributionType,
    title: payload.title.toLocaleLowerCase('es-ES'),
    description: payload.description,
    pageUrl: payload.pageUrl,
    sources: payload.sources,
    attachments: attachments.map((attachment) => attachment.sha256),
  })
  return createHash('sha256').update(normalized).digest('hex')
}

async function removeUploadedAttachments(supabase, paths) {
  if (!paths.length) return
  const result = await supabase.storage.from(CONTRIBUTION_BUCKET).remove(paths)
  if (result.error) {
    console.error('[Hilo Cofrade] No se pudo limpiar una subida pública incompleta', result.error.message)
  }
}

const ENTITY_PATHS = { brotherhood: '/hermandades', band: '/bandas', step: '/pasos', image: '/imagenes' }

function madridToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}

// La ficha elegida en el buscador se comprueba en la base: existe, está
// publicada y es de un tipo que esa categoría admite. Nunca se confía en el
// nombre que manda el navegador.
async function verifiedEntity(supabase, chosen, kinds) {
  if (!chosen?.id) return null
  const result = await supabase
    .from('entities')
    .select('id, entity_type, name, slug')
    .eq('id', chosen.id)
    .eq('status', 'published')
    .in('entity_type', kinds)
    .maybeSingle()
  if (result.error) throw new Error(`Entity check failed: ${result.error.message}`)
  if (!result.data) throw new ContributionValidationError('La ficha elegida ya no está disponible. Búscala de nuevo o escribe su nombre.')
  return { id: result.data.id, kind: result.data.entity_type, name: result.data.name, slug: result.data.slug }
}

// Mientras la migración de categorías no esté aplicada, la aportación se guarda
// igual, sin `category` ni `payload` (todo va también en la explicación).
function missingCategoryColumns(error) {
  const text = `${error?.code || ''} ${error?.message || ''}`
  return /42703|PGRST204/.test(text) && /category|payload/.test(text)
}

// Si la base aún no admite una categoría nueva (p. ej. «comunicado» antes de
// aplicar su migración), se guarda con la columna vacía: la categoría sigue en
// payload.category y la bandeja la lee de ahí (contributionData).
function categoryNotAllowed(error) {
  const text = `${error?.code || ''} ${error?.message || ''}`
  return /23514/.test(text) && /contributions_category_check/.test(text)
}

function publicError(error) {
  if (error instanceof ContributionValidationError) return error.message
  return GENERIC_ERROR
}

export async function submitContributionAction(_previousState, formData) {
  if (!contributionReadiness().enabled) {
    return { status: 'error', message: GENERIC_ERROR }
  }

  if (hasHoneypotValue(formData)) {
    return { status: 'success', reference: 'HC-RECIBIDA' }
  }

  let supabase
  let contributionId = ''
  const uploadedPaths = []

  try {
    const requestHeaders = await headers()
    if (!hasTrustedContributionOrigin(requestHeaders)) throw new Error('Untrusted contribution origin')
    if (!verifyContributionFormTicket(formData.get('form_ticket'))) throw new Error('Invalid contribution form ticket')

    // Colabora general: la categoría compone el título y la explicación con
    // sus campos propios. Los formularios antiguos sin categoría siguen igual.
    let composed = null
    if (String(formData.get('category') || '').trim()) {
      composed = composeCategoryContribution((name) => formData.get(name), { today: madridToday() })
      if (composed.error) throw new ContributionValidationError(composed.error)
      formData.set('contribution_type', composed.contributionType)
      formData.set('title', composed.title)
      formData.set('description', composed.description)
      formData.set('page_url', '')
    }

    const payload = parseContributionForm(formData, { entityProvided: Boolean(composed?.entity?.id) })
    const ip = requestIp(requestHeaders)
    const fingerprint = contributionFingerprint(ip, requestHeaders.get('user-agent') || '')
    if (!fingerprint) throw new Error('Contribution fingerprint unavailable')

    supabase = createAdminClient()
    const rateLimit = await supabase.rpc('consume_contribution_rate_limit', {
      p_fingerprint_hash: fingerprint,
    })
    if (rateLimit.error || rateLimit.data !== true) throw new Error('Contribution rate limit rejected')

    const host = (requestHeaders.get('x-forwarded-host') || requestHeaders.get('host') || '').split(',')[0].trim()
    const turnstileValid = await verifyTurnstile({
      token: String(formData.get('cf-turnstile-response') || ''),
      remoteIp: ip,
      expectedHostname: host,
    })
    if (!turnstileValid) throw new Error('Turnstile rejected contribution')

    let entity = null
    if (composed) {
      const category = contributionCategory(composed.category)
      entity = await verifiedEntity(supabase, composed.entity, category.entity?.kinds || [])
      if (entity) {
        composed.entity = { id: entity.id, kind: entity.kind, name: entity.name }
        if (ENTITY_PATHS[entity.kind] && entity.slug) payload.pageUrl = `https://${host.split(':')[0]}${ENTITY_PATHS[entity.kind]}/${entity.slug}`
      }
      const band = await verifiedEntity(supabase, composed.band, ['band'])
      if (band) composed.band = { id: band.id, kind: band.kind, name: band.name }
      // Título y explicación con los nombres reales de la base, no los del navegador.
      const verifiedNames = { entity_name: entity?.name, band_name: band?.name }
      const recomposed = composeCategoryContribution(
        (name) => verifiedNames[name] || formData.get(name),
        { today: madridToday() },
      )
      if (!recomposed.error) {
        payload.title = recomposed.title
        payload.description = recomposed.description
      }
      if (composed.contributionType === 'correction' && !payload.pageUrl) {
        throw new ContributionValidationError('Elige en el buscador la ficha que hay que corregir.')
      }
    }

    const attachments = []
    for (const file of payload.attachments) attachments.push(await validateContributionAttachment(file))

    const contentHash = submissionHash(payload, attachments)
    const duplicateThreshold = new Date(Date.now() - 24 * 60 * 60_000).toISOString()
    const duplicate = await supabase
      .from('contributions')
      .select('id')
      .eq('submission_hash', contentHash)
      .gte('created_at', duplicateThreshold)
      .limit(1)
      .maybeSingle()
    if (duplicate.error) throw new Error(`Duplicate check failed: ${duplicate.error.message}`)
    if (duplicate.data) throw new ContributionValidationError('Ya hemos recibido esta misma aportación y la estamos revisando. Gracias.')

    const row = {
      contribution_type: payload.contributionType,
      title: payload.title,
      description: payload.description,
      page_url: payload.pageUrl,
      source_url: payload.sources[0] || null,
      source_urls: payload.sources,
      contact_name: payload.contactName,
      contact_email: payload.contactEmail,
      photo_credit: payload.photoCredit,
      photo_alt_text: payload.photoAltText,
      rights_confirmed: payload.rightsConfirmed,
      privacy_version: CONTRIBUTION_PRIVACY_VERSION,
      consented_at: new Date().toISOString(),
      client_fingerprint_hash: fingerprint,
      submission_hash: contentHash,
      status: 'pending',
      entity_id: entity?.id || null,
    }
    const categoryColumns = composed ? { category: composed.category, payload: contributionPayload(composed) } : {}
    let created = await supabase.from('contributions').insert({ ...row, ...categoryColumns }).select('id').single()
    if (created.error && composed && missingCategoryColumns(created.error)) {
      console.warn('[Hilo Cofrade] Colabora sin columnas de categoría: se guarda solo con la explicación')
      created = await supabase.from('contributions').insert(row).select('id').single()
    } else if (created.error && composed && categoryNotAllowed(created.error)) {
      console.warn('[Hilo Cofrade] Colabora: categoría aún no admitida por la base; se guarda en el payload')
      created = await supabase.from('contributions').insert({ ...row, category: null, payload: categoryColumns.payload }).select('id').single()
    }
    if (created.error || !created.data) {
      throw new Error(`Contribution insert failed: ${created.error?.message || 'missing row'}`)
    }
    contributionId = created.data.id

    const attachmentRows = []
    for (const attachment of attachments) {
      const attachmentId = randomUUID()
      const storagePath = `${contributionId}/${attachmentId}.${attachment.extension}`
      const uploaded = await supabase.storage.from(CONTRIBUTION_BUCKET).upload(storagePath, attachment.buffer, {
        contentType: attachment.verifiedMimeType,
        cacheControl: '0',
        upsert: false,
      })
      if (uploaded.error) throw new Error(`Quarantine upload failed: ${uploaded.error.message}`)
      uploadedPaths.push(storagePath)
      attachmentRows.push({
        id: attachmentId,
        contribution_id: contributionId,
        storage_path: storagePath,
        original_name: attachment.originalName,
        declared_mime_type: attachment.declaredMimeType,
        verified_mime_type: attachment.verifiedMimeType,
        byte_size: attachment.byteSize,
        width: attachment.width,
        height: attachment.height,
        sha256: attachment.sha256,
        status: 'quarantined',
        credit: attachment.kind === 'image' ? payload.photoCredit : null,
        alt_text: attachment.kind === 'image' ? payload.photoAltText : null,
      })
    }

    if (attachmentRows.length) {
      const attachments = await supabase.from('contribution_attachments').insert(attachmentRows)
      if (attachments.error) throw new Error(`Attachment insert failed: ${attachments.error.message}`)
    }

    const audit = await supabase.from('audit_log').insert({
      actor_label: 'Canal público',
      action_type: 'create',
      object_type: 'contribution',
      object_id: contributionId,
      summary: `Aportación pública recibida: ${composed?.category || payload.contributionType}`,
      changed_fields: {
        contribution_type: payload.contributionType,
        category: composed?.category || null,
        has_entity: Boolean(entity),
        source_count: payload.sources.length,
        attachment_count: attachments.length,
      },
    })
    if (audit.error) console.error('[Hilo Cofrade] No se pudo auditar una aportación pública', audit.error.message)

    return { status: 'success', reference: `HC-${contributionId.slice(0, 8).toUpperCase()}` }
  } catch (error) {
    if (supabase && uploadedPaths.length) await removeUploadedAttachments(supabase, uploadedPaths)
    if (supabase && contributionId) {
      const removed = await supabase.from('contributions').delete().eq('id', contributionId)
      if (removed.error) console.error('[Hilo Cofrade] No se pudo retirar una aportación incompleta', removed.error.message)
    }
    console.error('[Hilo Cofrade] Envío público rechazado', {
      reason: error instanceof Error ? error.message : 'unknown',
    })
    return { status: 'error', message: publicError(error) }
  }
}
