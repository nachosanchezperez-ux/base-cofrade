import { createSign } from 'node:crypto'

// Lógica pura de acceso a Search Console (se prueba sin red ni credenciales).
export const SEARCH_CONSOLE_DAYS = 90
export const SEARCH_CONSOLE_SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly'
const DAY = 86_400_000

const base64url = (value) => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url')

// null si falta algo: el Panel muestra «No configurado», nunca un cero inventado.
export function readCredentials(env = {}) {
  const email = String(env.GSC_CLIENT_EMAIL || '').trim()
  const privateKey = String(env.GSC_PRIVATE_KEY || '').trim().replace(/^"|"$/g, '').replace(/\\n/g, '\n')
  if (!email || !privateKey) return null
  return { email, privateKey, property: String(env.GSC_PROPERTY || '').trim() || 'sc-domain:hilocofrade.es' }
}

export function buildAssertion({ email, privateKey }, audience, now = Date.now()) {
  const issued = Math.floor(now / 1000)
  const unsigned = `${base64url({ alg: 'RS256', typ: 'JWT' })}.${base64url({ iss: email, scope: SEARCH_CONSOLE_SCOPE, aud: audience, iat: issued, exp: issued + 600 })}`
  return `${unsigned}.${createSign('RSA-SHA256').update(unsigned).sign(privateKey, 'base64url')}`
}

export function searchWindow(day, days = SEARCH_CONSOLE_DAYS) {
  const end = Date.parse(`${day}T00:00:00Z`)
  const iso = (time) => new Date(time).toISOString().slice(0, 10)
  return { startDate: iso(end - (days - 1) * DAY), endDate: iso(end) }
}
