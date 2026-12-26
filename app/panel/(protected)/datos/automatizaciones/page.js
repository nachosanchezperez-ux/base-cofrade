import Link from 'next/link'
import { requirePanelUser } from '@/lib/panel/auth'
import { createClient } from '@/lib/supabase/server'
import { STRUCTURED_MODEL_NAME } from '@/lib/ingest/structured/contract'
import { GITHUB_ONLY_JOBS, ageLabel, groupRunsByJob, loadAllRuns, nextRun, recentNotices, weeklyMetrics } from '@/lib/panel/automations'
import styles from '@/app/panel/panel.module.css'
import { madridToday } from '@/lib/integrity/model'
import { sourceCoverage, watchEnabled } from '@/lib/source-watch/circuit'
import { supabaseWatchStore } from '@/lib/source-watch/cycle'
import { loadWatchSources } from '@/lib/source-watch/run'
import { selectAllRows } from '@/lib/supabase/query-all'
import vercelConfig from '@/vercel.json'
import { setSourceWatchPaused } from './actions'
import SourceWatchRunner from './SourceWatchRunner'
import WatchDocuments from './WatchDocuments'
import { splitWatchDocuments } from '@/lib/panel/source-watch-documents'

// HC-AUTOMATION-02 · Automatizaciones: solo lecturas (audit_log, Ingesta, Importar).
export const metadata = { title: 'Automatizaciones · Panel' }
export const dynamic = 'force-dynamic'
// El vigía lanzado desde aquí revisa 24 webs con un presupuesto de 45 s.
export const maxDuration = 60

const REPO = 'https://github.com/nachosanchezperez-ux/base-cofrade/actions/workflows'
const STATE = { correcta: 'Correcta', avisos: 'Con avisos', fallo: 'Fallo' }

function must(result, label) {
  if (result.error) throw new Error(`${label}: ${result.error.message}`)
  return result
}

const COVERAGE = [
  ['revisada', 'Revisadas', 'Leídas bien en los últimos 14 días'],
  ['pendiente', 'Pendientes', 'Todavía sin leer; van primero en el próximo lote'],
  ['fallida', 'Con error', 'Se reintentan solas en los dos lotes siguientes'],
  ['atrasada', 'Atrasadas', 'Más de 14 días sin una lectura correcta'],
  ['manual', 'Revisión manual', 'No publican un canal que el vigía pueda leer'],
]
const NOTICE_LABELS = { suspension: 'Suspensión', musica: 'Acompañamiento musical', capataces: 'Capataces', recorrido: 'Recorrido', sede: 'Sede o templo', comunicado: 'Comunicado' }
const DAY = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', timeZone: 'Europe/Madrid' })

function SourceGroup({ label, help, total, sources }) {
  return <div><details style={{ width: '100%' }}>
    <summary style={{ cursor: 'pointer', minHeight: 32 }}><strong>{total}</strong> <span>{label} · {help}</span></summary>
    {sources.length ? <ul style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: '.85rem' }}>
      {sources.map((source) => <li key={source.origin} style={{ overflowWrap: 'anywhere' }}><a href={source.origin} target="_blank" rel="noreferrer">{source.owner}</a>{source.lastOk ? ` · leída el ${DAY.format(new Date(`${source.lastOk}T12:00:00Z`))}` : ''}{source.failures ? ` · ${source.failures} ${source.failures === 1 ? 'fallo' : 'fallos seguidos'} (${source.reason})` : source.reason ? ` · ${source.reason}` : ''}</li>)}
    </ul> : null}
  </details></div>
}

