'use client'

import Link from 'next/link'
import { useActionState, useEffect, useState } from 'react'
import { runSourceWatchFromPanel } from './actions'
import styles from '@/app/panel/panel.module.css'

const LABELS = { nueva: 'nuevas', rectificacion: 'rectificaciones', cancelacion: 'cancelaciones', duplicado: 'duplicadas' }

// La simulación no escribe nada en la base: la última se recuerda en este navegador.
const LAST_DRY = 'hc-vigia-ultima-simulacion'
const DATE = new Intl.DateTimeFormat('es-ES', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Madrid' })

export default function SourceWatchRunner({ failed = 0, paused = false }) {
  const [lastDry, setLastDry] = useState(null)
  const [state, action, pending] = useActionState(runSourceWatchFromPanel, null)
  const [confirm, setConfirm] = useState(false)
  const s = state?.summary
  useEffect(() => {
    try {
      if (state?.ok && state.mode === 'dry') {
        const { sources, documents } = state.summary
        window.localStorage.setItem(LAST_DRY, JSON.stringify({ at: Date.now(), reviewed: sources.reviewed, documents: documents.length }))
      }
      setLastDry(JSON.parse(window.localStorage.getItem(LAST_DRY) || 'null'))
    } catch {}
  }, [state])
  return <div className={styles.panelCard}>
    <form action={action} style={{ display: 'grid', gap: 12 }}>
      <p style={{ margin: 0 }}>Revisa hasta 24 webs oficiales por lote, empezando por las que llevan más tiempo sin revisarse. <b>Simular</b> no escribe nada. <b>Ejecutar</b> deja las propuestas en Ingesta estructurada para revisarlas: no crea lotes ni publica.</p>
      <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
        <input type="checkbox" name="confirm" value="si" checked={confirm} onChange={(event) => setConfirm(event.target.checked)} style={{ marginTop: 3 }} />
        <span>Quiero dejar las propuestas a mi nombre en Ingesta estructurada.</span>
      </label>
      {failed ? <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
        <input type="checkbox" name="failed" value="si" style={{ marginTop: 3 }} />
        <span>Reintentar solo las webs con error ({failed}).</span>
      </label> : null}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className={styles.secondaryButton} type="submit" name="mode" value="dry" disabled={pending}>{pending ? 'Revisando webs…' : 'Simular'}</button>
        <button className={styles.primaryButton} type="submit" name="mode" value="real" disabled={pending || !confirm || paused}>Ejecutar</button>
      </div>
      <small aria-live="polite">{pending ? 'Puede tardar hasta un minuto.' : paused ? 'En pausa: solo se puede simular.' : lastDry ? `Última simulación en este dispositivo: ${DATE.format(lastDry.at)} · ${lastDry.reviewed} webs · ${lastDry.documents} propuestas posibles.` : ''}</small>
    </form>
    {state && !state.ok ? <p role="alert" style={{ color: 'var(--panel-red)' }}>{state.error}</p> : null}
    {s ? <div style={{ marginTop: 12 }} data-source-watch-result={state.mode}>
      <strong>{state.mode === 'real' ? 'Ejecución registrada' : 'Simulación (sin escribir nada)'}</strong>
      <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
        <li>{s.sources.reviewed} de {s.sources.total} webs · {s.sources.ok} con canal · {s.sources.unreachable.length} inaccesibles{s.sources.deferred ? ` · ${s.sources.deferred} sin tiempo, primeras en el próximo lote` : ''} · {Math.round(s.durationMs / 1000)} s</li>
        <li>{s.items.items} publicaciones · {s.items.sourcesChanged} webs con cambios · {s.items.sourcesUnchanged} sin cambios desde la última vuelta{s.items.doubtful ? ` · ${s.items.doubtful} detecciones dudosas sin proponer` : ''}{s.items.pending ? ` · ${s.items.pending} ya pendientes por otra vía` : ''}</li>
        <li>{Object.entries(LABELS).map(([key, label]) => `${s.proposals[key]} ${label}`).join(' · ')}</li>
        <li>{s.documents.length} {s.documents.length === 1 ? 'propuesta' : 'propuestas'} a revisión{s.notices?.length ? ` · ${s.notices.length} ${s.notices.length === 1 ? 'aviso' : 'avisos'} para leer` : ''}{s.skippedDocuments ? ` · ${s.skippedDocuments} ya preparadas antes` : ''}</li>
        {s.errors.length ? <li>Avisos: {s.errors.slice(0, 4).join(' · ')}</li> : null}
      </ul>
      {s.documents.length ? <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
        {s.documents.map((doc) => <li key={doc.sha}>{doc.owner}: {doc.records} {doc.records === 1 ? 'registro' : 'registros'} ({doc.outcomes.join(', ')}){doc.id ? <> · <Link href={`/panel/datos/ingestion/estructurada/${doc.id}`}>Revisar →</Link></> : null}</li>)}
      </ul> : null}
    </div> : null}
  </div>
}
