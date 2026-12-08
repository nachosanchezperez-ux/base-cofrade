import test from 'node:test'
import assert from 'node:assert/strict'
import { homePendingAgendaItems, homePendingAgendaItem } from '../lib/home-agenda-expiry.js'
import { buildHomeTemporalAgenda } from '../lib/home-temporal-agenda.js'
import { buildHomeAgendaTypes } from '../lib/home-agenda-types.js'
import { homeInmaculadaHighlight } from '../lib/inmaculada-route.js'

const date = '2026-12-08'
const now = new Date('2026-12-08T15:00:00+01:00')
const event = (id, timeText, category='concerts', extra={}) => ({ id, key:id, title:'Inmaculada '+id, date, timeText, category, isUpcoming:true, ...extra })
test('homepage drops punctual events after their start, keeps known ongoing or future ones', () => {
  const items = [event('past','12:30'),event('ongoing','11:00–19:00'),event('finished','11:00–15:00'),event('future','17:00'),event('unknown','Hora por confirmar')]
  assert.deepEqual(homePendingAgendaItems(items,now).map(x=>x.id),['ongoing','future','unknown'])
})
test('split hours keep the afternoon visit available', () => {
  const item=event('split','10:00–14:00 y 17:00–20:00','devotions')
  assert.ok(homePendingAgendaItem(item,now))
  assert.equal(homePendingAgendaItem(item,new Date('2026-12-08T20:00:00+01:00')),null)
})
test('multiday cult moves to next available day, without retaining expired first day', () => {
  const item=event('v','', 'devotions', {endDate:'2026-12-09',daySchedules:[{celebrationDate:date,timeText:'10:00–13:00'},{celebrationDate:'2026-12-09',timeText:'11:00–19:00'}]})
  const pending=homePendingAgendaItem(item,now)
  assert.equal(pending.date,'2026-12-09')
  assert.equal(pending.startTime,'11:00')
})
test('overnight procession is not removed until its published return', () => {
  const item=event('night','23:00–01:00','processions',{startTime:'23:00',endTime:'01:00'})
  assert.ok(homePendingAgendaItem(item,new Date('2026-12-09T00:30:00+01:00')))
  assert.equal(homePendingAgendaItem(item,new Date('2026-12-09T01:00:00+01:00')),null)
})
test('homepage projections remove past events from temporal, types and seasonal card', () => {
  const pending=homePendingAgendaItems([event('past','12:00','processions'),event('later','18:00','processions')],now)
  assert.deepEqual(buildHomeTemporalAgenda({items:pending,today:date,now}).remainingTodayItems.map(x=>x.id),['later'])
  assert.equal(buildHomeAgendaTypes({items:pending,today:date,now}).outings[0].total,1)
  assert.equal(homeInmaculadaHighlight(pending,date).outings.length,1)
})
