import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  BAND_LOGO_TYPES,
  BAND_PHOTO_TYPES,
  assertBandSlug,
  assertBandStoragePath,
  bandStorageRoot,
  bandUploadMetadata,
  defaultBandLogoAlt,
  defaultBandPhotoAlt,
} from '../lib/band-photo-upload.js'

// #bandas-lapiz: logotipo y foto principal de una Banda desde la web, con la
// sesión del Panel abierta (cabecera, «de un vistazo» y directorio de Bandas).

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const ID = '0b6f6c2e-1b7a-4a0c-9d5e-2f1c3b4a5d6e'
const FILE = '6a1e2c3d-4b5a-4c6d-8e7f-9a0b1c2d3e4f'

test('misma carpeta que el editor multimedia del Panel', () => {
  assert.equal(bandStorageRoot(ID, 'logo'), `bandas/${ID}/logo`)
  assert.equal(bandStorageRoot(ID, 'hero'), `bandas/${ID}/hero`)
  assert.throws(() => bandStorageRoot(ID, 'banderin'), /no válido/)
  assert.match(read('app/panel/(protected)/bandas/[id]/multimedia/actions.js'), /storageRoot: `bandas\/\$\{bandId\}\/\$\{kind\}`/)
})

test('formatos: el logotipo admite SVG y se sube tal cual; la foto, los del Panel', () => {
  assert.deepEqual([...BAND_LOGO_TYPES.keys()].sort(), ['image/jpeg', 'image/png', 'image/svg+xml', 'image/webp'])
  assert.deepEqual([...BAND_PHOTO_TYPES.keys()].sort(), ['image/avif', 'image/gif', 'image/jpeg', 'image/png', 'image/webp'])
  assert.equal(bandUploadMetadata('logo', { fileName: 'l.svg', fileType: 'image/svg+xml', fileSize: 10 }).extension, 'svg')
  assert.throws(() => bandUploadMetadata('hero', { fileName: 'f.svg', fileType: 'image/svg+xml', fileSize: 10 }), /Formato no admitido/)
  assert.throws(() => bandUploadMetadata('logo', { fileName: 'l.gif', fileType: 'image/gif', fileSize: 10 }), /PNG, WEBP, JPG o SVG/)
  assert.throws(() => bandUploadMetadata('hero', { fileName: 'f.jpg', fileType: 'image/jpeg', fileSize: 11 * 1024 * 1024 }), /10 MB/)
})

test('la Banda va por su slug y la ruta firmada tiene que ser suya', () => {
  assert.equal(assertBandSlug('banda-del-sol'), 'banda-del-sol')
  for (const bad of ['', '../x', 'Banda Sol', 'a/b']) assert.throws(() => assertBandSlug(bad), /no válida/)
  const path = `bandas/${ID}/logo/${FILE}.png`
  assert.equal(assertBandStoragePath(path, { bandId: ID, kind: 'logo', extension: 'png' }), path)
  assert.throws(() => assertBandStoragePath(path, { bandId: ID, kind: 'hero', extension: 'png' }), /no pertenece/)
  assert.throws(() => assertBandStoragePath(path, { bandId: ID, kind: 'logo', extension: 'jpg' }), /formato/)
  assert.throws(() => assertBandStoragePath(`bandas/${ID}/logo/../${FILE}.png`, { bandId: ID, kind: 'logo', extension: 'png' }), /no pertenece/)
  assert.equal(defaultBandLogoAlt('Banda del Sol'), 'Logotipo de Banda del Sol')
  assert.equal(defaultBandPhotoAlt('Banda del Sol'), 'Fotografía de Banda del Sol')
})