function RunLine({ run }) {
  const parts = []
  if (run.sourcesReviewed !== null) parts.push(`${run.sourcesReviewed} de ${run.sourcesTotal} webs`)
  if (run.proposals) parts.push(`${run.proposals.nueva} nuevas · ${run.proposals.rectificacion} rectificaciones · ${run.proposals.cancelacion} cancelaciones · ${run.proposals.duplicado} duplicadas`)
  if (run.documents !== null) parts.push(`${run.documents} a revisión`)
  if (run.anonymized !== null) parts.push(`${run.anonymized} contactos anonimizados · ${run.attachments} archivos · ${run.attempts} intentos`)
  if (run.requests?.web) parts.push(`${run.requests.web} peticiones a webs · ${(run.requests.bytes / 1048576).toFixed(1)} MB${run.requests.supabase ? ` · ${run.requests.supabase} consultas` : ''}`)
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
  // Sin `input_text` ni registros: solo lo que se muestra en la lista.
  const watchDocuments = () => supabase.from('document_imports').select('id, status, source_title, created_at, vigia:analysis->vigia, src:analysis->document->source, applied:application_summary->applied_count').eq('model_name', STRUCTURED_MODEL_NAME).eq('analysis->document->>origin', 'vigia').order('created_at', { ascending: false })
  const store = supabaseWatchStore(supabase, { modelName: STRUCTURED_MODEL_NAME })
  const now = new Date()
  const [runs, openDocs, closedDocs, openBatches, sources, { checkpoint }, paused] = await Promise.all([
    loadAllRuns(supabase, 60),
    selectAllRows(() => watchDocuments().eq('status', 'review')),
    watchDocuments().neq('status', 'review').limit(20),
    supabase.from('bulk_imports').select('id', { count: 'exact', head: true }).in('status', ['staging', 'ready']).eq('metadata->>origin', 'vigia'),
    loadWatchSources(supabase),
    store.loadCheckpoint(),
    store.isPaused(),
  ])
  const jobs = groupRunsByJob(runs)
  must(openDocs, 'No se pudieron leer las propuestas del vigía')
  must(closedDocs, 'No se pudieron leer las propuestas cerradas del vigía')
  const documents = splitWatchDocuments([...openDocs.data, ...closedDocs.data], now)
  const pending = { 'source-watch': documents.open.length }
  const coverage = sourceCoverage(sources, checkpoint, { today: madridToday(now), now })
  const notices = recentNotices(runs, now)
  const week = weeklyMetrics(runs, now)
  const lastGood = jobs.find((job) => job.job === 'source-watch')?.runs.find((run) => run.state === 'correcta')
  const next = nextRun(vercelConfig, { enabled: watchEnabled(), paused, now })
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
      <SourceWatchRunner failed={coverage.counts.fallida} paused={paused} />
      <form action={setSourceWatchPaused} style={{ marginTop: 12 }}>
        <input type="hidden" name="paused" value={paused ? 'no' : 'si'} />
        <button className={styles.secondaryButton} type="submit">{paused ? 'Reanudar el vigía' : 'Pausar el vigía'}</button>
        <small style={{ display: 'block', marginTop: 6 }}>{paused ? 'En pausa: no se hace ninguna ejecución real, ni a mano ni programada.' : 'La pausa detiene al momento las ejecuciones nuevas, a mano y programadas.'}</small>
      </form>
    </section> : null}

    <section className={styles.editorSection} id="fuentes-vigia" aria-labelledby="watch-sources-title">
      <div className={styles.sectionHeading}><div><span className={styles.eyebrow}>Cobertura</span><h2 id="watch-sources-title">Webs del vigía</h2></div><p>{coverage.counts.total} webs oficiales · {coverage.counts.day} leídas en 24 h · {coverage.counts.ever} leídas alguna vez. {paused ? 'Vigía en pausa.' : next ? `Próxima ejecución: ${new Date(next).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', dateStyle: 'short', timeStyle: 'short' })}.` : 'Sin ejecución programada.'} {lastGood ? `Última sin avisos: ${ageLabel(lastGood.at)}.` : ''}</p></div>
      <div className={styles.panelCard}><div className={styles.moduleList}>
        {COVERAGE.map(([state, label, help]) => <SourceGroup key={state} label={label} help={help} total={coverage.counts[state]} sources={coverage.list.filter((source) => source.state === state)} />)}
      </div></div>
      <p style={{ margin: '12px 0 0', fontSize: '.85rem' }}>Últimos 7 días: {week.runs} {week.runs === 1 ? 'ejecución real' : 'ejecuciones reales'}{week.failedRuns ? ` y ${week.failedRuns} fallidas` : ''} · {week.items} publicaciones · {week.documents} propuestas · {week.changes} rectificaciones o suspensiones · {week.duplicates} duplicados evitados.{week.enough ? ` Lecturas correctas: ${Math.round(100 * week.ok / Math.max(1, week.reviewed))} %.` : ' Aún no hay ejecuciones suficientes para calcular porcentajes.'}</p>
    </section>

    <section className={styles.editorSection} id="avisos-vigia" aria-labelledby="watch-notices-title">
      <div className={styles.sectionHeading}><div><span className={styles.eyebrow}>Para leer</span><h2 id="watch-notices-title">Avisos de las webs</h2></div><p>Suspensiones, música, capataces, recorridos, cambios de sede y comunicados de los últimos 14 días. No generan propuesta: ábrelos y decide.</p></div>
      <div className={styles.panelCard}><div className={styles.moduleList}>
        {notices.length ? notices.slice(0, 40).map((notice) => <div key={notice.i}>
          <span><strong>{notice.o}</strong><small style={{ display: 'block', marginTop: 3 }}>{NOTICE_LABELS[notice.k] || 'Aviso'} · {DAY.format(new Date(`${notice.d}T12:00:00Z`))}</small><small style={{ display: 'block', marginTop: 3, overflowWrap: 'anywhere' }}>{notice.t}</small></span>
          <a className={styles.rowLink} href={notice.u} target="_blank" rel="noreferrer">Leer <span>→</span></a>
        </div>) : <div><span>Sin avisos en las últimas dos semanas.</span></div>}
      </div></div>
    </section>

    <section className={styles.editorSection} id="propuestas-vigia" aria-labelledby="watch-docs-title">
      <div className={styles.sectionHeading}><div><span className={styles.eyebrow}>Revisión</span><h2 id="watch-docs-title">Propuestas del vigía</h2></div><p>Revisar abre la propuesta en Ingesta estructurada para aprobarla y prepararla. Descartar la cierra sin borrar nada; el vigía no vuelve a proponer esas citas.</p></div>
      <WatchDocuments open={documents.open} closed={documents.closed} canEdit={canEdit} />
    </section>

    {jobs.map((job) => <section key={job.job} className={styles.editorSection}>
      <div className={styles.sectionHeading}>
        <div><span className={styles.eyebrow}>{job.where}</span><h2>{job.label}</h2></div>
        <p>{job.job === 'source-watch' && next ? 'Programada' : job.schedule} · {job.writes}. Se detiene con {job.stop}.{job.failures ? ` ${job.failures} fallos en las últimas ejecuciones.` : ''}</p>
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
