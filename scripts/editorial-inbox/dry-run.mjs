// HC-EDITORIAL-INBOX-01 · Dry-run del circuito completo de la Bandeja editorial.
//
// Uso (sin red; nada se escribe en ninguna base):
//   node --import ./scripts/structured-ingest/register.mjs scripts/editorial-inbox/dry-run.mjs \
//        --fixture=<carpeta con batches.json, existing.json, context.json> \
//        --target=<id del lote para el circuito> --out=<carpeta del informe>
//
// La carpeta de la exportación se obtiene con lecturas SELECT de producción y no
// se sube al repositorio (contiene borradores editoriales sin publicar).
// El cliente de Supabase es de solo lectura: cualquier intento de escritura falla.
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { createFakeSupabase } from '../structured-ingest/fake-supabase.mjs'
import { loadFixtureDatabase } from './fixture-db.mjs'

const { buildEditorialInbox, simulatePublication, validateEditedRecord } = await import('../../lib/editorial/inbox-data.js')
const { applyDecisions, applyEdit, editorialMetaOf, withEditorialMeta } = await import('../../lib/editorial/inbox-model.js')

const args = Object.fromEntries(process.argv.slice(2).map((arg) => arg.replace(/^--/, '').split('=')))
if (!args.fixture) throw new Error('Falta --fixture=<carpeta>')
const out = args.out || 'editorial-dry-run'
const now = new Date(args.now || '2026-12-09T21:00:00Z')
const actor = { id: '00000000-0000-4000-8000-000000000000', name: 'Dry-run' }

const db = loadFixtureDatabase(args.fixture)
const writes = []
function client() {
  const fake = createFakeSupabase(db)
  return {
    from(table) {
      const query = fake.from(table)
      for (const method of ['insert', 'update', 'upsert', 'delete']) {
        query[method] = () => { writes.push(`${method} ${table}`); throw new Error(`Escritura bloqueada en el dry-run: ${method} ${table}`) }
      }
      return query
    },
  }
}

const started = Date.now()
const inbox = await buildEditorialInbox(client(), { now, canPersist: false })
const loadMs = Date.now() - started

const count = (list, keyOf) => list.reduce((acc, item) => { const key = keyOf(item); acc[key] = (acc[key] || 0) + 1; return acc }, {})
const batches = inbox.batches.map((batch) => {
  const proposals = inbox.proposals.filter((proposal) => proposal.importId === batch.id)
  return {
    id: batch.id,
    label: batch.label,
    rows: [...(inbox.itemsByBatch.get(batch.id)?.values() || [])].length,
    proposals: proposals.length,
    kinds: count(proposals, (proposal) => proposal.kindLabel),
    operations: count(proposals, (proposal) => (proposal.isNew ? 'nuevo' : proposal.operation)),
    conflicts: count(proposals.flatMap((proposal) => proposal.conflicts), (conflict) => `${conflict.level}:${conflict.code}`),
    certifier: count(proposals.flatMap((proposal) => proposal.certifier), (issue) => issue.priority),
    summary: batch.summary,
    withSource: proposals.filter((proposal) => proposal.sources.some((source) => source.url)).length,
    withBrotherhood: proposals.filter((proposal) => proposal.brotherhood).length,
    withMunicipality: proposals.filter((proposal) => proposal.municipality).length,
    certificationError: batch.certificationError || '',
  }
})

// ── Circuito completo sobre un lote ────────────────────────────────────────
const target = args.target || inbox.batches[0]?.id
const batchRow = db.bulk_imports.find((batch) => batch.id === target)
const targetProposals = inbox.proposals.filter((proposal) => proposal.importId === target)
const decidable = targetProposals.filter((proposal) => proposal.state === 'pending')
const toReject = decidable.find((proposal) => proposal.table === 'bands') || decidable.at(-1)
const toPostpone = decidable.find((proposal) => proposal.table === 'music_accompaniment_periods' && proposal.isNew && proposal !== toReject)
const toEdit = decidable.find((proposal) => proposal.table === 'music_accompaniment_periods' && !proposal.isNew && proposal.editable.some((field) => field.column === 'notes'))
const toApprove = decidable.filter((proposal) => proposal !== toReject && proposal !== toPostpone && !proposal.hasBlockingConflict)

let editorial = editorialMetaOf(batchRow)
const steps = []
const decide = (keys, state, note) => {
  const result = applyDecisions(editorial, keys, { state, note }, actor, now)
  editorial = result.editorial
  steps.push({ step: `decisión ${state}`, requested: keys.length, changed: result.changes.length })
  return result
}
decide(toApprove.map((proposal) => proposal.key), 'approved')
if (toReject) decide([toReject.key], 'rejected', 'Dry-run: rechazo de prueba')
if (toPostpone) decide([toPostpone.key], 'postponed', 'Dry-run: aplazada de prueba')
const repeated = decide(toApprove.map((proposal) => proposal.key), 'approved')

let editReport = null
if (toEdit) {
  const original = toEdit.editable.find((field) => field.column === 'notes')?.value || ''
  const edited = applyEdit(editorial, toEdit.key, toEdit.mainRecord, { notes: `${original} [corrección de prueba del dry-run]`.trim() }, actor, now)
  const errors = validateEditedRecord(toEdit.mainRecord, edited.editorial.decisions[toEdit.key]?.edits)
  editorial = edited.editorial
  const again = applyEdit(editorial, toEdit.key, toEdit.mainRecord, { notes: `${original} [corrección de prueba del dry-run]`.trim() }, actor, now)
  editReport = { title: toEdit.title, changed: Boolean(edited.change), validationErrors: errors, repeatedChanged: Boolean(again.change) }
}

