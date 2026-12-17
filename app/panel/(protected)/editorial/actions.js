'use server'

// HC-EDITORIAL-INBOX-01 · Acciones de la Bandeja editorial.
//
// Decidir, editar y preparar la publicación exigen perfil administrador. La
// simulación (dry-run) solo lee y la puede lanzar cualquier perfil de edición.
// Nada de aquí aplica un lote: la publicación prepara un lote del importador
// gobernado con las aprobadas, que se aplica de forma expresa en Importar.

import { revalidatePath } from 'next/cache'
import { requirePanelAdmin, requirePanelEditor } from '@/lib/panel/auth'
import { createClient } from '@/lib/supabase/server'
import {
  appendBulkImportItemsAction,
  cancelBulkImportAction,
  createBulkImportAction,
  finalizeBulkImportAction,
} from '@/app/panel/(protected)/datos/importar/actions'
import {
  auditRowForEdit,
  auditRowsForDecisions,
  buildEditorialInbox,
  simulatePublication,
  updateEditorialMeta,
  validateEditedRecord,
} from '@/lib/editorial/inbox-data'
import { AUDIT_OBJECT_TYPE, applyDecisions, applyEdit, readyToApprove } from '@/lib/editorial/inbox-model'
import { DECISION_STATES, INBOX_PATH } from '@/lib/editorial/inbox-labels'

const UUID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const MAX_KEYS = 400
const CHUNK = 75

function assertImportId(value) {
  const id = String(value || '')
  if (!UUID_PATTERN.test(id)) throw new Error('Identificador de lote no válido.')
  return id
}

function revalidateInbox() {
  revalidatePath(INBOX_PATH)
  revalidatePath('/panel', 'layout')
}

async function writeAudit(supabase, rows) {
  if (!rows.length) return
  const { error } = await supabase.from('audit_log').insert(rows)
  if (error) console.error('[Hilo Cofrade] Bandeja editorial: no se pudo registrar el historial', error)
}

function normalizeSelection(selection) {
  if (!Array.isArray(selection)) throw new Error('Selecciona al menos una propuesta.')
  const groups = new Map()
  let total = 0
  for (const entry of selection) {
    const importId = assertImportId(entry?.importId)
    const keys = (Array.isArray(entry?.keys) ? entry.keys : []).map(String).filter((key) => /^\d{1,7}$/.test(key))
    total += keys.length
    groups.set(importId, [...new Set([...(groups.get(importId) || []), ...keys])])
  }
  if (!total) throw new Error('Selecciona al menos una propuesta.')
  if (total > MAX_KEYS) throw new Error(`Como máximo ${MAX_KEYS} propuestas por decisión.`)
  return groups
}

/**
 * Aprobar, rechazar, aplazar o devolver a pendientes, una o muchas propuestas
 * (de uno o varios lotes). Idempotente: repetir la misma decisión no cambia nada
 * ni añade historial.
 */
export async function decideProposalsAction({ selection, state, note = '' }) {
  const user = await requirePanelAdmin()
  if (!DECISION_STATES.includes(state)) throw new Error('Decisión no válida.')
  const supabase = await createClient()
  const groups = normalizeSelection(selection)
  const now = new Date()
  let changed = 0
  const skipped = []

  for (const [importId, requestedKeys] of groups) {
    const inbox = await buildEditorialInbox(supabase, { now, certify: false, onlyImportId: importId })
    const proposals = inbox.proposals
    if (!proposals.length) {
      skipped.push({ importId, reason: 'El lote ya no está en la Bandeja.' })
      continue
    }
    const byKey = new Map(proposals.map((proposal) => [proposal.key, proposal]))
    const keys = []
    for (const key of requestedKeys) {
      const proposal = byKey.get(key)
      if (!proposal) { skipped.push({ importId, key, reason: 'La propuesta no existe en el lote.' }); continue }
      if (proposal.state === 'published') { skipped.push({ importId, key, reason: 'Ya está publicada.' }); continue }
      if (state === 'approved' && proposal.hasBlockingConflict) { skipped.push({ importId, key, title: proposal.title, reason: 'Tiene un conflicto que bloquea su aprobación.' }); continue }
      keys.push(key)
    }
    if (!keys.length) continue

    const { written, outcome } = await updateEditorialMeta(supabase, importId, (editorial) => {
      const result = applyDecisions(editorial, keys, { state, note }, user, now)
      return { editorial: result.editorial, changed: result.changes.length > 0, changes: result.changes }
    })
    if (written) {
      changed += outcome.changes.length
      await writeAudit(supabase, auditRowsForDecisions(proposals, outcome.changes, user, importId))
    }
  }

  revalidateInbox()
  return { changed, skipped }
}

