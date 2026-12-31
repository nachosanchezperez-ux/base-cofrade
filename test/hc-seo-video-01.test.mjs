// HC-SEO-VIDEO-01: vídeo principal de la ficha de Marcha, VideoObject y sitemap de vídeo.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  activeMarchVideoEntry,
  activeMarchVideoKey,
  listeningsWithoutMainVideo,
  marchVideoIssues,
  marchVideoJsonLd,
  marchVideoSitemapEntry,
  normalizeYoutubeId,
  resolveMainMarchVideo,
} from '../lib/march-video.js'
import { MARCH_VIDEOS } from '../lib/march-video-registry.js'
import { renderSitemapXml } from '../lib/seo-sitemap-segments.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

const entry = {
  marchId: 'm1',
  videoId: 'RwI7D1qz89M',
  active: true,
  name: 'Soberana entrega | Estreno 2026',
  description: 'Estreno de «Soberana Entrega» & más.',
  thumbnailUrl: 'https://i.ytimg.com/vi/RwI7D1qz89M/maxresdefault.jpg',
  uploadDate: '2026-10-16T22:43:48-07:00',
  durationSeconds: 219,
  channel: 'Las Cigarreras',
  verifiedOn: '2026-12-31',
}

test('normaliza el ID de YouTube desde cualquier formato y rechaza lo demás', () => {
  for (const value of [
    'RwI7D1qz89M',
    'https://www.youtube.com/watch?v=RwI7D1qz89M',
    'https://m.youtube.com/watch?list=x&v=RwI7D1qz89M&t=3s',
    'https://youtu.be/RwI7D1qz89M?si=abc',
    'https://www.youtube.com/shorts/RwI7D1qz89M',
    'https://www.youtube.com/live/RwI7D1qz89M',
    'https://www.youtube-nocookie.com/embed/RwI7D1qz89M?rel=0',
  ]) assert.equal(normalizeYoutubeId(value), 'RwI7D1qz89M', value)
  for (const value of ['', null, 'corto', 'https://open.spotify.com/track/RwI7D1qz89M', 'https://example.com/watch?v=RwI7D1qz89M', 'https://www.youtube.com/@lascigarreras']) {
    assert.equal(normalizeYoutubeId(value), '', String(value))
  }
})

test('el vídeo principal exige que coincidan marcha y vídeo con lo publicado en la base', () => {
  const candidates = [
    { videoId: 'uNa5CB6UUkU', bandId: 'otra' },
    { videoId: 'RwI7D1qz89M', bandId: 'cigarreras' },
  ]
  const video = resolveMainMarchVideo(entry, candidates)
  assert.equal(video.videoId, 'RwI7D1qz89M')
  assert.equal(video.bandId, 'cigarreras')
  assert.equal(video.embedUrl, 'https://www.youtube-nocookie.com/embed/RwI7D1qz89M?rel=0')
  assert.equal(video.watchUrl, 'https://www.youtube.com/watch?v=RwI7D1qz89M')
  // Si el Panel cambia el enlace por otra interpretación, no se arrastran metadatos ajenos.
  assert.equal(resolveMainMarchVideo(entry, [candidates[0]]), null)
  assert.equal(resolveMainMarchVideo(null, candidates), null)
})

test('solo cuentan las fichas activas y con metadatos completos', () => {
  assert.equal(activeMarchVideoEntry('m1', [entry]), entry)
  assert.equal(activeMarchVideoEntry('m2', [entry]), null)
  assert.equal(activeMarchVideoEntry('m1', [{ ...entry, active: false }]), null)
  assert.equal(activeMarchVideoEntry('m1', [{ ...entry, uploadDate: '' }]), null)
  assert.deepEqual(marchVideoIssues(entry), [])
  // Una fecha sin hora ni zona es la señal típica de haber copiado la del estreno.
  assert.deepEqual(marchVideoIssues({ ...entry, uploadDate: '2026-10-16' }), ['uploadDate'])
  assert.deepEqual(marchVideoIssues({ ...entry, thumbnailUrl: 'https://i.ytimg.com/vi/OTROvideo00/hqdefault.jpg' }), ['thumbnailUrl'])
})

test('el registro del piloto es íntegro: sin duplicados y con todos los datos verificados', () => {
  assert.equal(new Set(MARCH_VIDEOS.map((item) => item.marchId)).size, MARCH_VIDEOS.length)
  assert.equal(new Set(MARCH_VIDEOS.map((item) => item.videoId)).size, MARCH_VIDEOS.length)
  assert.equal(new Set(MARCH_VIDEOS.map((item) => item.description)).size, MARCH_VIDEOS.length)
  for (const item of MARCH_VIDEOS) assert.deepEqual(marchVideoIssues(item), [], item.slug)
})

test('piloto completo: cinco fichas activas y ninguna más', () => {
  assert.deepEqual(
    MARCH_VIDEOS.filter((item) => item.active).map((item) => item.videoId).sort(),
    ['Ae_kZJHwFnA', 'RwI7D1qz89M', 'WUR4mdiIXhc', 'WrEa2WtSHIQ', 'uBViSM3aGig'].sort(),
  )
  // «¡Reina!» no tiene miniatura grande: YouTube devuelve un relleno de 120×90.
  assert.match(MARCH_VIDEOS.find((item) => item.videoId === 'WrEa2WtSHIQ').thumbnailUrl, /hqdefault\.jpg$/)
})

