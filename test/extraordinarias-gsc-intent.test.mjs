import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

function read(path) {
  return readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
}

test('Extraordinarias alinea el title con la consulta principal observada en GSC', () => {
  const seo = read('lib/seo-calendar.js')
  const page = read('app/extraordinarias/page.js')

  // 03/12/2026: calendario de Andalucía conservando la consulta «Extraordinarias Sevilla».
  assert.match(seo, /Extraordinarias Sevilla y Andalucía \$\{year\}/)
  assert.match(seo, /Procesiones y salidas extraordinarias de Sevilla y Andalucía en \$\{year\}:/)
  assert.match(page, /Salidas extraordinarias \{currentYear\} en Sevilla y Andalucía/)
  assert.match(page, /Sevilla capital y provincia al detalle/)
})

test('las fichas extraordinarias incorporan la Hermandad cuando aporta intención de búsqueda', () => {
  const page = read('app/extraordinarias/[slug]/page.js')

  assert.match(page, /function shortBrotherhoodName/)
  assert.match(page, /const eventLead = brotherhood && !titleIncludesBrotherhood/)
  // El título SEO usa la regla común de actos (lib/agenda-event-seo.js), que
  // añade la Hermandad como contexto cuando no está ya en el título.
  assert.match(page, /agendaEventSeoTitle\(\{[\s\S]*brotherhoodName: item\.brotherhoodName/)
})

test('cada tarjeta de Extraordinarias enlaza a la ficha pública de su Hermandad', () => {
  const directory = readFileSync(new URL('../components/ExtraordinaryDirectory.js', import.meta.url), 'utf8')
  assert.match(directory, /outing\.brotherhoodHref \? \(\s*<Link className=\{styles\.organizer\} href=\{outing\.brotherhoodHref\} prefetch=\{false\} onClick=\{\(\) => trackExtraordinaryBrotherhood\(outing\)\}/)
  assert.match(directory, /: <strong className=\{styles\.organizer\}>\{outing\.brotherhoodName\}<\/strong>/)
  assert.match(directory, /link_context: 'agenda_extraordinarias'/)
  const data = readFileSync(new URL('../lib/supabase/extraordinary-directory.js', import.meta.url), 'utf8')
  assert.match(data, /brotherhoodHref: publicBrotherhoodHref\(entityById\.get\(item\.brotherhood_entity_id\)\)/)
})
