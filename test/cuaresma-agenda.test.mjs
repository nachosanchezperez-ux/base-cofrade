import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { cuaresmaSeason, easterSunday } from '../lib/cuaresma-season.js'
import { agendaPeriodRange, buildAgendaTemporalLanding } from '../lib/agenda-temporal-landing.js'

test('Cuaresma 2027 se anuncia antes de Navidad y termina en vísperas', () => {
  assert.equal(easterSunday(2027), '2027-03-28')
  assert.deepEqual(cuaresmaSeason('2026-12-08'), { year: 2027, start: '2027-02-10', end: '2027-03-20', visible: true })
  assert.deepEqual(agendaPeriodRange('cuaresma','2027-03-01'), ['2027-03-01','2027-03-20'])
  assert.equal(cuaresmaSeason('2027-03-21').year, 2028)
  assert.equal(cuaresmaSeason('2027-03-21').visible, false)
})

test('Calendario de Cuaresma: quinario día a día, una convocatoria y sin otros periodos', () => {
  const defaults = { isUpcoming:true, isCancelled:false, municipality:'Sevilla',scope:'capital',category:'devotions',startTime:'20:00' }
  const items = [
    {...defaults,id:'quinario',key:'devotions:quinario',title:'Quinario',date:'2027-02-11',endDate:'2027-02-15'},
    {...defaults,id:'antes',date:'2027-01-05'},
    {...defaults,id:'despues',date:'2027-03-21'},
  ]
  const landing = buildAgendaTemporalLanding({ period:'cuaresma',items,today:'2026-12-08',now:new Date('2026-12-08T12:00:00Z') })
  assert.equal(landing.path,'/agenda-cofrade/cuaresma')
  assert.equal(landing.count,1)
  assert.equal(landing.items.length,5)
  assert.equal(landing.temporalCoverage,'2027-02-10/2027-03-20')
  assert.match(landing.summary,/febrero/)
  assert.ok(landing.related.some(entry => entry.href === '/igualas-y-ensayos'))
  // La vía crucis de la provincia (#1607) se integra como sección relacionada, no como página aislada.
  assert.ok(landing.related.some(entry => entry.href === '/agenda-cofrade/via-crucis'))
})

test('Página permanente enlazada e indexable', () => {
  const page = readFileSync(new URL('../app/agenda-cofrade/cuaresma/page.js',import.meta.url),'utf8')
  const sitemap = readFileSync(new URL('../app/sitemap.js',import.meta.url),'utf8')
  assert.match(page,/getAgendaCofrade/)
  assert.match(page,/socialMetadata/)
  assert.match(sitemap,/agenda-cofrade\/cuaresma/)
})
