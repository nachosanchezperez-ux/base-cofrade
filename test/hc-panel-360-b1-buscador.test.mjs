import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  PANEL_CREATE_ITEMS,
  getPanelCommandModules,
  getPanelNavigationGroups,
} from '../lib/panel/navigation.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const hrefs = (items) => items.map((item) => item.href)

test('B1 · la paleta ofrece exactamente los módulos del menú, sin lista paralela', () => {
  for (const role of ['admin', 'editor', 'collaborator']) {
    const menu = getPanelNavigationGroups(role).flatMap((group) => group.items)
    assert.deepEqual(hrefs(getPanelCommandModules(role)), hrefs(menu))
  }
  const palette = read('components/panel/PanelCommandPalette.js')
  assert.doesNotMatch(palette, /const MODULES = \[/)
  assert.match(palette, /getPanelCommandModules\(role\)/)
})

test('B1 · los módulos que faltaban en ⌘K ya aparecen', () => {
  const editor = hrefs(getPanelCommandModules('editor'))
  for (const href of [
    '/panel/editorial', '/panel/agenda/nuevo', '/panel/agenda/extraordinarios',
    '/panel/glorias', '/panel/conciertos', '/panel/noticias', '/panel/aportaciones', '/panel/legal',
  ]) assert.ok(editor.includes(href), `falta ${href}`)
  assert.ok(!editor.includes('/panel/equipo'), 'Equipo solo para administración')
  assert.ok(hrefs(getPanelCommandModules('admin')).includes('/panel/equipo'))
})

test('B1 · cada módulo lleva grupo y descripción para buscar por tarea', () => {
  for (const item of getPanelCommandModules('admin')) {
    assert.ok(item.name && item.typeLabel && item.href.startsWith('/panel'), item.href)
    assert.equal(typeof item.description, 'string')
  }
})

test('B1 · «Nuevo» lleva a altas reales y cada ancla #crear existe en su listado', () => {
  const seen = new Set()
  for (const item of PANEL_CREATE_ITEMS) {
    assert.ok(!seen.has(item.href), `alta repetida ${item.href}`)
    seen.add(item.href)
    const [path, hash] = item.href.split('#')
    const page = read(`app/panel/(protected)${path.replace(/^\/panel/, '')}/page.js`)
    if (hash) {
      assert.equal(hash, 'crear')
      assert.match(page, /id="crear"/, `${path} no tiene el ancla #crear`)
      assert.match(page, /canEdit \? \(?\s*<section className=\{styles\.editorSection\} id="crear"/, `${path}: el ancla debe estar en el formulario protegido`)
    }
  }
  assert.ok(seen.has('/panel/agenda/nuevo'))
})
