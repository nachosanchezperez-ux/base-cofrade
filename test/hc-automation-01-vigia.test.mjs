import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { classify, extractProposal, findDates, findTimes, toIngestDocument } from '../lib/source-watch/extract.js'
import { discoverFeedLinks, parseFeed, parseWordPressPosts, robotsAllows } from '../lib/source-watch/feeds.js'
import { parseStructuredIngest } from '../lib/ingest/structured/contract.js'

const brotherhood = { type: 'brotherhood', name: 'Hermandad de Prueba' }
const band = { type: 'band', name: 'Banda de Prueba' }
const item = (title, text, published = '2026-12-10', guid = title) => ({ url: `https://example.org/${encodeURIComponent(title)}`, guid, title, text, published })
const opts = { today: '2026-12-15' }

test('fechas en español: largas, con rango, numéricas y año inferido', () => {
  assert.deepEqual(findDates('el viernes 9 de enero', '2026-12-10').map((d) => d.date), ['2027-01-09'])
  assert.deepEqual(findDates('los días 17, 18 y 19 de diciembre', '2026-12-10').map((d) => d.date), ['2026-12-17', '2026-12-19'])
  assert.deepEqual(findDates('del 3 al 7 de marzo de 2027').map((d) => d.date), ['2027-03-03', '2027-03-07'])
  assert.deepEqual(findDates('el 27/12/2026').map((d) => d.date), ['2026-12-27'])
  assert.deepEqual(findDates('el 31 de febrero', '2026-12-10'), [])
})

test('horas: «a las 20:30 h», «20.30 horas», «8 de la tarde»; «a las 3» suelto no cuenta', () => {
  assert.equal(findTimes('a las 20:30 h')[0].time, '20:30')
  assert.equal(findTimes('comenzará 20.30 horas')[0].time, '20:30')
  assert.equal(findTimes('a las 8 de la tarde')[0].time, '20:00')
  assert.deepEqual(findTimes('a las 3'), [])
})

test('clasificación: el título manda y se detectan rectificaciones y cancelaciones', () => {
  assert.equal(classify('Igualá del paso de palio').kind, 'iguala')
  assert.equal(classify('Solemne Quinario').cult, 'Quinario')
  assert.equal(classify('Concierto de Navidad').kind, 'concierto')
  assert.equal(classify('Felicitación', 'Feliz Navidad').kind, 'noticia')
  assert.equal(classify('Besamanos', 'Se suspende el besamanos').change, 'cancelacion')
  assert.equal(classify('Triduo', 'Se aplaza al 20 de diciembre').change, 'rectificacion')
})

test('propuesta de igualá con hermandad, fecha, hora y evidencia literal', () => {
  const proposal = extractProposal(item('Igualá de costaleros', 'Será el viernes 9 de enero a las 21:00 horas en la Casa Hermandad.'), brotherhood, opts)
  assert.equal(proposal.status, 'candidate')
  assert.deepEqual({ tipo: proposal.record.tipo, subtipo: proposal.record.subtipo, fecha: proposal.record.fecha, hora: proposal.record.hora, hermandad: proposal.record.hermandad },
    { tipo: 'iguala', subtipo: 'iguala', fecha: '2027-01-09', hora: '21:00', hermandad: 'Hermandad de Prueba' })
  assert.match(proposal.record.evidencia, /9 de enero/)
})

test('triduo con rango, concierto de banda, pasado, sin fecha y cancelación', () => {
  const cult = extractProposal(item('Solemne Triduo', 'Los días 17, 18 y 19 de diciembre a las 20.30 h.'), brotherhood, opts)
  assert.equal(cult.record.fecha_inicio, '2026-12-17')
  assert.equal(cult.record.fecha_fin, '2026-12-19')
  const concert = extractProposal(item('Concierto de Navidad', 'El 27/12/2026 a las 8 de la tarde.'), band, opts)
  assert.deepEqual(concert.record.bandas, ['Banda de Prueba'])
  assert.equal(extractProposal(item('Rosario de la Aurora', 'El pasado 8 de diciembre celebramos el rosario.'), brotherhood, opts).status, 'past')
  assert.equal(extractProposal(item('Triduo', 'Próximamente informaremos.'), brotherhood, opts).status, 'incomplete')
  const cancelled = extractProposal(item('Besamanos', 'Se suspende el besamanos del 20 de diciembre.'), brotherhood, opts)
  assert.equal(cancelled.status, 'review')
  assert.match(cancelled.reasons.join(' '), /cancelación/)
  assert.equal(extractProposal(item('Igualá', 'El 9 de enero a las 21:00 h.'), band, opts).status, 'incomplete')
})

test('idempotencia: misma publicación → mismo identificador; otra fecha → otro', () => {
  const a = extractProposal(item('Igualá', 'El 9 de enero a las 21:00 h.', '2026-12-10', 'g1'), brotherhood, opts)
  const b = extractProposal(item('Igualá', 'El 9 de enero a las 21:00 h.', '2026-12-10', 'g1'), brotherhood, opts)
  const c = extractProposal(item('Igualá', 'El 16 de enero a las 21:00 h.', '2026-12-10', 'g1'), brotherhood, opts)
  assert.equal(a.id, b.id)
  assert.notEqual(a.id, c.id)
})

test('el documento generado cumple el contrato de Ingesta estructurada', () => {
  const proposals = [
    extractProposal(item('Igualá', 'El 9 de enero a las 21:00 h.'), brotherhood, opts),
    extractProposal(item('Solemne Triduo', 'Del 17 al 19 de diciembre a las 20:30 h.'), brotherhood, opts),
  ]
  const parsed = parseStructuredIngest(JSON.stringify(toIngestDocument(proposals)))
  assert.deepEqual(parsed.errors, [])
  assert.equal(parsed.records.length, 2)
  assert.deepEqual(parsed.records.map((record) => record.kind), ['iguala', 'culto'])
  assert.ok(parsed.records.every((record) => !record.errors?.length), JSON.stringify(parsed.records.map((record) => record.errors)))
})

