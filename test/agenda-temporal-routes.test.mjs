import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

function read(path) {
  return readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
}

test('las tres landings temporales reutilizan la misma Agenda pública', () => {
  for (const [slug, period] of [['hoy', 'today'], ['manana', 'tomorrow'], ['fin-de-semana', 'weekend']]) {
    const source = read(`app/agenda-cofrade/${slug}/page.js`)
    assert.match(source, /getAgendaCofrade/)
    assert.match(source, new RegExp(`period: ['"]${period}['"]`))
    assert.match(source, /AgendaTemporalLanding/)
    assert.match(source, /socialMetadata/)
  }
})

test('la Agenda principal enlaza sus landings temporales canónicas', () => {
  const page = read('app/agenda-cofrade/page.js')
  const nav = read('components/AgendaTemporalNav.js')
  assert.match(page, /AgendaTemporalNav/)
  assert.match(nav, /\/agenda-cofrade\/hoy/)
  assert.match(nav, /\/agenda-cofrade\/manana/)
  assert.match(nav, /\/agenda-cofrade\/fin-de-semana/)
})


test('las landings temporales usan el tablero del día y la navegación por periodos', () => {
  const landing = read('components/AgendaTemporalLanding.js')
  const events = read('components/AgendaTemporalEventList.js')
  const nav = read('components/AgendaTemporalNav.js')
  const boardCss = read('components/AgendaDayBoard.module.css')

  assert.match(landing, /AgendaTemporalEventList/)
  // HC-AGENDA-DIA-06: H1 dentro de la cabecera azul y los periodos como botones.
  assert.match(landing, /<h1 className=\{boardStyles\.headerTitle\}>\{landing\.heading\}<\/h1>/)
  assert.match(landing, /<AgendaTemporalNav active=\{landing\.period\} variant="pills"/)
  assert.ok(landing.indexOf('<AgendaTemporalEventList landing') < landing.indexOf('styles.localGuides'))
  assert.doesNotMatch(landing, /Organiza tu visita|De un vistazo/)
  assert.match(events, /<AgendaBoardExplorer/)
  assert.match(nav, /variant === 'pills'/)
  assert.match(boardCss, /\.periodLinks \{[^}]*overflow-x: auto/)
})


test('la micro UX móvil mantiene targets táctiles y señales de scroll', () => {
  const landing = read('components/AgendaTemporalLanding.js')
  const landingCss = read('components/AgendaTemporalLanding.module.css')
  const navCss = read('components/AgendaTemporalNav.module.css')
  const boardCss = read('components/AgendaDayBoard.module.css')

  assert.match(landing, /Desliza →/)
  assert.match(landingCss, /min-height:44px/)
  assert.match(landingCss, /scrollbar-width:none/)
  assert.match(navCss, /flex:0 0 108px/)
  assert.match(navCss, /min-height:42px/)
  // Pestañas de tipo con desvanecido y botones de periodo de 32px.
  assert.match(boardCss, /mask-image: linear-gradient\(to right, #000 82%, transparent\)/)
  assert.match(boardCss, /\.periodLinks a \{[^}]*min-height: 32px/)
})


test('el tablero distingue el tipo de acto en cada tarjeta y en las pestañas', () => {
  const board = read('components/AgendaDayBoard.js')
  assert.match(board, /data-category=\{item\.category\}/)
  assert.match(board, /data-category=\{value\}/)
  const explorer = read('components/AgendaBoardExplorer.js')
  for (const category of ['processions', 'transfers', 'rosaries', 'romeries', 'devotions', 'concerts']) {
    assert.match(explorer, new RegExp(`\\['${category}', `))
  }
})
