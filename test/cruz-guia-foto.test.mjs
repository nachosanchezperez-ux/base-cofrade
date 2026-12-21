import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  CROSS_GUIDE_RELATION,
  CROSS_GUIDE_RELATIONS,
  chooseCrossGuidePiece,
  crossGuideStorageRoot,
  defaultCrossGuideAlt,
  isCrossGuidePiece,
  normalizeCrossGuideCredit,
  pickBrotherhoodLink,
  pickPieceLink,
  showsCrossGuideStop,
} from '../lib/brotherhood-cross-guide.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

// HC-CRUZ-GUIA-01 · Foto de la Cruz de Guía en el orden del cortejo.

test('reconoce la pieza de la Cruz de Guía sin confundirla con otras cruces', () => {
  assert.equal(isCrossGuidePiece({ name: 'Cruz de guía de San Gonzalo', type: 'Insignia' }), true)
  assert.equal(isCrossGuidePiece({ name: 'Cruz de guía · Siete Palabras', type: 'Enser' }), true)
  assert.equal(isCrossGuidePiece({ name: 'Cruz de Guía de la Hermandad de la Trinidad', type: 'Cruz de Guía' }), true)
  assert.equal(isCrossGuidePiece({ name: 'Pieza sin nombre claro', type: 'Cruz de guía' }), true)
  assert.equal(isCrossGuidePiece({ name: 'Faroles de la Cruz de Guía', type: 'Faroles' }), false)
  assert.equal(isCrossGuidePiece({ name: 'Cruz Parroquial de Las Aguas', type: 'Cruz Parroquial' }), false)
  assert.equal(isCrossGuidePiece({ name: 'Cruz de carey y plata de Nuestro Padre Jesús de las Penas', type: 'Cruz procesional' }), false)
})

test('elige una sola pieza y, si hay duda, ninguna (la foto va a la Hermandad)', () => {
  const faroles = { id: 'f', name: 'Faroles de la Cruz de Guía', type: 'Faroles', isCurrent: true }
  const cruz = { id: 'c', name: 'Cruz de Guía de San Esteban', type: 'Cruz de Guía', isCurrent: true }
  assert.equal(chooseCrossGuidePiece([faroles, cruz])?.id, 'c')
  assert.equal(chooseCrossGuidePiece([faroles]), null)
  assert.equal(chooseCrossGuidePiece([]), null)
  // La antigua no compite con la vigente.
  const antigua = { id: 'a', name: 'Cruz de guía antigua', type: 'Insignia', isCurrent: false }
  assert.equal(chooseCrossGuidePiece([antigua, cruz])?.id, 'c')
  // Dos vigentes: manda la tipificada como Cruz de Guía.
  const otra = { id: 'o', name: 'Cruz de guía (réplica)', type: 'Enser', isCurrent: true }
  assert.equal(chooseCrossGuidePiece([otra, cruz])?.id, 'c')
  // Dos vigentes sin desempate: ninguna.
  assert.equal(chooseCrossGuidePiece([otra, { ...otra, id: 'p' }]), null)
})

test('la foto de la pieza es la misma que enseña Patrimonio; la de la Hermandad, solo «cross_guide»', () => {
  const links = [
    { id: 'g', relation_type: 'gallery', is_cover: false, sort_order: 0 },
    { id: 'c', relation_type: 'cover', is_cover: true, sort_order: 2 },
    { id: 'l', relation_type: 'logo', is_cover: false, sort_order: -1 },
  ]
  assert.equal(pickPieceLink(links).id, 'c')
  assert.equal(pickPieceLink([links[0]]).id, 'g')
  assert.equal(pickPieceLink([links[2]]), null)
  const own = [
    { id: 'hero', relation_type: 'hero', is_cover: true, sort_order: 0 },
    { id: 'old', relation_type: 'cross_guide_previous', is_cover: false, sort_order: 0 },
    { id: 'now', relation_type: CROSS_GUIDE_RELATION, is_cover: false, sort_order: 0 },
  ]
  assert.equal(pickBrotherhoodLink(own).id, 'now')
  assert.equal(pickBrotherhoodLink(own.slice(0, 2)), null)
  assert.deepEqual([...CROSS_GUIDE_RELATIONS], ['cross_guide', 'cross_guide_previous'])
})

test('crédito, texto alternativo y ruta propios', () => {
  assert.equal(normalizeCrossGuideCredit('  Fotografía · Juan Pérez '), 'Juan Pérez')
  assert.equal(normalizeCrossGuideCredit('Foto: Ana Ruiz'), 'Ana Ruiz')
  assert.equal(normalizeCrossGuideCredit(''), '')
  assert.equal(normalizeCrossGuideCredit('x'.repeat(300)).length, 200)
  assert.equal(defaultCrossGuideAlt('El Baratillo'), 'Cruz de Guía · El Baratillo')
  assert.equal(crossGuideStorageRoot('abc'), 'cruz-de-guia/abc')
})

