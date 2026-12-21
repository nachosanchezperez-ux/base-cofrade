// HC-AUTOMATION-06 · Propuestas del vigía en Automatizaciones: resumen, orden y cierre.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { countsLine, splitWatchDocuments, summarizeWatchDocument } from '../lib/panel/source-watch-documents.js'

const NOW = new Date('2026-12-18T22:00:00Z')
const row = (id, status, created, outcomes = ['nueva'], extra = {}) => ({ id, status, created_at: created, source_title: `Vigía · H${id}`, vigia: { outcomes, source: `https://h${id}.example/post` }, src: { title: `Post ${id}`, url: `https://h${id}.example/post` }, ...extra })

test('A6 · resumen de una propuesta: entidad, citas, tipos de cambio y antigüedad', () => {
  const doc = summarizeWatchDocument(row('1', 'review', '2026-12-01T10:00:00Z', ['nueva', 'rectificacion', 'nueva', 'cancelacion']), NOW)
  assert.equal(doc.owner, 'H1')
  assert.equal(doc.records, 4)
  assert.deepEqual(doc.counts, { nueva: 2, rectificacion: 1, cancelacion: 1 })
  assert.equal(doc.ageDays, 17)
  assert.equal(doc.stale, true)
  assert.equal(doc.href, '/panel/datos/ingestion/estructurada/1')
  assert.equal(countsLine(doc), '4 citas · 1 rectificación · 1 cancelación')
})

test('A6 · aplicada: cerrada, con publicadas y nunca «sin revisar»', () => {
  const doc = summarizeWatchDocument(row('2', 'applied', '2026-11-01T10:00:00Z', Array(8).fill('nueva'), { applied: 8 }), NOW)
  assert.equal(doc.open, false)
  assert.equal(doc.stale, false)
  assert.equal(doc.statusLabel, 'Aplicada')
  assert.equal(countsLine(doc), '8 citas · 8 publicadas')
})

test('A6 · en revisión primero (las más antiguas arriba) y después las cerradas, recientes primero', () => {
  const { open, closed } = splitWatchDocuments([
    row('a', 'review', '2026-12-17T10:00:00Z'), row('b', 'applied', '2026-12-10T10:00:00Z'),
    row('c', 'review', '2026-12-12T10:00:00Z'), row('d', 'discarded', '2026-12-15T10:00:00Z'),
  ], NOW)
  assert.deepEqual(open.map((doc) => doc.id), ['c', 'a'])
  assert.deepEqual(closed.map((doc) => doc.id), ['d', 'b'])
})

test('A6 · la página no descarga el texto ni los registros de las propuestas y reutiliza el descarte de Ingesta', () => {
  const page = readFileSync(new URL('../app/panel/(protected)/datos/automatizaciones/page.js', import.meta.url), 'utf8')
  const select = page.match(/from\('document_imports'\)\.select\('([^']+)'\)/)[1]
  assert.doesNotMatch(select, /input_text|analysis(?!->)|records/)
  assert.match(page, /eq\('analysis->document->>origin', 'vigia'\)/)
  const client = readFileSync(new URL('../app/panel/(protected)/datos/automatizaciones/WatchDocuments.js', import.meta.url), 'utf8')
  assert.match(client, /discardStructuredImportAction/)
  assert.match(client, /window\.confirm/)
})
