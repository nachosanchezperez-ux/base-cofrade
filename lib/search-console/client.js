import 'server-only'

import { unstable_cache } from 'next/cache'
import { SEARCH_CONSOLE_DAYS, buildAssertion, readCredentials, searchWindow } from './auth.js'

// HC-SEMAFORO-01 · Lectura de Search Console. Solo lectura por partida doble:
// el permiso pedido es `webmasters.readonly` y la cuenta de servicio entra en la
// propiedad con acceso restringido. La API es gratuita. No guarda nada.
const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const ROW_LIMIT = 25_000
const TIMEOUT = 12_000

async function postJson(url, options) {
  const response = await fetch(url, { method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT), ...options })
  // Sin el cuerpo de la respuesta: podría repetir datos de la credencial.
  if (!response.ok) throw new Error(`Google respondió ${response.status}`)
  return response.json()
}

async function loadPages(day) {
  const credentials = readCredentials(process.env)
  const { access_token: token } = await postJson(TOKEN_URL, {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: buildAssertion(credentials, TOKEN_URL),
    }),
  })
  if (!token) throw new Error('Google no devolvió un acceso válido')

  const window = searchWindow(day)
  const endpoint = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(credentials.property)}/searchAnalytics/query`
  const data = await postJson(endpoint, {
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...window, dimensions: ['page'], type: 'web', rowLimit: ROW_LIMIT }),
  })
  return {
    ...window,
    rows: (data.rows || []).map((row) => ({ page: row.keys?.[0] || '', clicks: row.clicks, impressions: row.impressions, position: row.position })),
  }
}

// Seis horas: Search Console publica con dos o tres días de retraso, así que
// consultar más a menudo no aporta nada. Un fallo no se guarda en la caché.
const getCachedPages = unstable_cache(loadPages, ['hc-semaforo-search-console-v1'], { revalidate: 6 * 60 * 60 })

export async function getSearchConsolePages(day) {
  if (!readCredentials(process.env)) return { state: 'unconfigured', days: SEARCH_CONSOLE_DAYS, rows: null }
  try {
    return { state: 'ready', days: SEARCH_CONSOLE_DAYS, ...(await getCachedPages(day)) }
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo leer Search Console', { error: error instanceof Error ? error.message : String(error) })
    return { state: 'error', days: SEARCH_CONSOLE_DAYS, rows: null }
  }
}
