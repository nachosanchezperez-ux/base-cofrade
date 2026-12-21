import Link from 'next/link'
import { requirePanelUser } from '@/lib/panel/auth'
import { createClient } from '@/lib/supabase/server'
import { STRUCTURED_MODEL_NAME } from '@/lib/ingest/structured/contract'
import { GITHUB_ONLY_JOBS, ageLabel, groupRunsByJob } from '@/lib/panel/automations'
import styles from '@/app/panel/panel.module.css'
import SourceWatchRunner from './SourceWatchRunner'
import WatchDocuments from './WatchDocuments'
import { splitWatchDocuments } from '@/lib/panel/source-watch-documents'

// HC-AUTOMATION-02 · Automatizaciones: solo lecturas (audit_log, Ingesta, Importar).
export const metadata = { title: 'Automatizaciones · Panel' }
export const dynamic = 'force-dynamic'
// El vigía lanzado desde aquí revisa 16 webs con un presupuesto de 45 s.
export const maxDuration = 60

const REPO = 'https://github.com/nachosanchezperez-ux/base-cofrade/actions/workflows'
const STATE = { correcta: 'Correcta', avisos: 'Con avisos', fallo: 'Fallo' }

function must(result, label) {
  if (result.error) throw new Error(`${label}: ${result.error.message}`)
  return result
}