test('canales: RSS, Atom, WordPress, descubrimiento y robots.txt', () => {
  const rss = '<rss><channel><item><title><![CDATA[Igualá]]></title><link>https://h.es/a</link><guid>g1</guid><pubDate>Wed, 10 Dec 2026 10:00:00 +0000</pubDate><content:encoded><![CDATA[<p>El 9 de enero</p>]]></content:encoded></item></channel></rss>'
  assert.deepEqual(parseFeed(rss)[0], { guid: 'g1', url: 'https://h.es/a', title: 'Igualá', text: 'El 9 de enero', published: '2026-12-10' })
  const atom = '<feed><entry><title>Triduo</title><link href="https://h.es/b"/><id>e1</id><updated>2026-12-11T00:00:00Z</updated><summary>Días 17</summary></entry></feed>'
  assert.equal(parseFeed(atom)[0].url, 'https://h.es/b')
  const wp = parseWordPressPosts([{ id: 7, link: 'https://h.es/c', title: { rendered: 'Concierto &amp; más' }, content: { rendered: '<p>27/12/2026</p>' }, date_gmt: '2026-12-12T09:00:00' }])
  assert.equal(wp[0].title, 'Concierto & más')
  assert.equal(wp[0].guid, 'wp:7')
  assert.deepEqual(discoverFeedLinks('<link rel="alternate" type="application/rss+xml" href="/feed/"><link rel="alternate" type="application/rss+xml" href="/comments/feed/">', 'https://h.es'), ['https://h.es/feed/'])
  assert.equal(robotsAllows('User-agent: *\nDisallow: /wp-json/', '/wp-json/wp/v2/posts'), false)
  assert.equal(robotsAllows('User-agent: *\nDisallow: /wp-admin/\nAllow: /wp-admin/admin-ajax.php', '/feed/'), true)
  assert.equal(robotsAllows('User-agent: HiloCofradeBot\nDisallow: /', '/feed/'), false)
  assert.equal(robotsAllows('', '/'), true)
})

test('el piloto no programa cron, solo lee y reutiliza el motor de Ingesta estructurada', () => {
  const workflow = readFileSync(new URL('../.github/workflows/source-watch-pilot.yml', import.meta.url), 'utf8')
  const script = readFileSync(new URL('../scripts/source-watch/pilot.mjs', import.meta.url), 'utf8')
  assert.doesNotMatch(workflow, /schedule:|cron:/)
  assert.match(workflow, /permissions:\s*\n\s*contents: read/)
  assert.doesNotMatch(script, /\.(insert|upsert|delete|rpc)\(/)
  assert.doesNotMatch(script, /from\([^)]*\)\s*\.update\(/)
  assert.match(script, /computeStructuredReview/)
  // Desde HC-AUTOMATION-02 la lectura vive en el núcleo compartido (lib/source-watch/run.js).
  assert.match(script, /readSources/)
  assert.match(readFileSync(new URL('../lib/source-watch/run.js', import.meta.url), 'utf8'), /robotsAllows/)
  assert.doesNotMatch(script, /OPENAI|anthropic|openai\.com/i)
})

test('una convocatoria con varios pasos y ensayos da un registro por cita, con su paso', async () => {
  const { extractProposals } = await import('../lib/source-watch/extract.js')
  const text = 'Paso de Misterio Igualá: 6 de febrero a las 12:00 h. Primer Ensayo: 18 de febrero a las 21:00 h. Paso del Santísimo Cristo de la Humildad Igualá: 7 de febrero a las 12:00 h.'
  const proposals = extractProposals(item('Convocatoria de igualás y ensayos', text, '2026-12-01'), brotherhood, opts)
  assert.deepEqual(proposals.map((p) => [p.record.subtipo, p.record.fecha, p.record.hora, p.record.paso]), [
    ['iguala', '2027-02-06', '12:00', 'Paso de Misterio'],
    ['ensayo', '2027-02-18', '21:00', 'Paso de Misterio'],
    ['iguala', '2027-02-07', '12:00', 'Paso del Santísimo Cristo de la Humildad'],
  ])
  assert.equal(new Set(proposals.map((p) => p.id)).size, 3)
  assert.ok(proposals.every((p) => p.confidence === 'alta' && p.record.evidencia.length > 10))
})

test('confianza justificada: tipo solo en el cuerpo → baja y a revisión', async () => {
  const { extractProposals } = await import('../lib/source-watch/extract.js')
  const [proposal] = extractProposals(item('Presentación del Anuario', 'Se recoge desde el 17 de diciembre (sábado y domingo de Besamanos).'), brotherhood, opts)
  assert.equal(proposal.status, 'review')
  assert.equal(proposal.confidence, 'baja')
  assert.match(proposal.reasons.join(' '), /solo del texto/)
})

test('la evidencia es literal: conserva tildes y mayúsculas del original', async () => {
  const { extractProposals, normalizeText } = await import('../lib/source-watch/extract.js')
  assert.equal(normalizeText('Igualá Ñ').length, 'Igualá Ñ'.length)
  const [proposal] = extractProposals(item('Solemne Triduo', 'Los días 17, 18 y 19 de diciembre, a las 20:30 h, en la Basílica.'), brotherhood, opts)
  assert.match(proposal.record.evidencia, /Los días 17, 18 y 19 de diciembre/)
})
