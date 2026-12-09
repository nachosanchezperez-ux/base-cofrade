import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  CROSS_GUIDE_ROLES,
  crossGuideCardData,
  crossGuideFieldChanges,
  crossGuidePieceName,
  crossGuidePieceSlug,
  crossGuideRoleOf,
  hasCrossGuidePieceData,
  normalizeCrossGuideFields,
} from '../lib/brotherhood-cross-guide.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

// HC-CRUZ-GUIA-02 · Datos de la pieza junto a la Cruz de Guía del cortejo.

// La Cruz de Guía de la Macarena tal como está en la base (09/12), con la
// autoría documentada por Nacho y una restauración de ejemplo.
const macarena = {
  id: 'b3db0b38',
  nombre: 'Cruz de Guía de la Macarena',
  tipo: 'Cruz de Guía',
  fecha: '1955',
  materiales: 'Plata',
  tecnica: 'Repujado y cincelado',
  dimensiones: '',
  descripcion: 'Realizada por Manuel Seco Velasco sobre diseño de Manuel Romero Roldán, inspirado en una cruz anterior de Juan Manuel Rodríguez Ojeda.',
  agentes: [
    { id: 'seco', nombre: 'Manuel Seco Velasco', rol: 'Ejecución', disciplina: 'Ejecución', intervencion: 'Ejecución', fecha: '1955' },
    { id: 'romero', nombre: 'Manuel Romero Roldán', rol: 'Diseño', disciplina: 'Diseño', intervencion: 'Diseño', fecha: '' },
  ],
}

test('Macarena: autor y datación junto a la foto; diseño aparte; materiales y técnica plegados', () => {
  const data = crossGuideCardData(macarena, [])
  assert.equal(data.empty, undefined)
  assert.equal(data.date, '1955')
  assert.deepEqual(data.authors.map((author) => [author.name, author.label]), [['Manuel Seco Velasco', 'Autor'], ['Manuel Romero Roldán', 'Diseño']])
  assert.equal(data.materials, 'Plata')
  assert.equal(data.technique, 'Repujado y cincelado')
  assert.match(data.description, /Rodríguez Ojeda/)
  assert.deepEqual(data.restorations, [])
})

test('restauraciones de la pieza: autorías de restauración y novedades «Restauración» de esa pieza', () => {
  const piece = { ...macarena, agentes: [...macarena.agentes, { id: 'r', nombre: 'Taller de orfebrería', intervencion: 'Restauración', fecha: '2004' }] }
  const updates = [
    { id: 'u1', objetivoId: macarena.id, tipo: 'Restauración', ano: '1994', descripcion: 'Limpieza y dorado', agentes: [{ nombre: 'Orfebrería Villarreal' }] },
    { id: 'u2', objetivoId: 'otra', tipo: 'Restauración', ano: '2000', descripcion: 'No es de esta pieza' },
    { id: 'u3', objetivoId: macarena.id, tipo: 'Estreno', ano: '2010', descripcion: 'No es restauración' },
  ]
  const data = crossGuideCardData(piece, updates)
  assert.deepEqual(data.restorations.map((item) => [item.year, item.who]), [['1994', 'Orfebrería Villarreal'], ['2004', 'Taller de orfebrería']])
  assert.equal(data.authors.length, 2)
})

test('roles reales de la base', () => {
  const role = (intervencion, rol = '', disciplina = '') => crossGuideRoleOf({ intervencion, rol, disciplina })
  assert.equal(role('Ejecución'), 'author')
  assert.equal(role('Autoría original', 'Ejecución original', 'Orfebrería'), 'author')
  assert.equal(role('execution'), 'author')
  assert.equal(role('Diseño', '', 'Diseño'), 'design')
  assert.equal(role('design_and_execution'), 'design_execution')
  assert.equal(role('Restauración integral', 'Restauración integral', 'Bordado'), 'restoration')
  assert.deepEqual(CROSS_GUIDE_ROLES.map((item) => item.value), ['author', 'design', 'design_execution', 'restoration'])
  // Lo que se guarda vuelve a leerse con el mismo papel.
  for (const item of CROSS_GUIDE_ROLES) assert.equal(role(item.interventionType, '', item.discipline), item.value)
})

