// Barra inferior de la aplicación en móvil (23/11/2026).
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { activeTab, showTabBar, TAB_ITEMS } from '../lib/tab-bar.js'

test('cinco accesos de consulta diaria: Inicio, Agenda, Semana Santa, Música y Mi Hilo (propuesta 15/12/2026)', () => {
  assert.deepEqual(TAB_ITEMS.map((item) => item.label), ['Inicio', 'Agenda', 'Semana Santa', 'Música', 'Mi Hilo'])
  // Todas son rutas que ya existen: no se crean secciones nuevas.
  for (const item of TAB_ITEMS.filter((tab) => tab.href !== '/')) {
    assert.ok(existsSync(new URL(`../app${item.href}/page.js`, import.meta.url)), item.href)
  }
})

test('marca la pestaña de la sección actual (gana la ruta más larga)', () => {
  assert.equal(activeTab('/'), 'inicio')
  assert.equal(activeTab('/agenda-cofrade/hoy'), 'agenda')
  assert.equal(activeTab('/igualas-y-ensayos'), 'agenda')
  assert.equal(activeTab('/semana-santa-sevilla-2027/lunes-santo'), 'semana-santa')
  assert.equal(activeTab('/hermandades/baratillo-sevilla'), 'semana-santa')
  assert.equal(activeTab('/semana-santa/2027/cambios-musicales'), 'musica')
  assert.equal(activeTab('/bandas/banda-del-sol'), 'musica')
  assert.equal(activeTab('/marchas/amarguras'), 'musica')
  assert.equal(activeTab('/mi-hilo'), 'mi-hilo')
  // Extraordinarias sale de la barra pero no se queda sin pestaña ni acceso.
  assert.equal(activeTab('/extraordinarias'), 'agenda')
  assert.equal(activeTab('/virgenes-coronadas'), 'semana-santa')
  assert.equal(activeTab('/agenda-cofradeX'), '')
  assert.equal(activeTab('/el-hilo-se-mueve'), '')
})

test('los rótulos caben enteros con la letra de lectura: columnas a su medida y sin puntos suspensivos', () => {
  const css = readFileSync(new URL('../components/HiloTabBar.module.css', import.meta.url), 'utf8')
  assert.match(css, /grid-template-columns: repeat\(5, auto\);\s*justify-content: space-between/)
  assert.doesNotMatch(css, /text-overflow: ellipsis/)
})

test('sin barra en el Panel; se aparta donde la ficha trae su propia barra', () => {
  assert.equal(showTabBar('/panel/hoy'), false)
  assert.equal(showTabBar('/marchas'), true)
  const css = readFileSync(new URL('../components/HiloTabBar.module.css', import.meta.url), 'utf8')
  assert.match(css, /Capítulos de la ficha/)
  assert.match(css, /max-width: 859px/)
  // La ficha de Hermandad conserva su margen inferior para su barra de capítulos.
  assert.doesNotMatch(css, /Capítulos de la ficha"\]\)\) \{\s*padding-bottom: 0/)
  const chapterNav = readFileSync(new URL('../components/BrotherhoodChapterNav.js', import.meta.url), 'utf8')
  assert.match(chapterNav, /aria-label="Capítulos de la ficha"/)
})

test('el buscador sigue en la lupa de la cabecera y la barra está en el layout', () => {
  const header = readFileSync(new URL('../components/HiloHeader.js', import.meta.url), 'utf8')
  assert.match(header, /<GlobalHiloSearch \/>/)
  const layout = readFileSync(new URL('../app/layout.js', import.meta.url), 'utf8')
  assert.match(layout, /<HiloTabBar \/>/)
})