// Las decisiones se guardarían en metadata.editorial del lote: aquí solo en memoria.
batchRow.metadata = withEditorialMeta(batchRow, editorial)
const first = await simulatePublication(client(), target, { now })
const second = await simulatePublication(client(), target, { now })
const after = await buildEditorialInbox(client(), { now, canPersist: false, onlyImportId: target })
const editedProposal = toEdit ? after.proposals.find((proposal) => proposal.key === toEdit.key) : null
const editedRecord = toEdit ? first.records[first.originPositions.indexOf(toEdit.mainPosition)] : null

const circuit = {
  target,
  label: batchRow?.label,
  proposals: targetProposals.length,
  decisions: {
    approved: toApprove.length,
    rejected: toReject ? { title: toReject.title } : null,
    postponed: toPostpone ? { title: toPostpone.title } : null,
    blockedBeforeApproval: decidable.filter((proposal) => proposal.hasBlockingConflict).map((proposal) => ({ title: proposal.title, conflicts: proposal.conflicts.filter((conflict) => conflict.level === 'block').map((conflict) => conflict.message) })),
  },
  idempotentDecision: repeated.changes.length === 0,
  edit: editReport ? { ...editReport, appearsAsEdited: Boolean(editedProposal?.changes.some((change) => change.edited)), editInPublication: Boolean(editedRecord?.data?.notes?.includes('dry-run')) } : null,
  summaryAfter: after.batches[0]?.summary,
  publication: {
    included: first.included.length,
    blocked: first.blocked,
    recordCount: first.recordCount,
    tables: first.tables,
    preflight: first.preflight,
    kinds: first.kinds,
    sections: first.sections,
    revalidation: first.revalidation,
    fingerprint: first.fingerprint,
    idempotentFingerprint: first.fingerprint === second.fingerprint,
    rejectedExcluded: toReject ? !first.included.some((entry) => entry.key === toReject.key) : null,
    postponedExcluded: toPostpone ? !first.included.some((entry) => entry.key === toPostpone.key) : null,
  },
  steps,
}

const report = { generatedAt: new Date().toISOString(), now: now.toISOString(), loadMs, writesAttempted: writes, summary: inbox.summary, batches, circuit }
mkdirSync(out, { recursive: true })
writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 2))

const lines = [
  '# Dry-run · Bandeja editorial (HC-EDITORIAL-INBOX-01)',
  '',
  `Instantánea de solo lectura · ${report.now} · ${loadMs} ms · escrituras intentadas: ${writes.length}`,
  '',
  `Total: ${inbox.summary.detected} propuestas · ${inbox.summary.pending} pendientes · ${inbox.summary.conflicts} con conflictos`,
  '',
  '| Lote | Filas | Propuestas | Con fuente | Con Hermandad | Conflictos | Certificador |',
  '|---|---:|---:|---:|---:|---|---|',
  ...batches.map((batch) => `| ${batch.label} | ${batch.rows} | ${batch.proposals} | ${batch.withSource} | ${batch.withBrotherhood} | ${Object.entries(batch.conflicts).map(([key, value]) => `${key} ${value}`).join(', ') || '—'} | ${Object.entries(batch.certifier).map(([key, value]) => `${key} ${value}`).join(', ') || '—'} |`),
  '',
  `## Circuito completo · ${circuit.label}`,
  '',
  `- Aprobadas: ${circuit.decisions.approved} · rechazada: ${circuit.decisions.rejected?.title || '—'} · aplazada: ${circuit.decisions.postponed?.title || '—'}`,
  `- Repetir la misma decisión no cambia nada: ${circuit.idempotentDecision ? 'sí' : 'NO'}`,
  circuit.edit ? `- Edición «${circuit.edit.title}»: válida ${circuit.edit.validationErrors.length ? 'NO' : 'sí'}, repetida sin cambio ${circuit.edit.repeatedChanged ? 'NO' : 'sí'}, llega al lote ${circuit.edit.editInPublication ? 'sí' : 'NO'}` : '- Edición: sin candidata',
  `- Lote de publicación (simulado): ${circuit.publication.included} propuestas, ${circuit.publication.recordCount} filas, preflight ${circuit.publication.preflight?.canApply ? 'sin errores' : 'con errores'} (${JSON.stringify(circuit.publication.preflight?.operations || {})})`,
  `- Quedan fuera: ${circuit.publication.blocked.length} · rechazada excluida: ${circuit.publication.rejectedExcluded} · aplazada excluida: ${circuit.publication.postponedExcluded}`,
  `- Misma huella en dos simulaciones: ${circuit.publication.idempotentFingerprint ? 'sí' : 'NO'} (${circuit.publication.fingerprint.slice(0, 12)})`,
  `- Secciones que se actualizarían: ${circuit.publication.sections.join(', ')}`,
]
writeFileSync(path.join(out, 'report.md'), `${lines.join('\n')}\n`)
console.log(lines.join('\n'))
if (writes.length) process.exitCode = 1
