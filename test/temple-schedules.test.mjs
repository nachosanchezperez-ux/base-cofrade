import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const migrationUrl = new URL(
  '../supabase/migrations_archive/post-first-edition-editorial/20260901135411_documenta_horarios_templos_septiembre_2026.sql',
  import.meta.url,
)

async function source(path) {
  return readFile(new URL(`../${path}`, import.meta.url), 'utf8')
}

test('los cuatro horarios quedan documentados sin abrir esquema nuevo', async () => {
  const migration = await readFile(migrationUrl, 'utf8')

  for (const slug of [
    'parroquia-de-la-milagrosa-sevilla',
    'capilla-de-la-piedad-sevilla',
    'capilla-virgen-de-la-estrella-sevilla',
    'basilica-del-santisimo-cristo-de-la-expiracion-sevilla',
  ]) {
    assert.match(migration, new RegExp(slug))
  }

  assert.match(migration, /opening_hours_verified_at/)
  assert.match(migration, /date '2026-09-01'/)
  assert.match(migration, /Despacho parroquial/)
  assert.match(migration, /Exposición del Santísimo/)
  assert.match(migration, /source_links/)
  assert.doesNotMatch(migration, /\b(create|alter|drop)\s+(table|policy|view|function|index)\b/i)
  assert.doesNotMatch(migration, /update\s+public\.entities[\s\S]*?set[\s\S]*?status\s*=/i)
})

