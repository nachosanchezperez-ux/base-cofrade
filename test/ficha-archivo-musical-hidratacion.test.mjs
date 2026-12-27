import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

// Error #418 en las fichas con archivo musical de dos o más pasos: montado desde
// el layout, el archivo se insertaba en «Acompañamientos» antes de que React
// hidratara la página; React descartaba la ficha, la volvía a pintar y el
// archivo se perdía. Ahora va dentro de la sección y se hidrata con ella.
test('el archivo musical se monta dentro de la sección «Acompañamientos», no desde el layout', () => {
  const layout = read('app/hermandades/[slug]/layout.js')
  assert.doesNotMatch(layout, /BrotherhoodHistoricalMusicPortal|getCachedHistoricalMusicByBrotherhoodSlug/)

  const page = read('app/hermandades/[slug]/page.js')
  const section = page.slice(page.indexOf('id="acompanamientos"'), page.indexOf('const newsSection'))
  assert.match(section, /<div className="music-history-grid">/)
  assert.match(section, /<BrotherhoodHistoricalMusicPortal items=\{historicalMusic\} \/>/)
  assert.match(page, /getCachedHistoricalMusicByBrotherhoodSlug\(slug\)\.catch\(/)

  // Sigue sin pintar nada en el servidor: el cambio de listado a cronología
  // ocurre después de hidratar, con la sección ya en manos de React.
  const portal = read('components/BrotherhoodHistoricalMusicPortal.js')
  assert.match(portal, /useState\(null\)/)
  assert.match(portal, /if \(!target\) return null/)
})
