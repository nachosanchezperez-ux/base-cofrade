import assert from 'node:assert/strict'
import test from 'node:test'
import { bloggerFeedUrl, parseFeed } from '../lib/source-watch/feeds.js'
import { readSource, createFetcher } from '../lib/source-watch/run.js'

const ATOM = `<feed xmlns='http://www.w3.org/2005/Atom'><entry><id>tag:blogger.com,1999:blog-1.post-2</id><published>2026-12-12T20:15:00.001+01:00</published><title type='text'>Igualá de costaleros del paso de palio</title><content type='html'>&lt;p&gt;Será el &lt;b&gt;viernes 9 de enero&lt;/b&gt; a las 21:00 horas.&lt;/p&gt;</content><link rel='replies' type='application/atom+xml' href='https://h.blogspot.com/feeds/2/comments/default'/><link rel='edit' type='application/atom+xml' href='https://www.blogger.com/feeds/1/posts/default/2'/><link rel='alternate' type='text/html' href='https://h.blogspot.com/2026/12/iguala.html'/></entry></feed>`
const RSS = `<rss version='2.0'><channel><item><guid isPermaLink='false'>tag:blogger.com,1999:blog-1.post-3</guid><pubDate>Sat, 13 Dec 2026 19:00:00 +0000</pubDate><title>Solemne Triduo</title><description>&lt;p&gt;Los días 18, 19 y 20 de diciembre a las 20:00 h.&lt;/p&gt;</description><link>https://h.blogspot.com/2026/12/triduo.html</link></item></channel></rss>`

test('A3 · Atom de Blogger: enlace «alternate», comillas simples y HTML escapado', () => {
  const [item] = parseFeed(ATOM)
  assert.equal(item.url, 'https://h.blogspot.com/2026/12/iguala.html')
  assert.equal(item.title, 'Igualá de costaleros del paso de palio')
  assert.equal(item.text, 'Será el viernes 9 de enero a las 21:00 horas.')
  assert.equal(item.published, '2026-12-12')
})

test('A3 · RSS de Blogger con la descripción escapada', () => {
  const [item] = parseFeed(RSS)
  assert.equal(item.url, 'https://h.blogspot.com/2026/12/triduo.html')
  assert.equal(item.text, 'Los días 18, 19 y 20 de diciembre a las 20:00 h.')
})

test('A3 · se reconoce Blogger también con dominio propio; WordPress no cambia', () => {
  assert.equal(bloggerFeedUrl('<meta content="blogger" name="generator"/>', 'https://h.blogspot.com/'), 'https://h.blogspot.com/feeds/posts/default?alt=rss&max-results=15')
  assert.equal(bloggerFeedUrl("<link rel='alternate' href='https://www.hermandad.es/feeds/posts/default'>", 'https://www.hermandad.es/'), 'https://www.hermandad.es/feeds/posts/default?alt=rss&max-results=15')
  assert.equal(bloggerFeedUrl('<meta name="generator" content="WordPress 6.7">', 'https://x.es'), '')
})

test('A3 · lectura completa de un Blogger: robots, /feed/ ausente, portada y RSS de entradas', async () => {
  const calls = []
  const fetchImpl = async (target) => {
    calls.push(target)
    const body = target.endsWith('/robots.txt') ? 'User-agent: *\nDisallow: /search'
      : target.includes('/feeds/posts/default?alt=rss') ? RSS
      : target === 'https://h.blogspot.com/' ? "<html><head><meta content='blogger' name='generator'/><link rel='alternate' type='application/atom+xml' href='https://h.blogspot.com/feeds/posts/default'/></head></html>"
      : ''
    return { ok: Boolean(body), status: body ? 200 : 404, url: target, headers: { get: () => (target.includes('rss') ? 'application/rss+xml' : 'text/html') }, text: async () => body }
  }
  const { get } = createFetcher({ fetchImpl })
  const read = await readSource({ origin: 'https://h.blogspot.com', url: 'https://h.blogspot.com/', owner: { name: 'H' } }, { get, today: '2026-12-16' })
  assert.equal(read.status, 'ok')
  assert.equal(read.channel, 'blogger')
  assert.equal(read.items.length, 1)
  assert.ok(calls.some((url) => url.includes('/feeds/posts/default?alt=rss&max-results=15')))
})
