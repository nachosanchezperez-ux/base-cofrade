import { createHash } from 'node:crypto'
import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { normalizeSourceUrl } from './source-url.js'

const MAX_SOURCE_BYTES = 2_000_000
const MAX_MODEL_CHARS = 120_000
const MAX_REDIRECTS = 5
const FETCH_TIMEOUT_MS = 15_000
const ALLOWED_CONTENT_TYPES = ['text/html', 'text/plain', 'application/xhtml+xml']

function decodeHtmlEntities(value) {
  return String(value || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(Number.parseInt(code, 16)))
}

function htmlToText(html) {
  return decodeHtmlEntities(String(html || '')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|template)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(nav|header|footer)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?\s*>/gi, '\n')
    .replace(/<\/p\s*>/gi, '\n')
    .replace(/<\/li\s*>/gi, '\n')
    .replace(/<[^>]+>/g, ' '))
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim()
}

function extractHtmlTitle(html) {
  const match = String(html || '').match(/<title[^>]*>([\s\S]*?)<\/title>/i)
  return match ? decodeHtmlEntities(match[1]).replace(/\s+/g, ' ').trim().slice(0, 300) : ''
}

function isPrivateIpv4(address) {
  const parts = address.split('.').map(Number)
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return true
  const [a, b, c] = parts
  return a === 0
    || a === 10
    || a === 127
    || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168)
    || (a === 100 && b >= 64 && b <= 127)
    || (a === 192 && b === 0 && c === 0)
    || (a === 192 && b === 0 && c === 2)
    || (a === 198 && (b === 18 || b === 19))
    || (a === 198 && b === 51 && c === 100)
    || (a === 203 && b === 0 && c === 113)
    || a >= 224
}

function isPrivateIpv6(address) {
  const value = address.toLowerCase().split('%')[0]
  if (value === '::' || value === '::1') return true
  if (value.startsWith('fc') || value.startsWith('fd')) return true
  if (/^fe[89ab]/.test(value) || value.startsWith('ff')) return true
  if (value.startsWith('2001:db8:')) return true
  if (value.startsWith('::ffff:')) {
    const mapped = value.slice(7)
    return isIP(mapped) === 4 ? isPrivateIpv4(mapped) : true
  }
  return false
}

function isPrivateAddress(address) {
  const family = isIP(address)
  if (family === 4) return isPrivateIpv4(address)
  if (family === 6) return isPrivateIpv6(address)
  return true
}

async function assertPublicUrl(candidate) {
  const canonical = normalizeSourceUrl(candidate)
  if (!canonical) throw new Error('Indica una URL de Fuente.')
  const url = new URL(canonical)
  if (url.username || url.password) throw new Error('La URL no puede incluir credenciales.')
  const hostname = url.hostname.toLowerCase()
  if (hostname === 'localhost' || hostname.endsWith('.localhost') || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    throw new Error('La URL debe apuntar a un sitio público.')
  }

  if (isIP(hostname)) {
    if (isPrivateAddress(hostname)) throw new Error('La URL no puede apuntar a una red privada o reservada.')
  } else {
    const addresses = await lookup(hostname, { all: true, verbatim: true })
    if (!addresses.length || addresses.some(({ address }) => isPrivateAddress(address))) {
      throw new Error('El dominio no resuelve de forma segura a una dirección pública.')
    }
  }
  // Keep the publisher's path for transport. Some sites redirect /ficha to /ficha/.
  const target = new URL(String(candidate).trim(), canonical)
  target.hash = ''
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(String(candidate).trim()) ? target.href : canonical
}

async function readLimitedBody(response) {
  const declared = Number(response.headers.get('content-length') || 0)
  if (declared > MAX_SOURCE_BYTES) throw new Error('La Fuente supera el límite de 2 MB para la ingestión asistida.')
  if (!response.body) return new Uint8Array()

  const reader = response.body.getReader()
  const chunks = []
  let size = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > MAX_SOURCE_BYTES) {
      await reader.cancel()
      throw new Error('La Fuente supera el límite de 2 MB para la ingestión asistida.')
    }
    chunks.push(value)
  }

  const joined = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    joined.set(chunk, offset)
    offset += chunk.byteLength
  }
  return joined
}

export async function fetchSourceDocument(inputUrl) {
  let current = await assertPublicUrl(inputUrl)

  for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount += 1) {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
    let response
    try {
      response = await fetch(current, {
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          accept: 'text/html,text/plain,application/xhtml+xml;q=0.9',
          'user-agent': 'HiloCofrade-Ingestion/1.0 (+https://hilocofrade.es)',
        },
      })
    } catch (error) {
      if (error?.name === 'AbortError') throw new Error('La Fuente tardó demasiado en responder.')
      throw new Error(`No se pudo descargar la Fuente: ${error instanceof Error ? error.message : 'error de red'}`)
    } finally {
      clearTimeout(timeout)
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location')
      if (!location) throw new Error('La Fuente respondió con una redirección sin destino.')
      if (redirectCount === MAX_REDIRECTS) throw new Error('La Fuente encadena demasiadas redirecciones.')
      current = await assertPublicUrl(new URL(location, current).toString())
      continue
    }

    if (!response.ok) throw new Error(`La Fuente respondió con HTTP ${response.status}.`)
    const contentType = String(response.headers.get('content-type') || '').toLowerCase()
    if (!ALLOWED_CONTENT_TYPES.some((allowed) => contentType.includes(allowed))) {
      throw new Error('Formato documental no admitido (solo HTML y texto).')
    }
    return parseSourceDocument(await readLimitedBody(response), contentType, current)
  }

  throw new Error('No se pudo completar la descarga de la Fuente.')
}


// Also accepts original bytes captured by an editor or a trusted HTTP proxy.
export function parseSourceDocument(bytes, contentType, current, fetchedAt = new Date().toISOString()) {
  if (bytes.byteLength > MAX_SOURCE_BYTES) throw new Error('La Fuente supera el límite de 2 MB.')
  if (!ALLOWED_CONTENT_TYPES.some((allowed) => contentType.includes(allowed))) {
    throw new Error('Ingestión asistida v1 admite páginas HTML y texto. Los PDF se incorporarán en una fase posterior.')
  }

  const raw = new TextDecoder('utf-8', { fatal: false }).decode(bytes)
  const isHtml = contentType.includes('html') || /<html[\s>]/i.test(raw)
  const text = isHtml ? htmlToText(raw) : raw.replace(/\s+/g, ' ').trim()
  if (text.length < 80) throw new Error('La Fuente no contiene texto suficiente para analizar.')

  return {
    url: normalizeSourceUrl(current),
    resolvedUrl: current,
    title: isHtml ? extractHtmlTitle(raw) : '',
    text: text.slice(0, MAX_MODEL_CHARS),
    truncated: text.length > MAX_MODEL_CHARS,
    contentType,
    contentSha256: createHash('sha256').update(bytes).digest('hex'),
    fetchedAt: fetchedAt,
    bytes: bytes.byteLength,
  }
}