test('la Cruz de Guía abre siempre el cortejo de penitencia; en el resto, solo con datos', () => {
  assert.equal(showsCrossGuideStop({ isPenitencia: true, hasSteps: true }), true)
  assert.equal(showsCrossGuideStop({ isPenitencia: true, hasSteps: false }), false)
  assert.equal(showsCrossGuideStop({ isPenitencia: false, hasSteps: true }), false)
  assert.equal(showsCrossGuideStop({ isPenitencia: false, hasSteps: true, hasMusic: true }), true)
})

test('cortejo: Cruz de Guía primero, con foto, crédito debajo y lápiz', () => {
  const component = read('components/BrotherhoodChapterProcession.js')
  // Orden natural: Cruz de Guía → (nazarenos → paso)…
  const cross = component.indexOf('<CrossGuide music={crossGuide}')
  const habits = component.indexOf('(habitsBefore[step.id] || []).map')
  assert.ok(cross > 0 && habits > cross)
  assert.match(component, /<figcaption className=\{styles\.crossCredit\}>Foto: \{credit\}<\/figcaption>/)
  assert.match(component, /<FrontPhotoEdit kind="crossGuide" targetId=\{editId\} targetName=\{brotherhoodName\} hasPhoto placement="thumb" \/>/)
  assert.match(component, /<FrontPhotoEdit kind="crossGuide" targetId=\{editId\} targetName=\{brotherhoodName\} placement="inline" \/>/)
  assert.doesNotMatch(component, /'use client'|FrontPhotoSheet/)
  const css = read('components/BrotherhoodChapterProcession.module.css')
  assert.match(css, /\.crossFigure \{[\s\S]*?width: 84px;/)
  assert.match(css, /\.crossFrame \{[\s\S]*?aspect-ratio: 2 \/ 3;/)
  assert.match(css, /\.crossFrame img \{\n  object-fit: contain;/)
  const page = read('app/hermandades/[slug]/page.js')
  assert.match(page, /crossGuideAlways=\{isPenitencia && steps\.some\(\(paso\) => !isOtherProcessionalStep\(paso\)\)\}/)
  assert.match(page, /getCachedBrotherhoodCrossGuidePhoto\(h\.id\)/)
})

test('hoja: subir, sustituir y cambiar solo el crédito', () => {
  const sheet = read('components/panel/FrontPhotoSheet.js')
  assert.match(sheet, /from '@\/app\/panel\/\(protected\)\/hermandades\/foto-cruz-guia-actions'/)
  assert.match(sheet, /crossGuide: \{[\s\S]*?idField: 'brotherhood_id',[\s\S]*?saveCredit: saveCrossGuideCreditAction,[\s\S]*?credit: true,/)
  assert.match(sheet, /const creditOnly = Boolean\(config\.saveCredit && !upload && context\?\.hero && context\?\.creditEditable\)/)
  // La túnica y las salidas no cambian.
  assert.match(sheet, /habit: \{[\s\S]*?presentations: false,\n    credit: false,/)
})

test('acciones: solo editores, sin redirecciones, media_asset + entity_media, nada se borra', () => {
  const actions = read('app/panel/(protected)/hermandades/foto-cruz-guia-actions.js')
  assert.match(actions, /^'use server'/)
  assert.doesNotMatch(actions, /requirePanel(User|Editor)\(|redirect\(/)
  assert.equal((actions.match(/const auth = await panelEditor\(\)\n  if \(auth\.error\) return auth/g) || []).length, 3)
  assert.match(actions, /panelEditor\(\{ editing: false \}\)/)
  assert.match(actions, /from\('media_assets'\)\s*\.insert\(/)
  assert.match(actions, /author_name: credit \|\| null,/)
  assert.match(actions, /relation_type: CROSS_GUIDE_RELATION, sort_order: 0, is_cover: false/)
  assert.match(actions, /update\(\{ relation_type: CROSS_GUIDE_PREVIOUS_RELATION \}\)/)
  assert.match(actions, /update\(\{ is_cover: false \}\)/)
  // Nunca se crea una ficha patrimonial.
  assert.doesNotMatch(actions, /from\('(entities|heritage_assets)'\)\s*\.(insert|upsert)/)
  // Ni se borra la foto anterior: solo se deshace lo recién creado si algo falla.
  assert.doesNotMatch(actions, /remove\(\[previous/)
  assert.match(actions, /assertStoredImageUpload\(/)
  assert.match(actions, /source: 'front_cross_guide_photo'/)
  assert.match(actions, /source: 'front_cross_guide_credit'/)
  assert.match(actions, /revalidateTag\('public-brotherhood-detail'/)
})

test('la foto de la Cruz de Guía nunca pasa por portada de la Hermandad en el Panel', () => {
  assert.match(read('lib/panel/brotherhood-media.js'), /media\.find\(\(item\) => !CROSS_GUIDE_RELATIONS\.includes\(item\.relation_type\)\)/)
  const loader = read('lib/supabase/brotherhood-cross-guide.js')
  assert.match(loader, /\.eq\('status', 'published'\)/)
  assert.match(loader, /\.in\('rights_status', PUBLIC_RIGHTS_STATUSES\)/)
})
