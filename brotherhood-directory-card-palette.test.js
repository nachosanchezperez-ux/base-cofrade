import test from 'node:test'
import assert from 'node:assert/strict'
import { directoryColorMap, directoryVisualPaletteMap } from './lib/brotherhood-directory-color.js'

const color = (id, hex, role, sort_order) => ({ brotherhood_entity_id: id, hex_value: hex, color_role: role, sort_order })

test('preserves the published black, white and gold on directory cards', () => {
  const rows = [color('a', '#111111', 'primary', 1), color('a', '#FFFFFF', 'identity', 2), color('a', '#B08D3C', 'accent', 3)]
  assert.deepEqual(directoryVisualPaletteMap(rows).get('a'), { primary: '#111111', accent: '#B08D3C', third: '#FFFFFF' })
})

test('light palette remains true to the brotherhood without changing the existing contrast token', () => {
  const rows = [color('a', '#FFFFFF', 'primary', 1), color('a', '#166244', 'secondary', 2)]
  assert.deepEqual(directoryVisualPaletteMap(rows).get('a'), { primary: '#FFFFFF', accent: '#166244', third: '#166244' })
  assert.notEqual(directoryColorMap(rows).get('a'), '#FFFFFF')
})

test('single color, malformed input, and missing palette', () => {
  const rows = [color('a', '254A78', 'primary', 1), color('a', '#bad', 'secondary', 2), color('x', 'red', 'primary', 1)]
  assert.deepEqual(directoryVisualPaletteMap(rows).get('a'), { primary: '#254A78', accent: '#254A78', third: '#254A78' })
  assert.equal(directoryVisualPaletteMap(rows).has('x'), false)
  assert.equal(directoryVisualPaletteMap(rows).has('missing'), false)
})
