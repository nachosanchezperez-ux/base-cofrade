import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const source = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

test('el horario se edita desde un único sitio: la ficha del templo', async () => {
  const [geographyEditor, geographyActions, dataFields, dataActions, action, page, editor] = await Promise.all([
    source('components/panel/BrotherhoodGeographyEditor.js'),
    source('app/panel/(protected)/hermandades/[id]/geography-actions.js'),
    source('components/panel/data/DataEditorPrimitives.js'),
    source('app/panel/(protected)/datos/actions.js'),
    source('app/panel/(protected)/datos/lugares/horario-actions.js'),
    source('app/panel/(protected)/datos/lugares/[id]/horario/page.js'),
    source('components/panel/TempleHoursEditor.js'),
  ])

  // Los editores de Hermandad y de Lugares ya no escriben el horario (ni lo borran al guardar).
  for (const file of [geographyEditor, geographyActions, dataFields, dataActions]) {
    assert.doesNotMatch(file, /name="(?:new_)?(?:place_)?opening_hours_(?:text|verified_at)"/)
    assert.doesNotMatch(file, /opening_hours_text: nullable/)
  }
  assert.match(geographyEditor, /\/panel\/datos\/lugares\/\$\{selectedPlace\.id\}\/horario/)
  assert.match(dataFields, /\/panel\/datos\/lugares\/\$\{item\.id\}\/horario/)

  // La acción valida con la misma librería que la ficha y deja rastro en audit_log.
  assert.match(action, /^'use server'/)
  assert.match(action, /requirePanelEditor\(\)/)
  assert.match(action, /normalizeOpeningHours/)
  assert.match(action, /from\('audit_log'\)/)
  assert.match(action, /revalidatePath\(`\/hermandades\/\$\{entity\.slug\}`\)/)
  assert.doesNotMatch(action, /\.delete\(/)

  // Editor móvil: validación en vivo y aviso si la migración aún no está aplicada.
  assert.match(page, /schemaReady/)
  assert.match(editor, /^'use client'/)
  assert.match(editor, /normalizeOpeningHours\(payload\)/)
  assert.match(editor, /name="opening_hours_text"/)
  assert.match(editor, /type="time"/)
})

test('la ficha lee el horario y los festivos sin romperse si falta la migración', async () => {
  const display = await source('lib/supabase/brotherhood-display.js')
  assert.match(display, /MISSING_SCHEMA_CODES = new Set\(\['42703', '42P01', 'PGRST204', 'PGRST205'\]\)/)
  assert.match(display, /\.from\('public_holidays'\)/)
  assert.match(display, /select\('opening_hours'\)/)
  assert.match(display, /horario: templeExtras\.hours/)
  // La consulta principal de la sede no depende de la columna nueva.
  assert.match(display, /\.select\('id, municipality_id, name, slug, place_type, address, latitude, longitude, opening_hours_text, opening_hours_verified_at'\)/)
})
