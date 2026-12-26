'use server'

// HC-INGEST-01A · Acciones de la ingestión estructurada.
// Sin llamadas a ninguna API de IA: se interpreta texto pegado por el editor.
// Todo termina en el importador gobernado existente (bulk_imports) y en borrador.

import { createHash } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { requirePanelEditor } from '@/lib/panel/auth'
import { createClient } from '@/lib/supabase/server'
import { INGEST_CONTRACT_ID, STRUCTURED_MODEL_NAME, parseStructuredIngest } from '@/lib/ingest/structured/contract'
import { computeStructuredReview, refreshScopedReferences, resolveStructuredReferences } from '@/lib/panel/structured-ingestion'
import { appendBulkImportItemsAction, createBulkImportAction, finalizeBulkImportAction } from '../../importar/actions'

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const ITEM_CHUNK_SIZE = 60
const BASE_PATH = '/panel/datos/ingestion/estructurada'

function assertUuid(value, label) {
  const text = String(value || '')
  if (!UUID.test(text)) throw new Error(`${label} no válido.`)
  return text
}

function assertResult(result, label) {
  if (result.error) throw new Error(`${label}: ${result.error.message}`)
  return result.data
}

async function audit(supabase, user, input) {
  const { error } = await supabase.from('audit_log').insert({
    actor_user_id: user.id,
    actor_label: user.name,
    action_type: input.actionType || 'create',
    object_type: 'document_import',
    object_id: input.objectId,
    summary: input.summary,
    changed_fields: input.changedFields || {},
  })
  if (error) console.error('[Hilo Cofrade] No se pudo auditar la ingestión estructurada', error)
}

async function loadImport(supabase, id) {
  const row = assertResult(
    await supabase
      .from('document_imports')
      .select('id, status, source_url, source_title, model_name, analysis, application_summary, updated_at')
      .eq('id', id)
      .maybeSingle(),
    'No se pudo cargar la incorporación',
  )
  if (!row || row.model_name !== STRUCTURED_MODEL_NAME || row.analysis?.mode !== 'structured') throw new Error('La incorporación estructurada no existe.')
  return row
}

// Escribe solo si nadie ha cambiado la propuesta desde que se leyó: dos editores
// a la vez no se pisan ni generan dos lotes. Actualiza la versión en `row`.
async function updateImport(supabase, row, values, label) {
  const saved = assertResult(
    await supabase.from('document_imports').update({ ...values, updated_at: new Date().toISOString() }).eq('id', row.id).eq('updated_at', row.updated_at).select('updated_at').maybeSingle(),
    label,
  )
  if (!saved) throw new Error('Otra persona acaba de cambiar esta propuesta. Recarga la página para ver su versión.')
  row.updated_at = saved.updated_at
}

// Solo se aceptan decisiones sobre registros y candidatos que existen en la propuesta.
function sanitizeDecisions(analysis, input = {}) {
  const include = {}
  for (const [key, value] of Object.entries(input.include || {})) {
    const index = Number.parseInt(key, 10)
    if (Number.isInteger(index) && index >= 0 && index < (analysis.records || []).length) include[index] = Boolean(value)
  }
  const refs = {}
  for (const [key, value] of Object.entries(input.refs || {})) {
    const resolution = analysis.resolutions?.[key]
    if (!resolution) continue
    const id = String(value || '')
    if (!id) {
      refs[key] = ''
      continue
    }
    if (!UUID.test(id) || !(resolution.candidates || []).some((candidate) => candidate.id === id)) {
      throw new Error(`La opción elegida para «${resolution.name}» no está entre las coincidencias revisadas.`)
    }
    refs[key] = id
  }
  return { include, refs }
}

// 1 · Comprobar sin guardar nada (útil desde el móvil antes de preparar la revisión).
export async function checkStructuredInputAction(input) {
  await requirePanelEditor()
  const parsed = parseStructuredIngest(input?.text)
  return {
    ok: parsed.ok,
    format: parsed.format,
    errors: parsed.errors,
    source: parsed.document?.source || null,
    records: parsed.records.map((record) => ({
      index: record.index,
      kind: record.kind,
      label: record.title || record.brotherhood || record.band || '',
      date: record.date || record.startDate || (record.yearFrom ? String(record.yearFrom) : ''),
      errors: record.errors,
      warnings: record.warnings,
    })),
  }
}