/**
 * HC-EDITORIAL-INBOX-03 · Aprueba de una vez las pendientes de un lote que no
 * tienen ningún conflicto. Las que tienen conflicto quedan pendientes para
 * revisarlas una a una. No publica: solo guarda la decisión, con historial.
 * `expected` es el número que vio quien pulsa: si el lote cambió, no se aprueba.
 */
export async function approveReadyInBatchAction({ importId: importIdInput, expected, note = '' }) {
  await requirePanelAdmin()
  const importId = assertImportId(importIdInput)
  const supabase = await createClient()
  const inbox = await buildEditorialInbox(supabase, { certify: false, onlyImportId: importId })
  const keys = readyToApprove(inbox.proposals).map((proposal) => proposal.key)
  if (!keys.length) return { changed: 0, skipped: [], left: inbox.proposals.filter((proposal) => proposal.state === 'pending').length }
  if (Number(expected) !== keys.length) throw new Error(`El lote ha cambiado (ahora hay ${keys.length} listas, no ${Number(expected) || 0}). Recarga la Bandeja antes de aprobar.`)
  const result = await decideProposalsAction({ selection: [{ importId, keys }], state: 'approved', note: String(note || '').slice(0, 500) || 'Aprobación del lote tras revisar una muestra; las propuestas con conflicto quedan pendientes.' })
  const left = inbox.proposals.filter((proposal) => proposal.state === 'pending').length - result.changed
  return { ...result, left }
}

/**
 * Corrige campos de la fila principal de una propuesta. El registro original
 * del lote no se toca: la edición se guarda aparte y se aplica al publicar.
 */
export async function editProposalAction({ importId: importIdInput, key, values }) {
  const user = await requirePanelAdmin()
  const importId = assertImportId(importIdInput)
  if (!/^\d{1,7}$/.test(String(key))) throw new Error('Propuesta no válida.')
  const supabase = await createClient()
  const now = new Date()
  const inbox = await buildEditorialInbox(supabase, { now, certify: false, onlyImportId: importId })
  const proposal = inbox.proposals.find((entry) => entry.key === String(key))
  if (!proposal) throw new Error('La propuesta ya no está en la Bandeja.')
  if (proposal.state === 'published') throw new Error('Ya está publicada: corrígela desde su editor.')

  const { written, outcome } = await updateEditorialMeta(supabase, importId, (editorial) => {
    const result = applyEdit(editorial, proposal.key, proposal.mainRecord, values, user, now)
    if (!result.change) return { changed: false }
    const errors = validateEditedRecord(proposal.mainRecord, result.editorial.decisions[proposal.key]?.edits)
    if (errors.length) throw new Error(`La corrección no es válida: ${errors.join(' ')}`)
    return { editorial: result.editorial, changed: true, change: result.change }
  })
  if (written) await writeAudit(supabase, [auditRowForEdit(proposal, outcome.change, user, importId)])
  revalidateInbox()
  return { changed: Boolean(written) }
}

function publicReport(report) {
  const { records, ...rest } = report
  return { ...rest, records: undefined }
}

// Dry-run: solo lecturas. Qué entraría, qué queda fuera y por qué, preflight
// completo del importador y secciones públicas que se actualizarían.
export async function simulatePublicationAction(importIdInput) {
  await requirePanelEditor()
  const supabase = await createClient()
  const report = await simulatePublication(supabase, assertImportId(importIdInput))
  return publicReport(report)
}

/**
 * Prepara (no aplica) el lote de publicación con las aprobadas. Idempotente:
 * con las mismas propuestas y ediciones devuelve el lote ya preparado.
 */
