// HC-AUTOMATION-02 · Vista de automatizaciones del Panel (lógica pura).
//
// Fuente única: audit_log con object_type = 'automation_run' (una fila por
// ejecución real; las simulaciones no escriben). Lo que hoy solo vive en GitHub
// Actions se enumera con su enlace hasta la fase E2 (lectura de la API de Actions).

export const AUTOMATION_JOBS = [
  {
    job: 'source-watch',
    label: 'Vigía de fuentes',
    where: 'Vercel · /api/cron/source-watch',
    schedule: 'Sin programar: se lanza a mano desde esta página',
    writes: 'Propuestas en Ingesta estructurada (revisión) y esta línea',
    stop: 'SOURCE_WATCH_ENABLED distinto de «true»',
    pendingHref: '/panel/datos/ingestion/estructurada',
  },
  {
    job: 'colabora-purge',
    label: 'Purga de Colabora',
    where: 'Vercel Cron · /api/cron/colabora-purge',
    schedule: 'Diaria, 03:37 UTC',
    writes: 'Anonimiza contactos caducados y borra adjuntos e intentos antiguos',
    stop: 'COLABORA_PURGE_ENABLED=false',
    pendingHref: '/panel/aportaciones',
  },
]

export const GITHUB_ONLY_JOBS = [
  { label: 'Certificador editorial', schedule: 'Diario (GitHub Actions)', workflow: 'editorial-certifier' },
  { label: 'Auditoría de integridad', schedule: 'Semanal (GitHub Actions)', workflow: 'integrity-audit' },
  { label: 'IndexNow', schedule: 'Diario (GitHub Actions)', workflow: 'indexnow' },
  { label: 'Smoke SEO y precalentado', schedule: 'Tras cada despliegue', workflow: 'production-seo-smoke' },
]

const errorsOf = (fields = {}) => (Array.isArray(fields.errors) ? fields.errors : [])

export function summarizeRun(row) {
  const fields = row?.changed_fields || {}
  const errors = errorsOf(fields)
  const failed = Boolean(fields.failed)
  const sources = fields.sources || null
  const proposals = fields.proposals || null
  return {
    id: row.id,
    at: row.created_at,
    summary: row.summary || '',
    durationMs: Number(fields.durationMs) || null,
    state: failed ? 'fallo' : errors.length ? 'avisos' : 'correcta',
    errors,
    sourcesReviewed: sources ? sources.reviewed : null,
    sourcesTotal: sources ? sources.total : null,
    unreachable: sources?.unreachable || [],
    proposals,
    documents: Array.isArray(fields.documents) ? fields.documents.length : null,
    trigger: fields.trigger || null,
    actor: fields.actor || row.actor_label || '',
    // Purga de Colabora
    anonymized: fields.anonymized ?? null,
    attachments: fields.attachments ?? null,
    attempts: fields.attempts ?? null,
  }
}

export function groupRunsByJob(rows = [], { perJob = 7 } = {}) {
  const known = new Map(AUTOMATION_JOBS.map((job) => [job.job, { ...job, runs: [] }]))
  for (const row of rows) {
    const job = row?.changed_fields?.job
    if (!job) continue
    if (!known.has(job)) known.set(job, { job, label: job, where: '', schedule: '', writes: '', stop: '', runs: [] })
    const entry = known.get(job)
    if (entry.runs.length < perJob) entry.runs.push(summarizeRun(row))
  }
  return [...known.values()].map((entry) => ({
    ...entry,
    last: entry.runs[0] || null,
    failures: entry.runs.filter((run) => run.state === 'fallo').length,
  }))
}

export function ageLabel(iso, now = new Date()) {
  const time = Date.parse(iso || '')
  if (!Number.isFinite(time)) return 'nunca'
  const hours = Math.round((now.getTime() - time) / 3_600_000)
  if (hours < 1) return 'hace menos de 1 h'
  if (hours < 48) return `hace ${hours} h`
  return `hace ${Math.round(hours / 24)} días`
}
