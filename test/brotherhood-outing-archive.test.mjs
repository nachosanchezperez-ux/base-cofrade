import test from 'node:test'
import assert from 'node:assert/strict'
import { groupBrotherhoodOutingArchive, penitenceArchiveDay } from '../lib/brotherhood-outing-archive.js'

const outing = (id, fecha, extra={}) => ({id,fecha,tipo:'Estación de Penitencia',caracter:'Ordinaria',nombre:'Estación de Penitencia',...extra})
test('El Valle has one celebration with both historical editions', () => {
  const groups=groupBrotherhoodOutingArchive([outing('2026','2026-04-02'),outing('2027','2027-03-25')])
  assert.equal(groups.length,1)
  assert.equal(groups[0].day,'Jueves Santo')
  assert.deepEqual(groups[0].entries.map(x=>x.id),['2027','2026'])
})
test('Coria Tuesday and Saturday remain separate', () => {
  const groups=groupBrotherhoodOutingArchive([outing('t26','2026-03-31'),outing('t27','2027-03-23'),outing('s26','2026-04-04'),outing('s27','2027-03-27')])
  assert.equal(groups.length,2)
  assert.deepEqual(groups.map(g=>g.day),['Martes Santo','Sábado Santo'])
})
test('ambiguous Friday, same-year outings and extraordinary entries are not combined', () => {
  assert.equal(penitenceArchiveDay(outing('f','2027-03-26')), '')
  assert.equal(penitenceArchiveDay(outing('m','2027-03-26',{diaLiturgico:'Madrugada'})), 'Madrugá')
  assert.equal(groupBrotherhoodOutingArchive([outing('a','2027-03-25'),outing('b','2027-03-25'),outing('c','2026-04-02'),outing('d','2026-04-02',{caracter:'Extraordinaria'})]).length,3)
})