test('la acción guarda como el Panel, conserva la anterior y revalida donde se ve', () => {
  const action = read('app/panel/(protected)/bandas/foto-banda-actions.js')
  assert.match(action, /^'use server'/)
  assert.doesNotMatch(action, /redirect\(|requirePanelEditor/)
  assert.match(action, /\.eq\('slug', assertBandSlug\(slug\)\)\n\s+\.eq\('entity_type', 'band'\)/)
  assert.match(action, /createSignedUploadUrl\(path, \{ upsert: false \}\)/)
  assert.match(action, /assertStoredImageUpload/)
  assert.match(action, /unsafeSvgReason\(await downloaded\.data\.text\(\)\)/)
  assert.match(action, /\{ logo_path: publicUrl \}/)
  assert.match(action, /\{ hero_image_path: publicUrl, hero_image_alt: alt, hero_image_credit: credit \}/)
  assert.match(action, /source: kind === 'logo' \? 'front_band_logo' : 'front_band_photo'/)
  assert.match(action, /previous,/)
  // La anterior no se borra: solo se retira la recién subida si algo falla.
  assert.equal((action.match(/\.remove\(/g) || []).length, 1)
  for (const tag of ['public-band-detail', 'public-band-directory', 'home-public', 'public-agenda']) {
    assert.match(action, new RegExp(`revalidateTag\\('${tag}', \\{ expire: 0 \\}\\)`))
  }
  assert.match(read('lib/supabase/public-directory-cache.js'), /tags: \['public-band-directory'\]/)
})

test('hoja: logotipo tal cual y sin crédito; foto con crédito editable', () => {
  const sheet = read('components/panel/FrontPhotoSheet.js')
  assert.match(sheet, /bandLogo: \{\n    label: 'Logotipo de la Banda',[\s\S]*?idField: 'band_slug',[\s\S]*?accepted: \[\.\.\.BAND_LOGO_TYPES\.keys\(\)\],[\s\S]*?keepOriginal: true,/)
  assert.match(sheet, /bandPhoto: \{\n    label: 'Foto de la Banda',[\s\S]*?saveCredit: saveBandPhotoCreditAction,[\s\S]*?credit: true,/)
  assert.match(sheet, /const CONTAINED_KINDS = \[[^\]]*'bandLogo'\]/)
})

test('lápices: cabecera, foto principal, «Añadir foto» y directorio, siempre fuera de los enlaces', () => {
  const hero = read('components/RelationalEntityHero.js')
  assert.match(hero, /<FrontPhotoEdit kind="bandLogo" targetId=\{editSlug\} targetName=\{name\} hasPhoto=\{Boolean\(src\)\} placement="bandLogo" \/>/)
  const page = read('app/bandas/[slug]/page.js')
  assert.match(page, /editSlug: band\.slug,/)
  assert.match(page, /editSlug=\{band\.slug\}/)
  assert.match(page, /\{band\.heroImagePath \? null : <FrontPhotoEdit kind="bandPhoto" targetId=\{band\.slug\} targetName=\{band\.popularName\} placement="inline" \/>\}/)
  assert.match(read('components/BandFeaturePhoto.js'), /<FrontPhotoEdit kind="bandPhoto" targetId=\{editSlug\} targetName=\{name\} hasPhoto=\{showPhoto\} \/>/)
  const directory = read('components/RelationalEntityDirectory.js')
  assert.match(directory, /<\/span>\n\s+\{\/\* Lápiz del logotipo[^\n]*\*\/\}\n\s+<FrontPhotoEdit kind="bandLogo" targetId=\{bandSlug\} targetName=\{item\.name\} hasPhoto=\{Boolean\(item\.logoPath\)\} placement="bandCard" \/>/)
  assert.match(directory, /data-card-media=\{isBand \|\| undefined\}/)
  const front = read('components/FrontPhotoEdit.js')
  assert.match(front, /bandLogo: 'Añadir logotipo', bandPhoto: 'Añadir foto'/)
  assert.match(front, /function mediaBox\(anchor\)/)
  assert.match(front, /hasPanelSessionCookie\(document\.cookie\)/)
})