test('sin pieza o sin datos: no se inventa nada', () => {
  assert.equal(crossGuideCardData(null), null)
  assert.equal(crossGuideCardData({ id: 'x', nombre: 'Cruz de guía', agentes: [] }).empty, true)
})

test('edición: solo lo que cambia, nunca una ficha vacía', () => {
  const original = normalizeCrossGuideFields({ materials: 'Plata', date_from_text: '1955' })
  assert.deepEqual(crossGuideFieldChanges(original, { ...original }), {})
  assert.deepEqual(crossGuideFieldChanges(original, { ...original, materials: '  Plata  ', technique: 'Repujado' }), { technique: 'Repujado' })
  assert.deepEqual(crossGuideFieldChanges(original, { ...original, date_from_text: '' }), { date_from_text: null })
  assert.equal(hasCrossGuidePieceData({}, []), false)
  assert.equal(hasCrossGuidePieceData({ description: '   ' }, []), false)
  assert.equal(hasCrossGuidePieceData({ materials: 'Plata' }, []), true)
  assert.equal(hasCrossGuidePieceData({}, [{ agentId: 'a' }]), true)
  assert.equal(crossGuidePieceSlug('hermandad-de-la-macarena', ['cruz-de-guia-macarena']), 'cruz-de-guia-macarena-2')
  assert.equal(crossGuidePieceSlug('el-valle'), 'cruz-de-guia-el-valle')
  assert.equal(crossGuidePieceName('El Valle'), 'Cruz de Guía de El Valle')
})

test('tarjeta: datos junto a la foto, plegado «Sobre la pieza» y «Editar datos»', () => {
  const component = read('components/BrotherhoodChapterProcession.js')
  assert.match(component, /<h3>Cruz de Guía<\/h3>\n      <PieceFacts piece=\{piece\} \/>/)
  assert.match(component, /<summary>Sobre la pieza <b aria-hidden="true">\+<\/b><\/summary>/)
  assert.match(component, /\{editId \? <CrossGuideDataEdit brotherhoodId=\{editId\} brotherhoodName=\{brotherhoodName\} \/> : null\}/)
  // Música antes del plegado, como en los pasos.
  assert.ok(component.indexOf('<Music items={music} />') < component.indexOf('<PieceMore piece={piece} />'))
  const page = read('app/hermandades/[slug]/page.js')
  assert.match(page, /crossGuidePiece=\{crossGuideCardData\(\(h\.patrimonio \|\| \[\]\)\.find\(\(pieza\) => pieza\.id === chapterCrossGuide\?\.piece\?\.id\), h\.estrenos \|\| \[\]\)\}/)
  const trigger = read('components/CrossGuideDataEdit.js')
  assert.match(trigger, /hasPanelSessionCookie\(document\.cookie\)/)
  assert.match(trigger, /lazy\(\(\) => import\('@\/components\/panel\/CrossGuideDataSheet'\)\)/)
})

test('acciones: la misma pieza de Patrimonio, sin borrar y con auditoría', () => {
  const actions = read('app/panel/(protected)/hermandades/datos-cruz-guia-actions.js')
  assert.match(actions, /^'use server'/)
  assert.doesNotMatch(actions, /requirePanel(User|Editor)\(|redirect\(/)
  assert.match(actions, /panelEditor\(\{ editing: false \}\)/)
  assert.match(actions, /const auth = await panelEditor\(\)\n  if \(auth\.error\) return auth/)
  assert.match(actions, /from\('heritage_assets'\)\.update\(changes\)\.eq\('entity_id', piece\.id\)\.eq\('parent_entity_id', brotherhood\.id\)/)
  assert.match(actions, /from\('heritage_interventions'\)\.update\(\{ status: 'archived' \}\)/)
  assert.doesNotMatch(actions, /from\('heritage_interventions'\)\.delete\(/)
  assert.match(actions, /hasCrossGuidePieceData\(next, fresh\)/)
  // Pieza nueva: reutiliza la foto del cortejo, no la copia.
  assert.match(actions, /media_asset_id: asset\.id,\n      relation_type: 'cover'/)
  assert.doesNotMatch(actions, /from\('media_assets'\)\.insert/)
  assert.match(actions, /ha cambiado mientras editabas/)
  assert.match(actions, /source: 'front_cross_guide_data'/)
  assert.match(actions, /revalidateTag\('public-brotherhood-detail'/)
})
