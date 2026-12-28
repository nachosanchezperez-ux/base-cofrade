import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

// #coronadas-lapiz-foto: lápiz de la foto de cada Virgen en Vírgenes Coronadas
// (PC). Sube o reencuadra la portada de la imagen, la misma de su ficha.

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('cada tarjeta lleva el lápiz de la foto de la imagen, fuera de los enlaces', () => {
  const card = read('components/CoronadaCard.js')
  assert.match(card, /<FrontPhotoEdit kind="image" targetId=\{item\.id\} targetName=\{item\.name\} hasPhoto=\{Boolean\(item\.photo\?\.src\)\} placement="cover" \/>/)
  // Dentro del hueco de la foto, que no es un enlace.
  assert.match(card, /<Visual item=\{item\} priority=\{priority\} \/>\n\s+\{\/\* Lápiz de la foto/)
})

test('solo en PC: en móvil la miniatura es pequeña y el lápiz se oculta', () => {
  const css = read('components/CoronadasExplorer.module.css')
  assert.match(css, /@media \(max-width: 719px\) \{[\s\S]*?\.media > \[data-placement="cover"\] \{\n\s+display: none;/)
})

test('sin foto, la recién subida tapa el escudo al momento', () => {
  const front = read('components/FrontPhotoEdit.js')
  assert.match(front, /placement === 'cover' \|\|/)
  assert.match(front, /cover: styles\.savedCover,/)
  assert.match(read('components/FrontPhotoEdit.module.css'), /\.savedCover \{ position: absolute; inset: 0;/)
})

test('la hoja de la imagen permite elegir el encuadre y la página se refresca', () => {
  const sheet = read('components/panel/FrontPhotoSheet.js')
  assert.match(sheet, /image: \{[\s\S]*?focus: \{\n\s+save: saveEntityCoverFocusAction,\n\s+frames: \[\{ label: 'Coronadas', aspect: '4 \/ 5' \}, \{ label: 'Agenda', aspect: '1 \/ 1' \}\],/)
  const actions = read('app/panel/(protected)/hermandades/foto-portada-actions.js')
  assert.match(actions, /revalidateTag\('virgenes-coronadas', \{ expire: 0 \}\)/)
  assert.match(actions, /revalidatePath\('\/virgenes-coronadas'\)/)
})