// 2 · Preparar la revisión: interpreta, resuelve entidades y guarda la propuesta.
export async function prepareStructuredImportAction(input) {
  const user = await requirePanelEditor()
  const supabase = await createClient()
  const text = String(input?.text || '')
  const parsed = parseStructuredIngest(text)
  if (!parsed.document || parsed.errors.length) throw new Error(parsed.errors.join(' ') || 'El documento no se pudo interpretar.')
  if (!parsed.records.some((record) => !record.errors.length)) {
    throw new Error(`Ningún registro es válido: ${parsed.records.map((record) => `n.º ${record.index + 1}: ${record.errors.join(' ')}`).join(' · ')}`)
  }

  const sha = createHash('sha256').update(text).digest('hex')
  const existing = assertResult(
    await supabase
      .from('document_imports')
      .select('id')
      .eq('model_name', STRUCTURED_MODEL_NAME)
      .eq('content_sha256', sha)
      .eq('status', 'review')
      .limit(1)
      .maybeSingle(),
    'No se pudo comprobar si el documento ya estaba preparado',
  )
  if (existing) return { id: existing.id, reused: true }

  const resolutions = await resolveStructuredReferences(supabase, parsed.records)
  const sourceUrl = parsed.document.source.url || parsed.records.find((record) => record.sourceUrl)?.sourceUrl
  const analysis = {
    mode: 'structured',
    contract: INGEST_CONTRACT_ID,
    format: parsed.format,
    no_ai: true,
    document: parsed.document,
    records: parsed.records,
    resolutions,
    input_text: text,
    input_chars: text.length,
    prepared_at: new Date().toISOString(),
  }
  const created = assertResult(
    await supabase.from('document_imports').insert({
      target_entity_id: null,
      source_url: sourceUrl,
      source_title: parsed.document.source.title || `Ingestión estructurada · ${parsed.records.length} registros`,
      status: 'review',
      analysis_version: 1,
      analysis,
      model_name: STRUCTURED_MODEL_NAME,
      content_sha256: sha,
      created_by: user.id,
    }).select('id').single(),
    'No se pudo guardar la propuesta',
  )

  await audit(supabase, user, {
    objectId: created.id,
    summary: 'Ingestión estructurada preparada (sin IA)',
    changedFields: { contract: INGEST_CONTRACT_ID, origin: parsed.document.origin, format: parsed.format, records: parsed.records.length, source_url: sourceUrl },
  })
  revalidatePath(BASE_PATH)
  return { id: created.id, reused: false }
}

// 3 · Guardar decisiones (qué entra y qué entidad es cada nombre).
export async function saveStructuredDecisionsAction(idInput, decisionsInput) {
  const user = await requirePanelEditor()
  const supabase = await createClient()
  const id = assertUuid(idInput, 'Incorporación')
  const row = await loadImport(supabase, id)
  if (row.status !== 'review' || row.application_summary?.bulk_import_id) throw new Error('Esta incorporación ya generó su lote y no admite cambios.')
  const decisions = sanitizeDecisions(row.analysis, decisionsInput)
  const analysis = { ...row.analysis }
  // Si el editor ha elegido una Hermandad, sus Pasos y titulares se resuelven ahora en su contexto.
  analysis.resolutions = await refreshScopedReferences(supabase, analysis.records, analysis.resolutions, decisions)
  const applicationSummary = {
    ...(row.application_summary || {}),
    review: { ...decisions, saved_at: new Date().toISOString(), saved_by: user.id },
  }
  await updateImport(supabase, row, { analysis, application_summary: applicationSummary }, 'No se pudo guardar la revisión')
  await audit(supabase, user, { actionType: 'update', objectId: id, summary: 'Revisión de la ingestión estructurada guardada', changedFields: { included: Object.values(decisions.include).filter(Boolean).length, refs: Object.keys(decisions.refs).length } })
  revalidatePath(`${BASE_PATH}/${id}`)
  return { saved: true }
}

// Tras crear en el Panel una Hermandad, Banda o Paso que faltaba.
export async function reresolveStructuredImportAction(idInput) {
  const user = await requirePanelEditor()
  const supabase = await createClient()
  const id = assertUuid(idInput, 'Incorporación')
  const row = await loadImport(supabase, id)
  if (row.status !== 'review' || row.application_summary?.bulk_import_id) throw new Error('Esta incorporación ya generó su lote.')
  const resolutions = await resolveStructuredReferences(supabase, row.analysis.records)
  await updateImport(supabase, row, { analysis: { ...row.analysis, resolutions, resolved_at: new Date().toISOString() } }, 'No se pudo actualizar la resolución')
  await audit(supabase, user, { actionType: 'update', objectId: id, summary: 'Entidades de la ingestión estructurada resueltas de nuevo' })
  revalidatePath(`${BASE_PATH}/${id}`)
  return { refreshed: true }
}