test('la ficha presenta sede y «Visita el templo» dentro del nuevo De un vistazo', async () => {
  const [overview, visit, today, visitStyles, scheduleStyles, overviewStyles, balanceStyles] = await Promise.all([
    source('components/BrotherhoodOverviewV2.js'),
    source('components/TempleVisit.js'),
    source('components/TempleVisitToday.js'),
    source('components/TempleVisit.module.css'),
    source('components/BrotherhoodOverviewSchedule.module.css'),
    source('components/BrotherhoodOverviewV2.module.css'),
    source('components/BrotherhoodOverviewBalance.module.css'),
  ])

  assert.match(overview, /De un vistazo/)
  assert.match(overview, /La Hermandad durante el año/)
  assert.match(overview, /Sede canónica/)
  assert.match(overview, /Sede canónica, horarios y visita/)
  assert.match(overview, /<TempleVisit seat=\{seat\} \/>/)
  assert.match(overview, /Cómo llegar/)
  assert.match(overview, /BrotherhoodOverviewBalance\.module\.css/)
  assert.match(overview, /balanceStyles\.balancedGrid/)
  assert.match(overview, /balanceStyles\.seatActionsBalanced/)
  assert.match(overview, /!publicText\(seat\.direccion\) && seat\.localidad/)

  // Bloque «Visita el templo»: estructurado o, si no, el texto publicado.
  assert.match(visit, /Visita el templo/)
  assert.match(visit, /Sede · Horario del templo/)
  assert.match(visit, /seat\?\.horarioApertura/)
  assert.match(visit, /scheduleLines\(text\)/)
  assert.match(visit, /scheduleEntries/)
  assert.match(visit, /scheduleLineParts/)
  assert.match(visit, /highlightedSchedule/)
  assert.match(visit, /scheduleStyles\.days/)
  assert.match(visit, /scheduleStyles\.time/)
  assert.match(visit, /<details className=\{styles\.week\} open=\{!reliable\}>/)
  assert.match(visit, /Horario semanal/)
  assert.match(visit, /Comprobado el /)
  assert.match(visit, /Fuente: /)
  assert.doesNotMatch(visit, /styles\.timeChip|scheduleStyles\.timeChip/)
  assert.match(today, /^'use client'/)
  assert.match(today, /todayReliability/)
  assert.match(today, /Abierto ahora/)
  assert.match(visitStyles, /var\(--brotherhood-dark, var\(--brotherhood-primary/)
  assert.match(visitStyles, /\.week summary \{[\s\S]*?min-height: 48px/)
  assert.doesNotMatch(visitStyles, /font-size: (?:[0-9]|10)px/, 'textos legibles: nada por debajo de 11 px')

  assert.match(scheduleStyles, /\.hero \{[\s\S]*?background: var\(--brotherhood-dark, var\(--brotherhood-primary/)
  assert.doesNotMatch(scheduleStyles, /\.hero \{[\s\S]*?background: #17324d/)
  assert.match(scheduleStyles, /\.hero \{[\s\S]*?inset 3px 0 var\(--brotherhood-secondary/)
  assert.match(scheduleStyles, /\.row \{[\s\S]*?grid-template-columns: minmax\(128px, \.58fr\) minmax\(0, 1\.82fr\)/)
  assert.match(scheduleStyles, /\.entry \{[\s\S]*?grid-template-columns: minmax\(108px, \.7fr\) minmax\(0, 1\.5fr\)/)
  assert.match(scheduleStyles, /\.time \{[^}]*font-weight: 850/)
  assert.doesNotMatch(scheduleStyles, /\.time \{[^}]*(?:background|border-radius|display:\s*inline-flex)/)
  assert.match(scheduleStyles, /@media \(max-width: 620px\)[\s\S]*?\.row \{[\s\S]*?grid-template-columns: 1fr/)
  assert.match(scheduleStyles, /@media \(max-width: 620px\)[\s\S]*?\.entry \{[\s\S]*?grid-template-columns: 1fr/)
  assert.match(overviewStyles, /\.seatActions a \{[\s\S]*?min-height: 44px/)
  assert.match(overviewStyles, /\.seatActions a:focus-visible/)

  assert.match(balanceStyles, /\.balancedGrid \{[\s\S]*?grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/)
  assert.match(balanceStyles, /\.seatBalanced \{[\s\S]*?display: flex[\s\S]*?flex-direction: column/)
  assert.match(balanceStyles, /\.seatActionsBalanced \{[\s\S]*?margin-top: auto/)
  assert.match(balanceStyles, /\.identityFactsBalanced\[data-count='2'\][\s\S]*?1\.7fr/)
  assert.match(balanceStyles, /\.identityFactsBalanced > div:not\(:first-child\)[\s\S]*?align-content: center/)
  assert.match(balanceStyles, /\.seatBalanced > \.seatIdentity:nth-child\(2\):nth-last-child\(2\)[\s\S]*?margin-top: auto/)
  assert.match(balanceStyles, /\.seatHistoryBalanced article:only-child[\s\S]*?grid-column: 1 \/ -1/)
  assert.match(balanceStyles, /\.seatHistoryBalanced article:only-child[\s\S]*?grid-template-areas:/)
  assert.match(balanceStyles, /@media \(min-width: 1120px\)[\s\S]*?\.seatHistoryBalanced > div[\s\S]*?repeat\(2/)
  assert.match(balanceStyles, /@media \(max-width: 900px\)[\s\S]*?\.seatBalanced \{[\s\S]*?display: block/)
  assert.match(balanceStyles, /@media \(max-width: 620px\)[\s\S]*?\.seatHistoryBalanced article:only-child[\s\S]*?grid-template-columns: 1fr/)
})

test('un rango compacto no se confunde con una etiqueta de días', async () => {
  const overview = await source('components/TempleVisit.js')
  const start = overview.indexOf('function scheduleEntries')
  const end = overview.indexOf('\n\nfunction scheduleLineParts', start)
  const scheduleEntries = runInNewContext(`(${overview.slice(start, end)})`)

  assert.equal(
    JSON.stringify(scheduleEntries('18:30–20:30').map(({ days, detail }) => ({ days, detail }))),
    JSON.stringify([{ days: '', detail: '18:30–20:30' }]),
  )

  assert.equal(
    JSON.stringify(scheduleEntries('Lunes a sábado, 18:00–20:00; domingos, 10:00–12:00').map(({ days, detail }) => ({ days, detail }))),
    JSON.stringify([{ days: '', detail: 'Lunes a sábado, 18:00–20:00; domingos, 10:00–12:00' }]),
  )
})

test('misas conserva la temporada dentro del nombre del bloque', async () => {
  const overview = await source('components/TempleVisit.js')
  const start = overview.indexOf('function scheduleLineParts')
  const end = overview.indexOf('\n\nfunction scheduleLines', start)
  const scheduleLineParts = runInNewContext(`(${overview.slice(start, end)})`)

  assert.deepEqual(
    JSON.parse(JSON.stringify(scheduleLineParts('Misas · Invierno · Lunes a sábado: 19:30'))),
    { label: 'Misas · Invierno', value: 'Lunes a sábado: 19:30' },
  )
})

test('el horario elimina etiquetas repetidas sin perder días ni horas', async () => {
  const overview = await source('components/TempleVisit.js')
  const start = overview.indexOf('function scheduleLineParts')
  const end = overview.indexOf('\n\nfunction scheduleLines', start)
  const scheduleLineParts = runInNewContext(`(${overview.slice(start, end)})`)

  assert.deepEqual(
    JSON.parse(JSON.stringify(scheduleLineParts('Apertura · Apertura: Lunes a viernes, 10:00–13:00'))),
    { label: 'Apertura', value: 'Lunes a viernes, 10:00–13:00' },
  )
})

test('el modo lectura no pisa los colores de «Visita el templo»', async () => {
  const reading = await source('components/BrotherhoodReadingLayout.module.css')
  assert.doesNotMatch(reading, /__seatCard'\]\) h3/)
  assert.doesNotMatch(reading, /__seatCard'\]\) p\b/)
  assert.match(reading, /__seatIdentity'\]\) h3/)
})

test('«Visita el templo» no repite el motivo ni el tipo de horario', async () => {
  const [visit, today] = await Promise.all([source('components/TempleVisit.js'), source('components/TempleVisitToday.js')])
  assert.doesNotMatch(today, /slot\.exception \|\| slot\.note/)
  assert.match(visit, /function exceptionSlotsText/)
  assert.match(visit, /skipToday=\{reliable\}/)
})

test('«Hoy en el templo» va bajo la portada en las dos fichas y despliega el bloque', async () => {
  const [chapters, reading, line, today] = await Promise.all([
    source('components/BrotherhoodChaptersLayout.js'),
    source('components/BrotherhoodReadingLayout.js'),
    source('components/TempleTodayLine.js'),
    source('components/TempleVisitToday.js'),
  ])
  assert.match(chapters, /<p className=\{styles\.lead\}>\{intro\}<\/p><\/div> : null\}\n[\s\S]{0,140}<TempleTodayLine seat=\{h\.sedeDetalle\}/)
  assert.match(reading, /<TempleTodayLine seat=\{h\.sedeDetalle\}/)
  assert.match(line, /^'use client'/)
  assert.match(line, /if \(!summary\) return null/)
  assert.match(line, /node\.tagName === 'DETAILS'\) node\.open = true/)
  assert.match(line, /href="#visita-el-templo"/)
  // Dentro del bloque, el estado va antes que la fecha.
  assert.ok(today.indexOf('styles.status}') < today.indexOf('styles.todayHeader'))
})
