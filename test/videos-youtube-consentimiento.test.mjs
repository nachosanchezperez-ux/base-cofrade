// Todos los vídeos de YouTube respetan el rechazo de cookies (HC-PRIVACIDAD-VIDEOS-01).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'

const root = new URL('../', import.meta.url)
const read = (path) => readFileSync(new URL(path, root), 'utf8')
const sources = ['app', 'components'].flatMap((dir) => readdirSync(new URL(dir, root), { recursive: true })
  .filter((file) => file.endsWith('.js') && statSync(new URL(`${dir}/${file}`, root)).isFile())
  .map((file) => `${dir}/${file}`))

test('ningún iframe se pinta fuera del marco con consentimiento o del reproductor que se pulsa', () => {
  const withIframe = sources.filter((file) => /<iframe/.test(read(file))).sort()
  assert.deepEqual(withIframe, ['components/HomeMarchPlayer.js', 'components/YoutubeFrame.js'])
})

test('marchas, bandas, rosarios y salidas usan el mismo marco', () => {
  for (const file of [
    'components/MarchMainVideo.js',
    'app/bandas/[slug]/page.js',
    'app/agenda-cofrade/rosarios/[slug]/page.js',
    'components/BrotherhoodOutingsSection.js',
  ]) assert.match(read(file), /<YoutubeFrame/, file)
})

test('el reproductor va en el HTML, sin autoplay, y respeta el rechazo', () => {
  const player = read('components/YoutubeFrame.js')
  assert.match(player, /<iframe/)
  assert.match(player, /loading="lazy"/)
  assert.doesNotMatch(player, /autoplay/i)
  assert.match(player, /useSyncExternalStore/)
  assert.match(player, /ANALYTICS_CONSENT_EVENT/)
  // El iframe nace sin src: así ningún navegador puede empezar a cargarlo antes
  // de saber si se rechazó (los hay que no aplazan los iframes «lazy»).
  const iframe = player.slice(player.indexOf('<iframe'), player.indexOf('/>', player.indexOf('<iframe')))
  assert.match(iframe, /data-src=\{src\}/)
  assert.doesNotMatch(iframe, /\ssrc=/)
  assert.ok(player.indexOf('html={LOAD_SCRIPT}') > player.indexOf('<iframe'))
  assert.match(player, /!=='denied'/)
})
