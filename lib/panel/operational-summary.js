// HC-AUTOMATION-03 · Panel 360: «qué hay que hacer hoy».
// Solo lecturas de lo que ya existe; cada pendiente lleva a su revisión.
// La Bandeja editorial tiene ya su tarjeta propia en la portada del Panel.

import { STRUCTURED_MODEL_NAME } from '../ingest/structured/contract.js'
import { groupRunsByJob } from './automations.js'

const OPEN_CONTRIBUTIONS = ['pending', 'in_review', 'needs_info']
const DAY = 86_400_000

function daysSince(iso, now) {
  const time = Date.parse(iso || '')
  return Number.isFinite(time) ? Math.floor((now.getTime() - time) / DAY) : null
}

export function buildOperationalItems({ contributions = 0, oldestContribution = null, vigiaDocs = 0, otherDocs = 0, oldestOtherDoc = null, runs = [], now = new Date() } = {}) {
  const items = []
  if (contributions) {
    const age = daysSince(oldestContribution, now)
    items.push({ key: 'aportaciones', count: contributions, label: contributions === 1 ? 'Aportación por revisar' : 'Aportaciones por revisar', note: age ? `La más antigua, de hace ${age} ${age === 1 ? 'día' : 'días'}` : 'Llegadas desde Colabora', href: '/panel/aportaciones', tone: age >= 7 ? 'alerta' : 'normal' })
  }
  if (vigiaDocs) items.push({ key: 'vigia', count: vigiaDocs, label: vigiaDocs === 1 ? 'Propuesta del vigía' : 'Propuestas del vigía', note: 'Convocatorias detectadas en webs oficiales, en Ingesta estructurada', href: '/panel/datos/automatizaciones#propuestas-vigia', tone: 'normal' })
  if (otherDocs) {
    const age = daysSince(oldestOtherDoc, now)
    items.push({ key: 'ingesta', count: otherDocs, label: otherDocs === 1 ? 'Documento en Ingesta sin cerrar' : 'Documentos en Ingesta sin cerrar', note: age ? `El más antiguo, de hace ${age} días: revisar o archivar` : 'Revisar o archivar', href: '/panel/datos/ingestion', tone: age >= 30 ? 'alerta' : 'normal' })
  }
  for (const job of groupRunsByJob(runs)) {
    if (job.last?.state === 'fallo' || job.last?.state === 'avisos') {
      items.push({ key: `auto-${job.job}`, count: job.last.errors.length || 1, label: `${job.label}: ${job.last.state === 'fallo' ? 'falló' : 'con avisos'}`, note: job.last.errors[0] || job.last.summary, href: '/panel/datos/automatizaciones', tone: job.last.state === 'fallo' ? 'alerta' : 'normal' })
    }
  }
  return items
}

export async function getOperationalSummary(supabase, { now = new Date() } = {}) {
  const [contributions, oldestContribution, reviewDocs, vigiaDocs, oldestDocs, runs] = await Promise.all([
    supabase.from('contributions').select('id', { count: 'exact', head: true }).in('status', OPEN_CONTRIBUTIONS),
    supabase.from('contributions').select('created_at').in('status', OPEN_CONTRIBUTIONS).order('created_at').limit(1),
    supabase.from('document_imports').select('id', { count: 'exact', head: true }).eq('status', 'review'),
    supabase.from('document_imports').select('id', { count: 'exact', head: true }).eq('status', 'review').eq('model_name', STRUCTURED_MODEL_NAME).eq('analysis->document->>origin', 'vigia'),
    supabase.from('document_imports').select('created_at, origin:analysis->document->>origin').eq('status', 'review').order('created_at').limit(25),
    supabase.from('audit_log').select('id, created_at, summary, actor_label, changed_fields').eq('object_type', 'automation_run').order('created_at', { ascending: false }).limit(20),
  ])
  const vigia = vigiaDocs.count || 0
  return buildOperationalItems({
    contributions: contributions.count || 0,
    oldestContribution: oldestContribution.data?.[0]?.created_at || null,
    vigiaDocs: vigia,
    otherDocs: Math.max(0, (reviewDocs.count || 0) - vigia),
    oldestOtherDoc: (oldestDocs.data || []).find((row) => row.origin !== 'vigia')?.created_at || null,
    runs: runs.data || [],
    now,
  })
}
