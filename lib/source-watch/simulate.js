// HC-VIGIA-ACTIVATION-02 · Simulación de la rotación con el mismo criterio que la
// ruta programada (pickBatch), sin red: mide la cobertura de cada frecuencia.

import { WATCH_LIMITS, pickBatch, sourceEntry } from './circuit.js'

const HOUR = 3_600_000

export function simulateRotation({ sources, runsPerDay, days = 10, perRun = WATCH_LIMITS.sourcesPerRun, down = new Set(), manual = new Set(), hot = new Set(), start = Date.parse('2026-12-27T04:17:00Z') }) {
  let checkpoint = {}
  const tries = new Map(sources.map((source) => [source.origin, []]))
  const batches = []
  for (let run = 0; run < runsPerDay * days; run++) {
    const now = new Date(start + run * (24 / runsPerDay) * HOUR)
    const batch = pickBatch(sources, checkpoint, { perRun, hot, now, skipFresh: true })
    batches.push(batch.length)
    checkpoint = { ...checkpoint }
    for (const { origin } of batch) {
      tries.get(origin).push(now.getTime())
      checkpoint[origin] = sourceEntry(checkpoint[origin], { fingerprint: 'x', items: 1, failure: down.has(origin) ? 'timeout' : null, manual: manual.has(origin) ? 'sin canal' : null, today: now.toISOString().slice(0, 10), tried: now.toISOString() })
    }
  }
  // Se mide pasado el arranque. Las webs sin canal van aparte: se miran cada semana.
  const readable = sources.filter((source) => !manual.has(source.origin))
  const from = start + 3 * 24 * HOUR
  const end = start + days * 24 * HOUR
  let gap = 0
  let covered = 0
  for (const { origin } of readable) {
    const times = [...tries.get(origin).filter((time) => time >= from - 24 * HOUR), end]
    if (times.length === 1) { gap = Infinity; continue }
    for (let index = 1; index < times.length; index++) gap = Math.max(gap, (times[index] - times[index - 1]) / HOUR)
    const active = new Set(times.slice(0, -1).filter((time) => time >= from).map((time) => Math.floor((time - from) / (24 * HOUR))))
    covered += active.size
  }
  return { dailyCoverage: covered / (readable.length * (days - 3)), maxGapHours: gap, readsPerDay: batches.slice(runsPerDay * 3).reduce((sum, size) => sum + size, 0) / (days - 3), maxBatch: Math.max(...batches) }
}
