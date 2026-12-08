#!/usr/bin/env node
// Hilo Cofrade · certificador editorial incremental (HC-AUTO-CORE-01A). Solo lectura.
//
// Uso:
//   node scripts/editorial-certifier.mjs [--since=24h|7d|AAAA-MM-DD|ISO] [--entity=<id|slug>]
//        [--horizon=14] [--out=dir] [--fail-on=never|P0|P1] [--today=AAAA-MM-DD]
//        [--mode=public|full] [--snapshot=archivo.json]
//
//   --since     cambios desde ese momento (por defecto, 24h). Acepta 24h, 7d, una fecha
//               (medianoche de Madrid) o un instante ISO.
//   --entity    certifica una entidad concreta (id o slug) y todo lo que cuelga de ella.
//   --horizon   días de citas próximas que se revisan aunque no hayan cambiado (14).
//   --snapshot  usa una instantánea ya exportada (JSON) en lugar de leer Supabase.
//
// Credenciales (variables de entorno, nunca en el repositorio):
//   NEXT_PUBLIC_SUPABASE_URL                 obligatoria salvo con --snapshot
//   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY     lectura pública (lo publicado)
//   SUPABASE_SECRET_KEY                      lectura completa (borradores incluidos)
//
// Genera <out>/editorial-certifier.json y <out>/editorial-certifier.md. No escribe en la
// base de datos: solo usa select().

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { runCertifier, certifierExitCode } from '../lib/integrity/certifier/index.js'
import { auditPropagationWiring } from '../lib/integrity/certifier/propagation.js'
import { renderCertifierMarkdown } from '../lib/integrity/certifier/report.js'
import { resolveSince, DEFAULT_HORIZON_DAYS } from '../lib/integrity/certifier/scope.js'
import { preservedAgendaEventPaths } from '../lib/agenda-preserved-event-paths.js'
import { preservedAgendaEventRedirects } from '../lib/agenda-preserved-redirects.js'

const KEYS = ['since', 'entity', 'horizon', 'out', 'fail-on', 'today', 'mode', 'snapshot', 'now']
const ALLOWED = { mode: ['public', 'full'], 'fail-on': ['never', 'P0', 'P1'] }

export function parseArgs(argv) {
  const args = { out: 'editorial-certifier', failOn: 'never', horizon: DEFAULT_HORIZON_DAYS }
  for (const raw of argv) {
    const body = raw.replace(/^--?/, '')
    const separator = body.indexOf('=')
    const key = separator === -1 ? body : body.slice(0, separator)
    const value = separator === -1 ? '' : body.slice(separator + 1)
    if (key === 'help' || key === 'h') { args.help = true; continue }
    if (!KEYS.includes(key)) throw new Error(`Argumento desconocido: ${raw}`)
    if (!value) throw new Error(`Falta el valor de --${key}`)
    if (ALLOWED[key] && !ALLOWED[key].includes(value)) throw new Error(`Valor no válido para --${key}: ${value} (usa ${ALLOWED[key].join(', ')})`)
    if (key === 'today' && !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`--today debe tener el formato AAAA-MM-DD: ${value}`)
    if (key === 'horizon') {
      const days = Number(value)
      if (!Number.isInteger(days) || days < 0 || days > 90) throw new Error(`--horizon debe ser un número de días entre 0 y 90: ${value}`)
      args.horizon = days
      continue
    }
    args[key === 'fail-on' ? 'failOn' : key] = value
  }
  if (args.since && args.entity) throw new Error('Usa --since o --entity, no ambos.')
  return args
}

async function loadSnapshot(args) {
  if (args.snapshot) {
    const parsed = JSON.parse(await readFile(args.snapshot, 'utf8'))
    return { snapshot: { preservedPaths: [...preservedAgendaEventPaths], preservedRedirects: preservedAgendaEventRedirects, ...parsed }, mode: args.mode || parsed.mode || 'full' }
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const secretKey = process.env.SUPABASE_SECRET_KEY
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  const mode = args.mode || (secretKey ? 'full' : 'public')
  const key = mode === 'full' ? secretKey : publishableKey
  if (!url || !key) {
    throw Object.assign(new Error(`Faltan credenciales para el modo ${mode}: NEXT_PUBLIC_SUPABASE_URL y ${mode === 'full' ? 'SUPABASE_SECRET_KEY' : 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'}.`), { exitCode: 2 })
  }
  // Import diferido: las comprobaciones y sus tests no dependen de supabase-js.
  const { createClient } = await import('@supabase/supabase-js')
  const { loadCertifierSnapshot } = await import('../lib/integrity/certifier/tables.js')
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  return { snapshot: await loadCertifierSnapshot(client, { mode, preservedPaths: preservedAgendaEventPaths, preservedRedirects: preservedAgendaEventRedirects }), mode }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.help) {
    console.log('node scripts/editorial-certifier.mjs [--since=24h|7d|AAAA-MM-DD] [--entity=id|slug] [--horizon=14] [--out=dir] [--fail-on=never|P0|P1] [--today=AAAA-MM-DD] [--mode=public|full] [--snapshot=archivo.json]')
    return 0
  }
  const now = args.now ? new Date(args.now) : new Date()
  const scope = args.entity
    ? { kind: 'entity', entity: args.entity }
    : { kind: 'window', since: resolveSince(args.since || '24h', now), horizonDays: args.horizon }

  const started = Date.now()
  const { snapshot, mode } = await loadSnapshot(args)
  // HC-PUBLISH-AUTO-01: ¿cada editor invalida todas las secciones de su tipo?
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const propagationWiring = auditPropagationWiring((file) => {
    try { return readFileSync(path.join(root, file), 'utf8') } catch { return null }
  })
  const result = runCertifier(snapshot, { mode, today: args.today, scope, generatedAt: now.toISOString(), propagationWiring })
  result.durationMs = Date.now() - started

  await mkdir(args.out, { recursive: true })
  await writeFile(path.join(args.out, 'editorial-certifier.json'), `${JSON.stringify(result, null, 2)}\n`)
  await writeFile(path.join(args.out, 'editorial-certifier.md'), renderCertifierMarkdown(result))

  const { P0, P1, P2 } = result.summary.byPriority
  console.log(`[certificador] ${mode} · ${result.scope.direct} cambios revisados · P0 ${P0} · P1 ${P1} · P2 ${P2} · ${result.durationMs} ms → ${args.out}/`)
  for (const check of result.coverage.filter((item) => item.status !== 'ok')) console.error(`[certificador] No verificada ${check.id}: ${check.note}`)
  return certifierExitCode(result, args.failOn)
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().then((code) => { process.exitCode = code }).catch((error) => {
    console.error('[certificador] Error:', error instanceof Error ? error.message : error)
    process.exitCode = error?.exitCode || 2
  })
}