test('activar una ficha renueva su caché y la del sitemap, no las demás', () => {
  const registry = [{ ...entry, slug: 'a' }, { ...entry, marchId: 'm2', slug: 'b', active: false }]
  assert.equal(activeMarchVideoKey('a', registry), 'RwI7D1qz89M')
  assert.equal(activeMarchVideoKey('b', registry), '')
  assert.equal(activeMarchVideoKey('sin-video', registry), '')
  assert.match(read('lib/supabase/public-marches.js'), /activeMarchVideoKey\(slug\)/)
  assert.match(read('lib/supabase/march-videos.js'), /activeMarchVideoKey\(item\.slug\)/)
})

test('VideoObject lleva los datos verificados y se vincula a la composición', () => {
  const video = resolveMainMarchVideo(entry, [{ videoId: entry.videoId }])
  const data = marchVideoJsonLd(video, 'https://hilocofrade.es/marchas/soberana')
  assert.deepEqual(data, {
    '@context': 'https://schema.org',
    '@type': 'VideoObject',
    '@id': 'https://hilocofrade.es/marchas/soberana#video',
    name: entry.name,
    description: entry.description,
    thumbnailUrl: [entry.thumbnailUrl],
    uploadDate: '2026-10-16T22:43:48-07:00',
    duration: 'PT3M39S',
    embedUrl: 'https://www.youtube-nocookie.com/embed/RwI7D1qz89M?rel=0',
    url: 'https://hilocofrade.es/marchas/soberana',
    about: { '@id': 'https://hilocofrade.es/marchas/soberana#composition' },
  })
})

test('el sitemap de vídeo es XML válido, con namespace y los mismos datos que la ficha', () => {
  const video = resolveMainMarchVideo(entry, [{ videoId: entry.videoId }])
  const xml = renderSitemapXml([marchVideoSitemapEntry(video, 'https://hilocofrade.es/marchas/soberana')])
  assert.match(xml, /xmlns:video="http:\/\/www\.google\.com\/schemas\/sitemap-video\/1\.1"/)
  assert.match(xml, /<loc>https:\/\/hilocofrade\.es\/marchas\/soberana<\/loc>/)
  assert.match(xml, /<video:thumbnail_loc>https:\/\/i\.ytimg\.com\/vi\/RwI7D1qz89M\/maxresdefault\.jpg<\/video:thumbnail_loc>/)
  assert.match(xml, /<video:description>Estreno de «Soberana Entrega» &amp; más\.<\/video:description>/)
  assert.match(xml, /<video:player_loc>https:\/\/www\.youtube-nocookie\.com\/embed\/RwI7D1qz89M\?rel=0<\/video:player_loc>/)
  assert.match(xml, /<video:duration>219<\/video:duration>/)
  assert.match(xml, /<video:publication_date>2026-10-16T22:43:48-07:00<\/video:publication_date>/)
})

test('los sitemaps sin vídeo no cambian', () => {
  assert.doesNotMatch(renderSitemapXml([{ url: 'https://hilocofrade.es/marchas' }]), /video/)
})

test('el vídeo principal no se repite en «Escuchar»; las demás versiones se conservan', () => {
  const listenings = [
    { url: 'https://www.youtube.com/watch?v=RwI7D1qz89M' },
    { url: 'https://www.youtube.com/watch?v=uNa5CB6UUkU' },
    { url: 'https://open.spotify.com/track/abc' },
  ]
  assert.deepEqual(listeningsWithoutMainVideo(listenings, { videoId: 'RwI7D1qz89M' }), listenings.slice(1))
  assert.equal(listeningsWithoutMainVideo(listenings, null), listenings)
})

test('la ficha pone el vídeo justo tras el H1 y conserva MusicComposition y la miga', () => {
  const page = read('app/marchas/[slug]/page.js')
  const player = page.indexOf('<MarchMainVideo')
  assert.ok(player > page.indexOf('</h1>'))
  assert.ok(player < page.indexOf('march.summary ?'))
  assert.match(page, /'@type': 'MusicComposition'/)
  assert.match(page, /breadcrumbJsonLd\(\[/)
  assert.match(page, /marchVideoJsonLd\(march\.video/)
})

test('el reproductor va en el HTML, sin autoplay, y respeta el rechazo', () => {
  const player = read('components/MarchMainVideo.js')
  assert.match(player, /<iframe/)
  assert.match(player, /loading="lazy"/)
  assert.doesNotMatch(player, /autoplay/i)
  assert.match(player, /useSyncExternalStore/)
  assert.match(player, /ANALYTICS_CONSENT_EVENT/)
  // El iframe nace sin src: así ningún navegador puede empezar a cargarlo antes
  // de saber si se rechazó (los hay que no aplazan los iframes «lazy»).
  const iframe = player.slice(player.indexOf('<iframe'), player.indexOf('/>', player.indexOf('<iframe')))
  assert.match(iframe, /data-src=\{video\.embedUrl\}/)
  assert.doesNotMatch(iframe, /\ssrc=/)
  assert.ok(player.indexOf('html={LOAD_SCRIPT}') > player.indexOf('<iframe'))
  assert.match(player, /!=='denied'/)
})

test('el pie del vídeo conserva el enlace a la banda que lo interpreta', () => {
  const loader = read('lib/supabase/public-marches.js')
  assert.match(loader, /mainVideo\?\.bandId,/)
  assert.match(read('components/MarchMainVideo.js'), /<Link href=\{video\.band\.href\}>/)
})

test('/sitemaps/videos.xml se anuncia en robots y comparte lector con la ficha', () => {
  assert.match(read('app/robots.js'), /absoluteUrl\('\/sitemaps\/videos\.xml'\)/)
  assert.match(read('app/sitemaps/[family]/route.js'), /getMarchVideoSitemapEntries/)
  assert.match(read('lib/supabase/public-marches.js'), /loadMainMarchVideos/)
})
