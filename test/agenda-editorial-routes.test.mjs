import {test} from 'node:test'
import assert from 'node:assert/strict'
import {buildEditorialRoutes} from '../lib/agenda-editorial-routes.js'
const item=(key,title,timeText,place,extra={})=>({key,title,timeText,place,date:'2026-12-07',scope:'capital',municipality:'Sevilla',category:'devotions',...extra})
const items=[
item('socorro','Besamanos a Nuestra Señora del Socorro','10:00–14:00 y 16:00–21:00','Iglesia del Salvador'),
item('panaderos','Besamanos extraordinario del 425 aniversario','10:00–13:30 y 17:30–21:00','Capilla de San Andrés'),
item('salud','Besamanos a María Santísima de la Salud','10:30–13:45 y 18:15–21:00','Iglesia del Santo Ángel'),
item('soledad','Besamanos a Nuestra Señora de la Soledad','17:00–21:00','Convento de San Buenaventura'),
item('cancelada','Besamanos a María Santísima del Rocío Coronada','17:00–21:00','Santiago',{isCancelled:true}),
]
test('routes use published entries, show estimated time separately and omit cancelled stops',()=>{
  const routes=buildEditorialRoutes({period:'today',today:'2026-12-07',items},new Date('2026-12-07T15:00:00Z'))
  assert.equal(routes.length,1)
  assert.equal(routes[0].stops[0].time,'16:30')
  assert.equal(routes[0].stops[0].publishedTime,items[0].timeText)
  assert.equal(routes[0].stops.length,4)
  assert.ok(routes[0].mapsUrl.includes('travelmode=walking'))
})
test('past stops, mismatched time windows and other dates are not recommended',()=>{
  const routes=buildEditorialRoutes({period:'today',today:'2026-12-07',items},new Date('2026-12-07T18:30:00Z'))
  assert.deepEqual(routes,[])
  assert.deepEqual(buildEditorialRoutes({period:'today',today:'2026-12-08',items},new Date('2026-12-08T08:00:00Z')),[])
})
