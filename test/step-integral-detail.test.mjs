import test from 'node:test'
import assert from 'node:assert/strict'
import { stepEventTimeline } from '../lib/step-linked-events.js'
import { readFileSync } from 'node:fs'

const christ = { id: 'c', slug: 'santisimo-cristo-aguas-sevilla', nombre: 'Cristo de las Aguas' }
const mary = { id: 'm', slug: 'nuestra-madre-senora-mayor-dolor-las-aguas', nombre: 'Virgen del Mayor Dolor' }
const outing = { id: 'o', title: 'Vía Crucis a San Jacinto', character: 'extraordinary', status: 'published', event_status: 'held', outing_date: '2025-09-13', year: 2025, slug: 'las-aguas-via-crucis' }

test('Las Aguas: un solo acto con las dos imágenes; no se atribuye al Consejo ni a otro paso', () => {
  const links = [{ outing_id: 'o', entity_id: 'c', role: 'processional_image' }, { outing_id: 'o', entity_id: 'm', role: 'processional_image' }, { outing_id: 'o', entity_id: 'm', role: 'processional_image' }]
  const items = stepEventTimeline({ stepId: 'paso', images: [christ, mary], brotherhoodSlug: 'las-aguas-sevilla', links, outings: [outing] })
  assert.equal(items.length, 1)
  assert.equal(items[0].isCouncil, false)
  assert.equal(items[0].step, false)
  assert.deepEqual(items[0].participants.map(p => p.id), ['c','m'])
  assert.equal(stepEventTimeline({ stepId: 'palio', images: [{ id: 'guadalupe', slug: 'guadalupe', nombre: 'Guadalupe' }], brotherhoodSlug: 'las-aguas-sevilla', links, outings: [outing] }).length, 0)
})
test('Consejo: se usa la imagen precisa, no la hermandad completa', () => {
  const hiniesta = { id: 'buena-muerte', slug: 'santisimo-cristo-buena-muerte-hiniesta', nombre: 'Buena Muerte' }
  const items = stepEventTimeline({ stepId: 'misterio', images: [hiniesta], brotherhoodSlug: 'hermandad-hiniesta-sevilla' })
  assert.equal(items[0].year, 2026)
  assert.equal(items[0].status, 'Celebrado')
  assert.equal(items[0].step, false)
  assert.equal(stepEventTimeline({ stepId: 'palio', images: [{ id:'virgen', slug:'hiniesta', nombre:'Hiniesta' }], brotherhoodSlug:'hermandad-hiniesta-sevilla' }).length, 0)
  assert.equal(stepEventTimeline({ stepId: 'otra', images: [hiniesta], brotherhoodSlug: 'hermandad-de-los-estudiantes-sevilla' }).length, 0)
})
test('Consejo designado, sin traslado y deduplicado contra salida canónica', () => {
  const corona = { id:'corona', slug:'santisimo-cristo-corona-sevilla', nombre:'Cristo de la Corona' }
  let items = stepEventTimeline({ stepId:'p', images:[corona], brotherhoodSlug:'cristo-de-la-corona' })
  assert.equal(items[0].status,'Celebrado sin traslado')
  assert.equal(items[0].step,false)
  const exaltacion = { id:'exaltacion', slug:'santisimo-cristo-exaltacion-sevilla', nombre:'Cristo de la Exaltación' }
  items = stepEventTimeline({stepId:'p',images:[exaltacion],brotherhoodSlug:'hermandad-de-la-exaltacion-sevilla'})
  assert.equal(items[0].status,'Designada')
  assert.equal(items[0].date,'2027-02-15')
  items = stepEventTimeline({stepId:'p',images:[exaltacion],brotherhoodSlug:'hermandad-de-la-exaltacion-sevilla',
    links:[{outing_id:'via',entity_id:'exaltacion',role:'presiding_image'}],
    outings:[{...outing,id:'via',title:'Vía Crucis del Consejo de Hermandades',outing_type:'Vía Crucis',year:2027,outing_date:'2027-02-15',event_status:'announced'}]})
  assert.equal(items.length,1)
  assert.equal(items[0].status,'Designada')
})
test('no se muestran actos ordinarios, borradores ni personas ajenas a la composición', () => {
  const links=[{outing_id:'o',entity_id:'c',role:'processional_image'}]
  for (const other of [{...outing,status:'draft'}, {...outing,character:'ordinary'}]) {
    assert.equal(stepEventTimeline({stepId:'p',images:[christ],links,outings:[other]}).length,0)
  }
})
test('vista integral en el único capítulo Inicio y enlaces de imagen secundarios', () => {
  const page = readFileSync(new URL('../app/pasos/[slug]/page.js',import.meta.url),'utf8')
  assert.equal((page.match(/data-chapter="resumen"/g)||[]).length,1)
  assert.match(page,/Imágenes del paso/)
  assert.match(page,/Figuras secundarias/)
  assert.match(page,/Efemérides y actos singulares/)
  assert.match(page,/Ficha individual y documentación/)
  assert.match(page,/imagen\.vestidor/)
})
