import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  CREST_TYPES,
  assertCrestStoragePath,
  crestSizeAdvice,
  crestStorageRoot,
  crestUploadMetadata,
  defaultCrestAlt,
  unsafeSvgReason,
} from '../lib/brotherhood-crest-upload.js'

// #escudos-front: el escudo de la Hermandad se sube con el lápiz desde la
// cabecera de su ficha, con la sesión del Panel abierta.

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const ID = '0b6f6c2e-1b7a-4a0c-9d5e-2f1c3b4a5d6e'
const FILE = '6a1e2c3d-4b5a-4c6d-8e7f-9a0b1c2d3e4f'

test('mismos formatos y misma carpeta que el editor de escudos del Panel', () => {
  assert.deepEqual([...CREST_TYPES.keys()].sort(), ['image/png', 'image/svg+xml', 'image/webp'])
  assert.equal(crestStorageRoot(ID), `hermandades/${ID}/escudo`)
  const panel = read('app/panel/(protected)/hermandades/[id]/crest-actions.js')
  assert.match(panel, /hermandades\/\$\{brotherhoodId\}\/escudo/)
  assert.match(panel, /'image\/svg\+xml', 'image\/png', 'image\/webp'/)
})

test('valida formato y tamaño antes de preparar la subida', () => {
  assert.equal(crestUploadMetadata({ fileName: 'escudo.png', fileType: 'image/png', fileSize: 1200 }).extension, 'png')
  assert.throws(() => crestUploadMetadata({ fileName: 'escudo.jpg', fileType: 'image/jpeg', fileSize: 1200 }), /PNG, WEBP o SVG/)
  assert.throws(() => crestUploadMetadata({ fileName: 'escudo.png', fileType: 'image/png', fileSize: 11 * 1024 * 1024 }), /10 MB/)
  assert.throws(() => crestUploadMetadata({ fileName: '', fileType: 'image/png', fileSize: 10 }), /identificar/)
})

test('la ruta firmada tiene que ser un archivo nuevo de esta Hermandad', () => {
  const path = `hermandades/${ID}/escudo/${FILE}.png`
  assert.equal(assertCrestStoragePath(path, { brotherhoodId: ID, extension: 'png' }), path)
  assert.throws(() => assertCrestStoragePath(path, { brotherhoodId: ID, extension: 'svg' }), /formato/)
  assert.throws(() => assertCrestStoragePath(`hermandades/otra/escudo/${FILE}.png`, { brotherhoodId: ID, extension: 'png' }), /no pertenece/)
  assert.throws(() => assertCrestStoragePath(`hermandades/${ID}/escudo/../${FILE}.png`, { brotherhoodId: ID, extension: 'png' }), /no pertenece/)
  assert.throws(() => assertCrestStoragePath(`hermandades/${ID}/escudo/sub/${FILE}.png`, { brotherhoodId: ID, extension: 'png' }), /no pertenece/)
})

test('un SVG con código o recursos externos se rechaza', () => {
  assert.equal(unsafeSvgReason('<svg viewBox="0 0 10 10"><path d="M0 0h10"/></svg>'), '')
  assert.match(unsafeSvgReason('<svg><script>alert(1)</script></svg>'), /no permitido/)
  assert.match(unsafeSvgReason('<svg onload="x()"></svg>'), /no permitido/)
  assert.match(unsafeSvgReason('<svg><image href="https://x.test/a.png"/></svg>'), /no permitido/)
  assert.match(unsafeSvgReason('<html></html>'), /no contiene/)
})

test('aviso suave para escudos pequeños; el SVG no tiene límite', () => {
  assert.match(crestSizeAdvice({ fileType: 'image/png', width: 300, height: 340 }), /borroso/)
  assert.equal(crestSizeAdvice({ fileType: 'image/png', width: 1000, height: 1100 }), '')
  assert.equal(crestSizeAdvice({ fileType: 'image/svg+xml', width: 40, height: 40 }), '')
  assert.equal(defaultCrestAlt('El Amor'), 'Escudo de El Amor')
})