// 4 · Generar el lote gobernado. No aplica ni publica: el lote queda en
// /panel/datos/importar para su preflight y aplicación expresa.
export async function stageStructuredImportAction(idInput, decisionsInput) {
  const user = await requirePanelEditor()
  const supabase = await createClient()
  const id = assertUuid(idInput, 'Incorporación')
  const row = await loadImport(supabase, id)
  if (row.status !== 'review') throw new Error('La incorporación ya no está en revisión.')
  if (row.application_summary?.bulk_import_id) return { bulkImportId: row.application_summary.bulk_import_id, reused: true }

  const decisions = decisionsInput ? sanitizeDecisions(row.analysis, decisionsInput) : (row.application_summary?.review || {})
  const review = await computeStructuredReview(supabase, row.analysis, decisions, { exclude: { importId: row.id } })
  const included = review.preview.items.filter((item) => item.included)
  if (!included.length) throw new Error('No hay ningún registro marcado para incorporar.')
  const critical = included.filter((item) => (review.certification.byIndex[item.index] || []).some((issue) => issue.priority === 'P0'))
  if (critical.length) {
    throw new Error(`El certificador marca P0 en ${critical.map((item) => `n.º ${item.index + 1}`).join(', ')}. Corrígelo o desmárcalo antes de generar el lote.`)
  }
  const { records, planned } = review.built

  // Reserva la propuesta antes de crear nada: si otra persona la está convirtiendo
  // en lote en este momento, aquí se detiene la segunda.
  await updateImport(supabase, row, { status: 'review' }, 'No se pudo reservar la incorporación')
  const batch = await createBulkImportAction({
    label: `Ingestión estructurada · ${row.source_title || row.source_url}`.slice(0, 180),
    sourceName: row.source_url,
    sourceFormat: 'json',
    expectedItems: records.length,
    metadata: {
      structured_ingestion: true,
      contract: INGEST_CONTRACT_ID,
      no_ai: true,
      document_import_id: id,
      origin: row.analysis.document?.origin || 'manual',
      included_records: included.length,
      skipped_records: review.preview.items.length - included.length,
      certifier_summary: review.certification.summary,
      human_review_required: true,
      publication_mode: 'draft',
    },
  })
  for (let start = 0; start < records.length; start += ITEM_CHUNK_SIZE) {
    await appendBulkImportItemsAction(batch.id, start, records.slice(start, start + ITEM_CHUNK_SIZE))
  }
  const final = await finalizeBulkImportAction(batch.id)

  const applicationSummary = {
    ...(row.application_summary || {}),
    review: { ...decisions, saved_at: new Date().toISOString(), saved_by: user.id },
    bulk_import_id: batch.id,
    staged_at: new Date().toISOString(),
    blocked: Boolean(final.blocked),
    counts: final.counts,
    planned,
    certifier_summary: review.certification.summary,
  }
  await updateImport(supabase, row, { application_summary: applicationSummary }, 'No se pudo vincular la incorporación con su lote')
  await audit(supabase, user, {
    objectId: id,
    summary: 'Ingestión estructurada convertida en lote gobernado (borrador)',
    changedFields: { bulk_import_id: batch.id, records: records.length, included: included.length, blocked: Boolean(final.blocked), certifier: review.certification.summary },
  })
  revalidatePath(BASE_PATH)
  revalidatePath(`${BASE_PATH}/${id}`)
  revalidatePath('/panel/datos/importar')
  return { bulkImportId: batch.id, blocked: Boolean(final.blocked), counts: final.counts }
}

export async function discardStructuredImportAction(idInput) {
  const user = await requirePanelEditor()
  const supabase = await createClient()
  const id = assertUuid(idInput, 'Incorporación')
  const row = await loadImport(supabase, id)
  if (row.application_summary?.bulk_import_id) throw new Error('Ya tiene un lote: cancélalo desde Importar.')
  if (row.status !== 'review') throw new Error('La incorporación ya no está en revisión.')
  await updateImport(supabase, row, { status: 'discarded' }, 'No se pudo descartar')
  await audit(supabase, user, { actionType: 'update', objectId: id, summary: 'Ingestión estructurada descartada' })
  revalidatePath(BASE_PATH)
  return { discarded: true }
}
