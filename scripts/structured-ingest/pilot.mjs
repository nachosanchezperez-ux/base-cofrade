#!/usr/bin/env node
// HC-INGEST-01A · Piloto con documentos reales. SOLO LECTURA.
//
// Ejecuta, para cada documento de test/fixtures/hc-ingest-01a, el mismo circuito
// que el Panel hasta justo antes de guardar nada:
//   contrato → resolución de entidades → duplicados → certificador → lote
// y valida cada fila del lote con las reglas del importador gobernado.
// No inserta, no actualiza y no llama a ninguna API de IA: registra todos los
// hosts contactados y falla si alguno no es Supabase.
//
// Uso (Actions o local con red):
//   node --import ./scripts/structured-ingest/register.mjs scripts/structured-ingest/pilot.mjs --out=pilot-report
// Variables: NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
// (lectura pública: los borradores no se ven).

import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const FIXTURES = path.join(ROOT, 'test', 'fixtures', 'hc-ingest-01a')
const args = Object.fromEntries(process.argv.slice(2).map((arg) => arg.replace(/^--/, '').split('=')))
const outDir = path.resolve(ROOT, args.out || 'pilot-report')

// Registro de red: cualquier host que no sea el de Supabase es un fallo.
const contacted = new Map()
const originalFetch = globalThis.fetch
globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' ? input : input.url)
  contacted.set(url.host, (contacted.get(url.host) || 0) + 1)
  return originalFetch(input, init)
}

const { createClient } = await import('@supabase/supabase-js')
const { parseStructuredIngest } = await import('@/lib/ingest/structured/contract')
const { resolveStructuredReferences, computeStructuredReview } = await import('@/lib/panel/structured-ingestion')
const { validateBulkImportRecord, findBulkImportTargetCollisions } = await import('@/lib/panel/bulk-import-config')

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
if (!url || !key) {
  console.error('Faltan NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.')
  process.exit(2)
}
const supabaseHost = new URL(url).host
const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })

const files = (await readdir(FIXTURES)).filter((file) => !file.startsWith('.') && !file.endsWith('.mjs')).sort()
const results = []
for (const file of files) {
  const started = Date.now()
  const text = await readFile(path.join(FIXTURES, file), 'utf8')
  const parsed = parseStructuredIngest(text)
  const entry = { file, format: parsed.format, parseErrors: parsed.errors, records: parsed.records.length, items: [], batchRows: 0, validationErrors: [], collisions: [], certifier: null, ms: 0 }
  try {
    const resolutions = await resolveStructuredReferences(client, parsed.records)
    const analysis = { document: parsed.document, records: parsed.records, resolutions }
    const review = await computeStructuredReview(client, analysis, {}, { pending: [] })
    entry.certifier = { summary: review.certification.summary, error: review.certification.error || '' }
    entry.batchRows = review.built.records.length
    entry.tables = review.built.records.reduce((acc, record) => ({ ...acc, [record.table]: (acc[record.table] || 0) + 1 }), {})
    entry.drafts = review.built.records.every((record) => !('status' in record.data) || record.data.status === 'draft')
    for (const [position, record] of review.built.records.entries()) {
      const { errors } = validateBulkImportRecord(record)
      if (errors.length) entry.validationErrors.push({ position: position + 1, table: record.table, errors })
    }
    entry.collisions = findBulkImportTargetCollisions(review.built.records)
    entry.items = review.preview.items.map((item) => ({
      index: item.index + 1,
      kind: item.kind,
      title: item.title,
      date: item.date,
      status: item.status,
      included: item.included,
      references: Object.entries(item.refs).flatMap(([, value]) => [value].flat()).filter(Boolean).map((refKey) => {
        const resolution = resolutions[refKey] || {}
        const chosen = (resolution.candidates || []).find((candidate) => candidate.id === resolution.defaultId)
        return { type: resolution.type, name: resolution.name, state: resolution.state, chosen: chosen?.name || '', candidates: (resolution.candidates || []).length, note: resolution.note || '' }
      }),
      blocking: item.blocking,
      duplicates: item.duplicates.map((duplicate) => `${duplicate.level}: ${duplicate.label}`),
      warnings: item.warnings.map((warning) => warning.message),
      certifier: (review.certification.byIndex[item.index] || []).map((issue) => `${issue.priority} ${issue.check}: ${issue.evidence}`),
    }))
  } catch (error) {
    entry.error = error instanceof Error ? `${error.message}\n${error.stack}` : String(error)
  }
  entry.ms = Date.now() - started
  results.push(entry)
  console.log(`${file}: ${entry.records} registros · ${entry.items.filter((item) => item.included).length} incluidos · ${entry.batchRows} filas · ${entry.ms} ms${entry.error ? ` · ERROR ${entry.error.split('\n')[0]}` : ''}`)
}

