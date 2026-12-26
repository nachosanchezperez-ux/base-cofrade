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
    schedule: 'Se lanza a mano desde esta página',
    writes: 'Propuestas en Ingesta estructurada (revisión) y esta línea',
    stop: '«Pausar el vigía» en esta página (al momento) o SOURCE_WATCH_ENABLED distinto de «true»',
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

// Campos del historial que usa el Panel. Se deja fuera el punto de control
// (unos 100 bytes por web), que solo necesita la ejecución siguiente.
const RUN_FIELDS = ['job', 'dryRun', 'failed', 'errors', 'durationMs', 'sources', 'items', 'proposals', 'documents', 'notices', 'requests', 'trigger', 'actor', 'anonymized', 'attachments', 'attempts']
export const RUN_SELECT = ['id', 'created_at', 'summary', 'actor_label', ...RUN_FIELDS.map((key) => `${key}:changed_fields->${key}`)].join(', ')

export function runRow({ id, created_at, summary, actor_label, ...fields }) {
  return { id, created_at, summary, actor_label, changed_fields: Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== null && value !== undefined)) }
}

// Historial de una sola tarea: la purga diaria no desplaza al vigía.
export async function loadRuns(supabase, job, limit) {
  const { data, error } = await supabase.from('audit_log').select(RUN_SELECT).eq('object_type', 'automation_run').eq('changed_fields->>job', job).order('created_at', { ascending: false }).limit(limit)
  if (error) throw new Error(`No se pudo leer el historial de ejecuciones: ${error.message}`)
  return (data || []).map(runRow)
}

export async function loadAllRuns(supabase, limit) {
  return (await Promise.all(AUTOMATION_JOBS.map((job) => loadRuns(supabase, job.job, limit)))).flat()
}

// Próxima ejecución según vercel.json (horarios diarios, en UTC). Sin
// programación, apagado o en pausa no hay próxima ejecución que anunciar.
export function nextRun(config, { enabled, paused, now = new Date() }) {
  const schedule = config?.crons?.find((cron) => cron.path === '/api/cron/source-watch')?.schedule
  if (!schedule || !enabled || paused) return null
  const [minute, hours, ...rest] = schedule.split(' ')
  if (rest.join(' ') !== '* * *' || !/^\d+$/.test(minute) || !/^\d+(,\d+)*$/.test(hours)) return null
  const times = [0, 1].flatMap((day) => hours.split(',').map((hour) => Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + day, Number(hour), Number(minute))))
  return new Date(Math.min(...times.filter((time) => time > now.getTime()))).toISOString()
}

// Avisos para leer de las últimas dos semanas, sin repetir.
export function recentNotices(rows = [], now = new Date()) {
  const since = now.getTime() - 14 * 86_400_000
  const seen = new Map()
  for (const row of rows) {
    if (Date.parse(row.created_at) < since) continue
    for (const notice of row.changed_fields?.notices || []) if (!seen.has(notice.i)) seen.set(notice.i, notice)
  }
  return [...seen.values()].sort((a, b) => String(b.d).localeCompare(String(a.d)))
}

// Con menos de una vuelta de ejecuciones no se calculan porcentajes.
const ENOUGH_RUNS = 5

export function weeklyMetrics(rows = [], now = new Date()) {
  const since = now.getTime() - 7 * 86_400_000
  const recent = rows.map((row) => ({ at: Date.parse(row.created_at), ...row.changed_fields })).filter((run) => run.job === 'source-watch' && run.at >= since && !run.dryRun)
  const real = recent.filter((run) => !run.failed)
  const sum = (pick) => real.reduce((total, run) => total + (Number(pick(run)) || 0), 0)
  return {
    runs: real.length,
    failedRuns: recent.length - real.length,
    reviewed: sum((run) => run.sources?.reviewed),
    ok: sum((run) => run.sources?.ok),
    unreachable: sum((run) => run.sources?.unreachable?.length),
    items: sum((run) => run.items?.items),
    documents: sum((run) => run.documents?.length),
    duplicates: sum((run) => run.proposals?.duplicado),
    changes: sum((run) => (run.proposals?.rectificacion || 0) + (run.proposals?.cancelacion || 0)),
    enough: real.length >= ENOUGH_RUNS,
  }
}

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
    requests: fields.requests || null,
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
