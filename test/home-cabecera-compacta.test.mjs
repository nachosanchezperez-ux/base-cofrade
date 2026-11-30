// Portada v2 (paso 6, 30/11/2026): cabecera compacta en móvil y agenda por tipos a dos columnas en PC.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('accesos rápidos bajo el buscador, a páginas que existen', () => {
  const hero = read('components/HomeHero.js')
  assert.ok(hero.indexOf('<HiloSearch') < hero.indexOf('styles.quick'))
  for (const href of ['/igualas-y-ensayos', '/crucetas-musicales', '/virgenes-coronadas', '/semana-santa-sevilla-2027']) {
    assert.match(hero, new RegExp(`href: '${href}'`))
    assert.ok(existsSync(new URL(`../app${href}/page.js`, import.meta.url)), href)
  }
})

test('en móvil, sin «El archivo en cifras» y tarjeta 2027 compacta', () => {
  assert.match(read('components/HomeHero.module.css'), /@media \(max-width: 767px\) \{\s*\.archive \{\s*display: none;/)
  const season = read('components/HomeSeason2027.module.css')
  assert.match(season, /@media \(max-width: 899px\)[\s\S]*\.dates \{\s*display: none;/)
  assert.match(season, /\.figures \{\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/)
})

test('la Ruta de la Inmaculada no se repite si «Besamanos» ya la enlaza', () => {
  assert.match(read('components/HomePageV2.js'), /agendaTypes\?\.kissing\?\.routeHref \? null : <HomeInmaculadaRoute/)
})

test('PC: agenda por tipos a dos columnas', () => {
  assert.match(read('components/HomeAgendaTypes.module.css'), /\.columns \{ display: grid; grid-template-columns: minmax\(0, 1\.1fr\) minmax\(0, 1fr\);/)
})