const foreignHosts = [...contacted.keys()].filter((host) => host !== supabaseHost)
const lines = ['# HC-INGEST-01A · Piloto con documentos reales', '', `Generado: ${new Date().toISOString()} · lectura pública de producción (solo SELECT) · sin IA.`, '']
lines.push(`Hosts contactados: ${[...contacted.entries()].map(([host, count]) => `${host === supabaseHost ? 'Supabase' : host} (${count})`).join(', ') || 'ninguno'}`)
lines.push(foreignHosts.length ? `**FALLO: se contactó con hosts ajenos a Supabase: ${foreignHosts.join(', ')}**` : 'Ninguna llamada fuera de Supabase (ni OpenAI ni otros servicios).', '')
lines.push('| Documento | Formato | Registros | Listos | Revisar | Ya existen | Bloqueados | Filas del lote | Cert. P0/P1/P2 | Validación | ms |', '|---|---|---|---|---|---|---|---|---|---|---|')
for (const entry of results) {
  const count = (status) => entry.items.filter((item) => item.status === status).length
  lines.push(`| ${entry.file} | ${entry.format} | ${entry.records} | ${count('ready')} | ${count('possible')} | ${count('duplicate')} | ${count('blocked')} | ${entry.batchRows} | ${entry.certifier ? `${entry.certifier.summary.P0}/${entry.certifier.summary.P1}/${entry.certifier.summary.P2}` : '—'} | ${entry.error ? 'ERROR' : entry.validationErrors.length ? `${entry.validationErrors.length} errores` : 'OK'} | ${entry.ms} |`)
}
for (const entry of results) {
  lines.push('', `## ${entry.file}`)
  if (entry.error) lines.push('```', entry.error, '```')
  if (entry.parseErrors?.length) lines.push(`Errores del documento: ${entry.parseErrors.join(' · ')}`)
  if (entry.tables) lines.push(`Lote: ${Object.entries(entry.tables).map(([table, count]) => `${table} ${count}`).join(' · ')} · todo en borrador: ${entry.drafts ? 'sí' : 'NO'}`)
  if (entry.certifier?.error) lines.push(`Certificador: ${entry.certifier.error}`)
  for (const item of entry.items) {
    lines.push(`- **${item.index}. ${item.title}** (${item.kind}, ${item.date}) → ${item.status}${item.included ? ' · entra' : ''}`)
    for (const reference of item.references) lines.push(`  - ${reference.type} «${reference.name}»: ${reference.state}${reference.chosen ? ` → ${reference.chosen}` : ''} (${reference.candidates} candidatas)${reference.note ? ` · ${reference.note}` : ''}`)
    for (const message of item.blocking) lines.push(`  - ⛔ ${message}`)
    for (const message of item.duplicates) lines.push(`  - ⧉ ${message}`)
    for (const message of item.warnings) lines.push(`  - ⚠ ${message}`)
    for (const message of item.certifier) lines.push(`  - ✓ ${message}`)
  }
  for (const failure of entry.validationErrors) lines.push(`- Validación fila ${failure.position} (${failure.table}): ${failure.errors.join(' ')}`)
  for (const collision of entry.collisions) lines.push(`- Colisión en ${collision.table}: ${collision.target}`)
}

await mkdir(outDir, { recursive: true })
await writeFile(path.join(outDir, 'pilot.md'), `${lines.join('\n')}\n`)
await writeFile(path.join(outDir, 'pilot.json'), JSON.stringify({ contacted: Object.fromEntries(contacted), results }, null, 2))
console.log(`Informe: ${path.join(outDir, 'pilot.md')}`)
// También en el registro de la ejecución (los artefactos no siempre son accesibles).
console.log(`\n${lines.join('\n')}`)
if (foreignHosts.length || results.some((entry) => entry.error || entry.validationErrors.length)) process.exit(1)