function RunLine({ run }) {
  const parts = []
  if (run.sourcesReviewed !== null) parts.push(`${run.sourcesReviewed} de ${run.sourcesTotal} webs`)
  if (run.proposals) parts.push(`${run.proposals.nueva} nuevas · ${run.proposals.rectificacion} rectificaciones · ${run.proposals.cancelacion} cancelaciones · ${run.proposals.duplicado} duplicadas`)
  if (run.documents !== null) parts.push(`${run.documents} a revisión`)
  if (run.anonymized !== null) parts.push(`${run.anonymized} contactos anonimizados · ${run.attachments} archivos · ${run.attempts} intentos`)
  if (run.durationMs) parts.push(`${Math.round(run.durationMs / 100) / 10} s`)
  if (run.trigger === 'panel') parts.push(run.actor ? `a mano · ${run.actor.replace(/ · Vigía de fuentes \(manual\)$/, '')}` : 'a mano')
  return <div>
    <span><strong>{STATE[run.state]}</strong><small style={{ display: 'block', marginTop: 3 }}>{new Date(run.at).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', dateStyle: 'short', timeStyle: 'short' })} · {parts.join(' · ')}</small>
      {run.errors.length ? <small style={{ display: 'block', marginTop: 3, color: 'var(--panel-red)' }}>{run.errors.slice(0, 3).join(' · ')}{run.errors.length > 3 ? ` · y ${run.errors.length - 3} más` : ''}</small> : null}
      {run.unreachable.length ? <small style={{ display: 'block', marginTop: 3 }}>Webs inaccesibles: {run.unreachable.map((entry) => `${entry.origin.replace(/^https?:\/\//, '')} (${entry.status})`).join(', ')}</small> : null}
    </span>
  </div>
}

export default async function AutomationsPage() {
  const user = await requirePanelUser()
  const supabase = await createClient()
  const [runs, watchDocs, openBatches] = await Promise.all([
    supabase.from('audit_log').select('id, created_at, summary, actor_label, changed_fields').eq('object_type', 'automation_run').order('created_at', { ascending: false }).limit(60),
    // Sin `input_text` ni registros: solo lo que se muestra en la lista.
    supabase.from('document_imports').select('id, status, source_title, created_at, vigia:analysis->vigia, src:analysis->document->source, applied:application_summary->applied_count').eq('model_name', STRUCTURED_MODEL_NAME).eq('analysis->document->>origin', 'vigia').order('created_at', { ascending: false }).limit(40),
    supabase.from('bulk_imports').select('id', { count: 'exact', head: true }).in('status', ['staging', 'ready']).eq('metadata->>origin', 'vigia'),
  ])
  must(runs, 'No se pudo leer el historial de ejecuciones')
  const jobs = groupRunsByJob(runs.data || [])
  must(watchDocs, 'No se pudieron leer las propuestas del vigía')
  const documents = splitWatchDocuments(watchDocs.data || [])
  const pending = { 'source-watch': documents.open.length }
  const canEdit = ['admin', 'editor'].includes(user.role)

  return <div className={styles.pageWrap}>
    <header className={styles.pageHeader}>
      <div>
        <span className={styles.eyebrow}>Sistema · solo lectura</span>
        <h1>Automatizaciones</h1>
        <p>Cada tarea programada deja una línea en el historial por ejecución. Nada de lo que aparece aquí se publica solo: las propuestas esperan en Ingesta estructurada, Bandeja editorial o Aportaciones.</p>
      </div>
      <Link className={styles.rowLink} href="/panel/datos">← Datos</Link>
    </header>

    <section className={styles.metricGrid} aria-label="Resumen de automatizaciones">
      {jobs.map((job) => <article key={job.job} className={styles.metricCard}>
        <span>{job.label}</span>
        <strong>{job.last ? STATE[job.last.state] : '—'}</strong>
        <small>{job.last ? `Última: ${ageLabel(job.last.at)}` : 'Sin ejecuciones registradas'}</small>
      </article>)}
      <article className={styles.metricCard}><span>Pendientes del vigía</span><strong>{pending['source-watch']}</strong><small>{openBatches.count ?? 0} lotes abiertos en la Bandeja</small></article>
    </section>

    {user.role === 'admin' ? <section className={styles.editorSection} aria-labelledby="source-watch-run-title">
      <div className={styles.sectionHeading}><div><span className={styles.eyebrow}>A mano · solo administración</span><h2 id="source-watch-run-title">Lanzar el vigía de fuentes</h2></div><p>Mientras no haya ejecución diaria, se lanza desde aquí. Cada ejecución real queda en el historial a tu nombre.</p></div>
      <SourceWatchRunner />
    </section> : null}

    <section className={styles.editorSection} id="propuestas-vigia" aria-labelledby="watch-docs-title">
      <div className={styles.sectionHeading}><div><span className={styles.eyebrow}>Revisión</span><h2 id="watch-docs-title">Propuestas del vigía</h2></div><p>Revisar abre la propuesta en Ingesta estructurada para aprobarla y prepararla. Descartar la cierra sin borrar nada; el vigía no vuelve a proponer esas citas.</p></div>
      <WatchDocuments open={documents.open} closed={documents.closed} canEdit={canEdit} />
    </section>

    {jobs.map((job) => <section key={job.job} className={styles.editorSection}>
      <div className={styles.sectionHeading}>
        <div><span className={styles.eyebrow}>{job.where}</span><h2>{job.label}</h2></div>
        <p>{job.schedule} · {job.writes}. Se detiene con {job.stop}.{job.failures ? ` ${job.failures} fallos en las últimas ejecuciones.` : ''}</p>
      </div>
      <div className={styles.panelCard}><div className={styles.moduleList}>
        {job.runs.length ? job.runs.map((run) => <RunLine key={run.id} run={run} />) : <div><span>Todavía no hay ninguna ejecución registrada.</span></div>}
        {job.pendingHref ? <div><span>{job.job === 'source-watch' ? `${pending['source-watch']} propuestas del vigía esperan revisión` : 'Aportaciones en revisión'}</span><Link className={styles.rowLink} href={job.job === 'source-watch' ? '#propuestas-vigia' : job.pendingHref}>Abrir <span>→</span></Link></div> : null}
      </div></div>
    </section>)}

    <section className={styles.editorSection}>
      <div className={styles.sectionHeading}><div><span className={styles.eyebrow}>GitHub Actions</span><h2>Tareas que aún no informan al Panel</h2></div><p>Su resultado solo se ve en GitHub. Pasarán a este historial en la fase E2.</p></div>
      <div className={styles.panelCard}><div className={styles.moduleList}>
        {GITHUB_ONLY_JOBS.map((job) => <div key={job.workflow}><span><strong>{job.label}</strong><small style={{ display: 'block', marginTop: 3 }}>{job.schedule}</small></span><a className={styles.rowLink} href={`${REPO}/${job.workflow}.yml`} target="_blank" rel="noreferrer">GitHub <span>→</span></a></div>)}
      </div></div>
    </section>
  </div>
}
