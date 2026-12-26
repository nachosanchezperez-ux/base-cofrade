import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requirePanelUser } from '@/lib/panel/auth'
import { createClient } from '@/lib/supabase/server'
import { RECORD_KINDS, STRUCTURED_MODEL_NAME } from '@/lib/ingest/structured/contract'
import { REFERENCE_TYPES } from '@/lib/ingest/structured/plan'
import { computeStructuredReview } from '@/lib/panel/structured-ingestion'
import StructuredReview from './StructuredReview'
import panelStyles from '@/app/panel/panel.module.css'

export const metadata = { title: 'Revisión · Ingestión estructurada · Panel' }

function facts(record) {
  const list = []
  const add = (label, value) => { if (value) list.push({ label, value: String(value) }) }
  add('Fecha', record.date || record.startDate)
  add('Hasta', record.endDate || record.returnDate)
  add('Hora', record.time || record.timeText)
  add('Regreso', record.returnTime)
  add('Lugar', record.place)
  add('Localidad', record.municipality)
  add('Tipo', record.subtype || record.cultType || record.outingType)
  add('Carácter', record.character === 'extraordinary' ? 'Extraordinaria' : '')
  add('Posición', record.position)
  add('Jornada', record.kind === 'cambio_musical' ? record.outingType : '')
  add('Años', record.yearFrom ? `${record.yearFrom}${record.yearTo ? `–${record.yearTo}` : ' →'}` : '')
  add('Sustituye a', record.previousBand)
  add('Recorrido', record.route)
  add('Notas', record.notes)
  return list
}

export default async function StructuredReviewPage({ params }) {
  const { id } = await params
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) notFound()
  const user = await requirePanelUser()
  const supabase = await createClient()
  const result = await supabase
    .from('document_imports')
    .select('id, status, source_url, source_title, model_name, analysis, application_summary, created_at')
    .eq('id', id)
    .maybeSingle()
  if (result.error) throw new Error(`No se pudo cargar la incorporación: ${result.error.message}`)
  const row = result.data
  if (!row || row.model_name !== STRUCTURED_MODEL_NAME || row.analysis?.mode !== 'structured') notFound()

  const canEdit = ['admin', 'editor'].includes(user.role)
  const decisions = row.application_summary?.review || {}
  const staged = Boolean(row.application_summary?.bulk_import_id)
  const review = await computeStructuredReview(supabase, row.analysis, decisions, { certify: !staged && row.status === 'review', exclude: { importId: row.id, batchId: row.application_summary?.bulk_import_id } })
  const resolutions = row.analysis.resolutions || {}

  const items = review.preview.items.map((item) => {
    const keys = [item.refs.brotherhood, item.refs.municipality, ...(item.refs.steps || []), ...(item.refs.images || []), ...(item.refs.bands || []), item.refs.band, ...(item.refs.foremen || [])].filter(Boolean)
    return {
      index: item.index,
      kind: item.kind,
      kindLabel: RECORD_KINDS[item.kind]?.label || 'Registro',
      title: item.title,
      date: item.date,
      status: item.status,
      included: item.included,
      defaultInclude: item.defaultInclude,
      blocking: item.blocking,
      warnings: item.warnings,
      duplicates: item.duplicates,
      evidence: item.record.evidence,
      // HC-AUTOMATION-02: lo que añade el vigía de fuentes a cada registro.
      confidence: item.record.raw?.confianza || '',
      change: item.record.raw?.cambio || '',
      // HC-VIGIA-ACTIVATION-02: qué ha cambiado y por qué.
      detected: row.analysis.vigia?.changes?.[item.index] || null,
      sourceUrl: item.record.sourceUrl,
      facts: facts(item.record),
      certifier: review.certification.byIndex[item.index] || [],
      references: [...new Set(keys)].map((key) => {
        const resolution = resolutions[key] || {}
        return {
          key,
          typeLabel: REFERENCE_TYPES[resolution.type] || resolution.type || 'Entidad',
          name: resolution.name || key,
          state: resolution.state || 'new',
          note: resolution.note || '',
          defaultId: resolution.defaultId || '',
          candidates: (resolution.candidates || []).slice(0, 8).map((candidate) => ({
            id: candidate.id,
            name: candidate.name,
            status: candidate.status,
            score: candidate.match_score,
            context: candidate.context_match,
          })),
        }
      }),
    }
  })

  return <div className={panelStyles.pageWrap}>
    <header className={panelStyles.pageHeader}>
      <div>
        <span className={panelStyles.eyebrow}>Ingestión estructurada · Revisión humana · sin IA</span>
        <h1>{row.source_title || 'Incorporación'}</h1>
        <p>{row.analysis.document?.origin ? `Origen: ${row.analysis.document.origin} · ` : ''}{row.analysis.format === 'json' ? 'JSON' : 'Texto estructurado'} · contrato {row.analysis.contract}</p>
      </div>
      <Link className={panelStyles.rowLink} href="/panel/datos/ingestion/estructurada">← Volver</Link>
    </header>
    <StructuredReview
      id={row.id}
      canEdit={canEdit && row.status === 'review' && !staged}
      status={row.status}
      sourceUrl={row.source_url}
      bulkImportId={row.application_summary?.bulk_import_id || ''}
      blockedBatch={Boolean(row.application_summary?.blocked)}
      counts={review.preview.counts}
      certification={{ summary: review.certification.summary, error: review.certification.error || '', skipped: Boolean(review.certification.skipped) }}
      recordsInBatch={review.built.records.length}
      items={items}
      initialDecisions={{ include: decisions.include || {}, refs: decisions.refs || {} }}
    />
  </div>
}
