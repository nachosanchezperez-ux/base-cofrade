import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import test from 'node:test'

import { activeMenuGroup, activeMenuHref, MENU_GROUPS, menuLinks } from '../lib/site-navigation.js'

test('el menú sigue a la barra de la aplicación: Agenda, Semana Santa, Música y Extraordinarias; después el archivo', () => {
  assert.deepEqual(MENU_GROUPS.map((group) => group.label), ['Agenda', 'Semana Santa', 'Música', 'Extraordinarias', 'Hermandades', 'Actualidad'])
})

test('cada ruta aparece una sola vez y todas existen en app/', () => {
  const hrefs = menuLinks().map(([href]) => href)
  assert.equal(new Set(hrefs).size, hrefs.length)
  for (const href of hrefs) {
    assert.ok(existsSync(new URL(`../app${href}/page.js`, import.meta.url)), `Falta la página de ${href}`)
  }
})

test('conserva los accesos que antes estaban en el menú y añade Extraordinarias', () => {
  const hrefs = new Set(menuLinks().map(([href]) => href))
  for (const href of [
    '/el-hilo-se-mueve', '/directorio', '/hermandades', '/procesiones-de-gloria', '/imagenes', '/pasos',
    '/bandas', '/acompanamientos-musicales', '/semana-santa/2027/cambios-musicales', '/marchas', '/autores',
    '/crucetas-musicales', '/via-crucis-sevilla', '/juegos/el-hilo-escondido', '/agenda-cofrade', '/igualas-y-ensayos',
    '/extraordinarias',
  ]) assert.ok(hrefs.has(href), href)
  assert.equal(menuLinks().find(([href]) => href === '/acompanamientos-musicales')[1], 'Estadísticas musicales')
})

test('Semana Santa empieza por el programa de mano 2027; Extraordinarias reúne el calendario y las coronaciones', () => {
  const links = (id) => MENU_GROUPS.find((group) => group.id === id).sections[0].links.map(([href]) => href)
  assert.equal(links('semana-santa')[0], '/semana-santa-sevilla-2027')
  assert.ok(links('semana-santa').includes('/hermandades/semana-santa'))
  assert.deepEqual(links('extraordinarias'), ['/extraordinarias', '/virgenes-coronadas'])
  assert.equal(activeMenuGroup('/semana-santa-sevilla-2027'), 'semana-santa')
  assert.equal(activeMenuGroup('/virgenes-coronadas'), 'extraordinarias')
})

test('el Pregón de las Glorias va en Hermandades, tras Hermandades de Gloria', () => {
  const links = MENU_GROUPS.find((group) => group.id === 'hermandades').sections[0].links.map(([href]) => href)
  assert.equal(links.indexOf('/pregon-de-las-glorias'), links.indexOf('/hermandades/gloria') + 1)
  assert.equal(activeMenuGroup('/pregon-de-las-glorias'), 'hermandades')
})

test('marca el grupo y el enlace de la página actual por la ruta más larga', () => {
  assert.equal(activeMenuGroup('/'), '')
  assert.equal(activeMenuGroup('/hermandades/el-baratillo'), 'hermandades')
  assert.equal(activeMenuGroup('/extraordinarias/sevilla-regla-coronada-2026'), 'extraordinarias')
  assert.equal(activeMenuGroup('/semana-santa/2027/cambios-musicales'), 'musica')
  assert.equal(activeMenuGroup('/imagenes/nuestra-senora-del-subterraneo'), 'hermandades')
  assert.equal(activeMenuGroup('/pregunta'), '')
  assert.equal(activeMenuHref('/agenda-cofrade/hoy'), '/agenda-cofrade/hoy')
  assert.equal(activeMenuHref('/agenda-cofrade/localidad/sevilla'), '/agenda-cofrade')
  assert.equal(activeMenuHref('/hermandades/gloria/sevilla-capital/octubre'), '/hermandades/gloria')
  assert.equal(activeMenuHref('/marchas?page=2'), '/marchas')
  // Un prefijo de texto no es una ruta hija.
  assert.equal(activeMenuHref('/pasos-de-ejemplo'), '')
})
