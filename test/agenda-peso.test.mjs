import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compactCrewEventForClient } from '../lib/crew-event-client.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('igualás: al cliente solo viaja lo que se pinta o se filtra', () => {
  const event = compactCrewEventForClient({
    id: 'a', anchor: 'convocatoria-a', detailHref: '/igualas-y-ensayos/a', title: 'Igualá', eventType: 'iguala', eventTypeLabel: 'Igualá',
    date: '2026-12-05', monthKey: '2026-12', monthLabel: 'DICIEMBRE', startTime: '21:00', endTime: '', timeText: '21:00',
    eventStatus: 'announced', urgencyLabel: '', isUpcoming: true, isPast: false,
    brotherhoodId: 'h', brotherhoodName: 'Hermandad', brotherhoodHref: '/hermandades/h', crestPath: '/e.png',
    municipalityId: 'm', municipality: 'Sevilla', location: 'Casa hermandad',
    summary: 'largo', description: 'largo', requirements: 'largo', publicNotes: 'x', updatedAt: 'x', placeName: 'x', locationText: 'x',
    dateParts: { day: '05', month: 'DIC', year: '2026', label: 'x', weekdayLabel: 'Sábado, 5 de diciembre' },
    steps: [{ id: 's', name: 'Paso', href: '/pasos/s', isPrimary: true, notes: 'nota' }],
    agents: [{ id: 'c', name: 'Capataz', roleName: 'Capataz', href: '/autores/c', isPrimary: true, notes: 'nota' }],
  })
  for (const key of ['summary', 'description', 'requirements', 'publicNotes', 'updatedAt', 'placeName', 'locationText']) assert.equal(key in event, false, key)
  assert.deepEqual(event.dateParts, { day: '05', month: 'DIC', year: '2026', weekdayLabel: 'Sábado, 5 de diciembre' })
  assert.deepEqual(event.steps, [{ id: 's', name: 'Paso', href: '/pasos/s', isPrimary: true }])
  assert.deepEqual(event.agents, [{ id: 'c', name: 'Capataz', roleName: 'Capataz', href: '/autores/c', isPrimary: true }])
  assert.equal(event.isPast, false)
  assert.equal(event.location, 'Casa hermandad')
  assert.deepEqual(compactCrewEventForClient({ id: 'b' }).steps, [])
})

test('igualás: la página pasa las convocatorias compactas y solo la primera parte (HC-MOBILE-AGENDA-01)', () => {
  const page = read('app/igualas-y-ensayos/page.js')
  assert.match(page, /crewDirectoryInitialView\(events\.map\(compactCrewEventForClient\)/)
  assert.match(page, /events=\{initialView\.events\} summary=\{initialView\.summary\} dataUrl="\/api\/igualas-y-ensayos"/)
  assert.match(read('app/api/igualas-y-ensayos/route.js'), /events\.map\(compactCrewEventForClient\)/)
})

test('escudos y miniaturas de las listas sin el srcset de 16 anchos', () => {
  const crew = read('components/CrewEventDirectory.js')
  assert.doesNotMatch(crew, /sizes="78px"|sizes="150px"/)
  // Filas del tablero: el escudo va en <img> de 36×40, sin srcset.
  assert.match(read('components/AgendaDayBoard.js'), /<img className=\{styles\.rowCrest\} src=\{crest\} alt="" loading="lazy" width="36" height="40" \/>/)
})