export async function preparePublicationAction(importIdInput) {
  const user = await requirePanelAdmin()
  const importId = assertImportId(importIdInput)
  const supabase = await createClient()
  const report = await simulatePublication(supabase, importId)
  if (!report.recordCount) throw new Error('No hay propuestas aprobadas listas para publicar en este lote.')
  if (report.existingPublication) return { ...publicReport(report), publication: report.existingPublication, reused: true }
  if (!report.preflight?.canApply) {
    return { ...publicReport(report), blockedByPreflight: true }
  }

  // Reserva por huella: dos pulsaciones seguidas no crean dos lotes.
  const reservation = await updateEditorialMeta(supabase, importId, (editorial) => {
    const previous = editorial.publications.find((entry) => entry.fingerprint === report.fingerprint && (entry.import_id || Date.now() - new Date(entry.at).getTime() < 10 * 60_000))
    if (previous) return { changed: false, previous }
    return {
      editorial: { ...editorial, publications: [...editorial.publications, { fingerprint: report.fingerprint, at: new Date().toISOString(), by: user.id, import_id: null }] },
      changed: true,
    }
  })
  if (!reservation.written) {
    const previous = reservation.outcome?.previous
    if (previous?.import_id) return { ...publicReport(report), publication: { id: previous.import_id }, reused: true }
    throw new Error('Este lote de publicación se está preparando ahora mismo. Espera unos segundos y recarga.')
  }

  let created
  try {
    created = await createBulkImportAction({
      label: `Bandeja editorial · ${report.batchLabel}`.slice(0, 180),
      sourceName: `Aprobadas en la Bandeja editorial (${report.included.length})`,
      sourceFormat: 'json',
      expectedItems: report.recordCount,
      metadata: {
        mode: 'editorial-publication',
        editorial_origin_import_id: importId,
        editorial_origin_positions: report.originPositions,
        editorial_fingerprint: report.fingerprint,
        editorial_proposals: report.included.map((entry) => entry.key),
        prepared_by: user.name,
        prepared_at: new Date().toISOString(),
      },
    })
    for (let start = 0; start < report.records.length; start += CHUNK) {
      await appendBulkImportItemsAction(created.id, start, report.records.slice(start, start + CHUNK))
    }
    await finalizeBulkImportAction(created.id)
  } catch (error) {
    await updateEditorialMeta(supabase, importId, (editorial) => ({
      editorial: { ...editorial, publications: editorial.publications.filter((entry) => !(entry.fingerprint === report.fingerprint && !entry.import_id)) },
      changed: true,
    })).catch(() => {})
    if (created?.id) await cancelBulkImportAction(created.id, 'Preparación interrumpida desde la Bandeja editorial.').catch(() => {})
    throw error
  }

  await updateEditorialMeta(supabase, importId, (editorial) => ({
    editorial: { ...editorial, publications: editorial.publications.map((entry) => (entry.fingerprint === report.fingerprint && !entry.import_id ? { ...entry, import_id: created.id } : entry)) },
    changed: true,
  }))
  await writeAudit(supabase, [{
    actor_user_id: user.id,
    actor_label: user.name,
    action_type: 'create',
    object_type: AUDIT_OBJECT_TYPE,
    object_id: created.id,
    entity_id: null,
    summary: `Bandeja editorial · lote de publicación preparado: ${report.included.length} propuestas de «${report.batchLabel}»`.slice(0, 300),
    changed_fields: { import_id: importId, publication_import_id: created.id, proposals: report.included.map((entry) => entry.key), fingerprint: report.fingerprint },
  }])
  revalidateInbox()
  revalidatePath('/panel/datos/importar')
  return { ...publicReport(report), publication: { id: created.id }, reused: false }
}

// Retira un lote de la Bandeja cuando ya no le queda nada por decidir ni publicar.
export async function closeBatchAction(importIdInput) {
  await requirePanelAdmin()
  const importId = assertImportId(importIdInput)
  const supabase = await createClient()
  const inbox = await buildEditorialInbox(supabase, { certify: false, onlyImportId: importId })
  const open = inbox.proposals.filter((proposal) => ['pending', 'postponed'].includes(proposal.state) || (proposal.state === 'approved'))
  if (open.length) throw new Error(`Quedan ${open.length} propuestas pendientes, aplazadas o aprobadas sin publicar.`)
  const result = await cancelBulkImportAction(importId, 'Cerrado desde la Bandeja editorial: sus propuestas están publicadas o rechazadas.')
  revalidateInbox()
  return result
}
