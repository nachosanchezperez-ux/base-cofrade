import {test} from 'node:test'
import assert from 'node:assert/strict'
import {groupAgendaDays, groupHomePasacalles, pasacallesProgramme} from '../lib/agenda-day-groups.js'
const bands = ['Los Gitanos','San Juan Evangelista','Sol','Sangre','Jesús Nazareno','Centuria Juvenil','Rocío']
const times = ['12:30','13:00','13:30','14:00','17:00','18:00','19:00']
const items = bands.map((name, i) => ({key: 'concerts:'+i, title:'Pasacalles de la Inmaculada · '+name,date:'2026-12-08',category:'concerts',municipality:'Sevilla',startTime:times[i],bands:[{name,href:'/bandas/'+i}]}))
test('groups seven separate acts into one agenda card and one home card', () => {
  assert.equal(groupAgendaDays(items)[0].entries.length, 1)
  assert.equal(groupHomePasacalles(items).length, 1)
  assert.deepEqual(groupHomePasacalles(items)[0].jointProgramme.map(p=>p.time), times)
  assert.deepEqual(pasacallesProgramme(items).map(p=>p.href), bands.map((_,i)=>'/bandas/'+i))
})
test('keeps unrelated concerts separate and last act grouped', () => {
  const other = {...items[0], key:'other',title:'Concierto de Navidad'}
  assert.equal(groupHomePasacalles([items[0],other,items[1]]).length, 2)
  assert.equal(groupAgendaDays([items[6]])[0].entries[0].kind, 'joint')
})