test('la acción guarda como el Panel, conserva el anterior y revalida donde sale el escudo', () => {
  const action = read('app/panel/(protected)/hermandades/foto-escudo-actions.js')
  assert.match(action, /^'use server'/)
  assert.match(action, /panelEditor\(\)/)
  assert.doesNotMatch(action, /redirect\(|requirePanelEditor/)
  assert.match(action, /createSignedUploadUrl\(path, \{ upsert: false \}\)/)
  assert.match(action, /assertStoredImageUpload/)
  assert.match(action, /unsafeSvgReason\(await downloaded\.data\.text\(\)\)/)
  assert.match(action, /update\(\{ crest_path: publicUrl \}\)/)
  assert.match(action, /source: 'front_crest_photo'/)
  assert.match(action, /previous: \{ crest_path: brotherhood\.crestPath \|\| null \}/)
  // El anterior no se borra: solo se retira el recién subido si algo falla.
  assert.equal((action.match(/\.remove\(/g) || []).length, 1)
  assert.match(action, /if \(cleanupPath\) await supabase\.storage\.from\(BUCKET\)\.remove\(\[cleanupPath\]\)/)
  for (const tag of ['public-brotherhood-detail', 'public-brotherhood-directory', 'home-public', 'public-agenda', 'public-crew-events']) {
    assert.match(action, new RegExp(`revalidateTag\\('${tag}', \\{ expire: 0 \\}\\)`))
  }
  assert.match(read('lib/supabase/public-directory-cache.js'), /tags: \['public-brotherhood-directory'\]/)
})

test('la hoja sube el escudo tal cual, sin recomprimir, y acepta solo sus formatos', () => {
  const sheet = read('components/panel/FrontPhotoSheet.js')
  assert.match(sheet, /crest: \{\n    label: 'Escudo de la Hermandad'/)
  assert.match(sheet, /accepted: \[\.\.\.CREST_TYPES\.keys\(\)\]/)
  assert.match(sheet, /keepOriginal: true/)
  assert.match(sheet, /config\.keepOriginal \? \{ file: original, \.\.\.\(await readImageSize\(original\)\) \} : await prepareFile\(original\)/)
  assert.match(sheet, /accept=\{accepted\.join\(','\)\}/)
  assert.match(read('components/panel/photo-sheet-helpers.js'), /export async function readImageSize/)
})

test('cabecera de la ficha: lápiz en el escudo y, sin escudo, «Añadir escudo» solo con sesión', () => {
  const hero = read('components/BrotherhoodProgramHero.js')
  assert.match(hero, /<FrontPhotoEdit kind="crest" targetId=\{crestEditId\} targetName=\{title\} hasPhoto placement="crest" \/>/)
  assert.match(hero, /<FrontPhotoEdit kind="crest" targetId=\{crestEditId\} targetName=\{title\} placement="crestEmpty" \/>/)
  assert.match(read('app/hermandades/[slug]/page.js'), /crestEditId=\{h\.id\}/)
  const front = read('components/FrontPhotoEdit.js')
  assert.match(front, /crest: 'Añadir escudo'/)
  assert.match(front, /hasPanelSessionCookie\(document\.cookie\)/)
  const css = read('components/BrotherhoodProgramHero.module.css')
  assert.match(css, /\.crestSlot \{ display: contents; \}/)
  assert.match(css, /\.crestSlot > \* \{ grid-area: auto; \}/)
})

test('directorio: lápiz del escudo en cada tarjeta, fuera del enlace y solo con la Hermandad abierta', () => {
  const index = read('components/BrotherhoodPublicIndex.js')
  assert.match(index, /\{showCrest \? <FrontPhotoEdit kind="crest" targetId=\{item\.id\} targetName=\{name\} hasPhoto=\{Boolean\(item\.escudoPath\)\} placement="directory" \/> : null\}/)
  // El lápiz va después de </Link>, nunca dentro.
  assert.match(index, /<\/Link>\n      \{showCrest \? <FrontPhotoEdit kind="crest"/)
  assert.match(index, /<li className=\{styles\.item\} style=\{cardColor\}>/)
  assert.match(read('components/BrotherhoodPublicIndex.module.css'), /\.item \{ position: relative; \}/)
  const front = read('components/FrontPhotoEdit.js')
  assert.match(front, /const fillsGap = addsInGap \|\| placement === 'directory'/)
  assert.match(front, /placement === 'directory' \? styles\.savedDirectory/)
  assert.match(read('components/FrontPhotoEdit.module.css'), /\.pencil\[data-placement="directory"\]/)
})
