import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { agendaFrontEditOptions } from '../lib/agenda-front-edit.js'
import { agendaActChanges, agendaActDays, agendaActNeedsReview, firstTimeOf, normalizeAgendaActFields } from '../lib/agenda-act-quick-edit.js'

// HC-AGENDA-LAPIZ-02 · Un lápiz por acto: foto o cartel del acto, foto de la
// imagen titular, escudo y datos.
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const UUID = (n) => `00000000-0000-4000-8000-00000000000${n}`

const cult = {
  id: UUID(1), cultId: UUID(2), brotherhoodId: UUID(3), category: 'devotions', title: 'Besamanos a la Esperanza', organizer: 'Bendición y Esperanza',
  crestPath: '/escudo.png', imageSource: '', relations: [{ kind: 'image', entityId: UUID(4), name: 'Santa María de la Esperanza' }],
}

test('un culto ofrece foto propia, foto de la imagen, escudo y datos', () => {
  const options = agendaFrontEditOptions(cult)
  assert.deepEqual(options.map((option) => option.key), ['act-photo', 'titular-photo', 'crest', 'data'])
  assert.deepEqual(options.map((option) => option.kind || option.type), ['cult', 'image', 'crest', 'cult'])
  assert.equal(options[0].targetId, cult.cultId)
  assert.equal(options[1].targetId, UUID(4))
  assert.equal(options[2].targetId, cult.brotherhoodId)
  assert.equal(options[3].targetId, cult.id)
  assert.match(options[0].label, /^Añadir foto o cartel/)
  assert.match(agendaFrontEditOptions({ ...cult, imageSource: 'event' })[0].label, /^Cambiar/)
})

test('un concierto usa la portada del acto; una salida, su foto de siempre', () => {
  const concert = agendaFrontEditOptions({ id: UUID(5), category: 'concerts', title: 'Candelá de la O', brotherhoodId: UUID(3) })
  assert.deepEqual(concert.map((option) => option.kind || option.type), ['event', 'concert'])
  const outing = agendaFrontEditOptions({ id: UUID(6), category: 'rosaries', title: 'Rosario', brotherhoodId: UUID(3) })
  assert.deepEqual(outing.map((option) => option.kind || option.type), ['outing', 'crest', 'outing'])
  assert.deepEqual(agendaFrontEditOptions({ id: 'x', category: 'devotions', title: 'Sin ids' }), [])
})

test('datos: se limpian, se comprueban y solo se guarda lo que cambia', () => {
  const current = { title: 'Besamanos', description: '', date: '2026-12-15', endDate: '2026-12-18', status: 'announced', placeId: '', placeName: 'Jesús Obrero', timeText: '', startTime: '', endTime: '' }
  const next = normalizeAgendaActFields({ ...current, title: '  Besamanos   a la Esperanza ' }, current, 'cult')
  assert.equal(next.title, 'Besamanos a la Esperanza')
  assert.deepEqual(Object.keys(agendaActChanges(current, next)), ['title'])
  assert.equal(agendaActNeedsReview(current, next), false)
  assert.equal(agendaActNeedsReview(current, { ...next, status: 'suspended' }), true)
  assert.throws(() => normalizeAgendaActFields({ ...current, endDate: '2026-12-01' }, current, 'cult'), /anterior/)
  assert.throws(() => normalizeAgendaActFields({ ...current, title: '' }, current, 'cult'), /título/)
  assert.throws(() => normalizeAgendaActFields({ ...current, startTime: '25:00' }, current, 'outing'), /19:30/)
})

test('horario por día: uno por fecha y la primera hora como inicio', () => {
  const days = agendaActDays('2026-12-15', '2026-12-18', [{ celebration_date: '2026-12-17', time_text: '11:30–13:30 y 17:30–19:30 h' }])
  assert.deepEqual(days.map((day) => day.date), ['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'])
  assert.equal(days[2].timeText, '11:30–13:30 y 17:30–19:30 h')
  assert.equal(firstTimeOf('11:30–13:30 y 17:30–19:30 h'), '11:30:00')
  assert.equal(firstTimeOf('9:00 Misa'), '09:00:00')
  assert.equal(firstTimeOf('Tras la Misa'), null)
})

test('las acciones exigen editor, no redirigen y dejan auditoría', () => {
  for (const path of ['app/panel/(protected)/agenda/acto-datos-actions.js', 'app/panel/(protected)/agenda/foto-culto-actions.js']) {
    const actions = read(path)
    assert.match(actions, /^'use server'/)
    assert.doesNotMatch(actions, /requirePanel(User|Editor)\(|redirect\(/)
    assert.match(actions, /panelEditor\(\{ editing: false \}\)/)
    assert.match(actions, /from\('audit_log'\)\.insert/)
    assert.match(actions, /revalidateAgendaPhotos\(\)/)
  }
  const data = read('app/panel/(protected)/agenda/acto-datos-actions.js')
  // Fecha o estado: motivo, fuente y revisión, como en el Panel.
  assert.match(data, /scheduleChangePayload\(review, context\.record/)
  // Sin pisar un cambio ajeno.
  assert.match(data, /\.eq\('updated_at', context\.record\.updated_at\)/)
  assert.match(read('components/panel/FrontPhotoSheet.js'), /cult: \{\n\s+label: 'Foto o cartel del culto'/)
  assert.match(read('components/AgendaFrontEdit.js'), /hasPanelSessionCookie\(document\.cookie\)/)
})
