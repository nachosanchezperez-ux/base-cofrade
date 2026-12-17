'use client'

import Link from 'next/link'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { approveReadyInBatchAction } from './actions'
import styles from './editorial.module.css'

// HC-EDITORIAL-INBOX-03 · La Bandeja abre por lotes: un trabajo por fila, con lo
// que se puede aprobar de una vez y lo que hay que mirar una a una.

const DAY = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', timeZone: 'Europe/Madrid' })
const formatDay = (value) => (value ? DAY.format(new Date(value.length === 10 ? `${value}T12:00:00Z` : value)) : '')

export function ApproveReadyButton({ batchId, ready, conflicts, label, compact = false }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  async function approve() {
    if (busy) return
    const rest = conflicts ? ` Las ${conflicts} con conflictos quedan pendientes para revisarlas una a una.` : ''
    if (!window.confirm(`Se aprobarán ${ready} propuestas de «${label}».${rest} No se publica nada hasta que prepares la publicación. ¿Has revisado una muestra?`)) return
    setBusy(true)
    setMessage('')
    try {
      const result = await approveReadyInBatchAction({ importId: batchId, expected: ready })
      setMessage(`${result.changed} aprobadas${result.left ? ` · quedan ${result.left} pendientes` : ''}.`)
      router.refresh()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudo aprobar el lote.')
    } finally {
      setBusy(false)
    }
  }

  return <span className={styles.approveReady}>
    <button type="button" className={compact ? styles.secondaryButton : styles.primaryButton} disabled={busy} onClick={approve}>{busy ? 'Aprobando…' : `Aprobar las ${ready} sin conflictos`}</button>
    {message ? <small role="status">{message}</small> : null}
  </span>
}

export default function BatchQueue({ queue, canDecide, listHref }) {
  const total = queue.reduce((sum, entry) => sum + entry.pending, 0)
  if (!queue.length) return <div className={styles.emptyBox}>No hay novedades pendientes.</div>
  return <section className={styles.queue} aria-label="Lotes con propuestas pendientes">
    <div className={styles.listHead}>
      <span><b>{queue.length}</b> lote{queue.length === 1 ? '' : 's'} por revisar · {total} propuestas</span>
      <Link className={styles.linkButton} href={listHref}>Ver todas en lista</Link>
    </div>
    {queue.map((entry) => <article key={entry.id} className={styles.queueItem}>
      <header>
        <strong>{entry.label}</strong>
        <small>{formatDay(entry.createdAt)}{entry.origin ? ` · ${entry.origin}` : ''}</small>
      </header>
      <p className={styles.queueCounts}>
        <span><b>{entry.pending}</b> pendientes</span>
        <span><b>{entry.ready}</b> sin conflictos</span>
        {entry.conflicts ? <span className={styles.warnText}><b>{entry.conflicts}</b> con conflictos</span> : null}
        {entry.nextDate ? <span className={styles.queueDate}>Próximo acto: {formatDay(entry.nextDate)}</span> : <span className={styles.muted}>Sin fecha próxima</span>}
      </p>
      {entry.kinds.length ? <p className={styles.muted}>{entry.kinds.map((kind) => `${kind.label} (${kind.count})`).join(' · ')}</p> : null}
      <div className={styles.batchActions}>
        <Link className={styles.secondaryButton} href={`/panel/editorial?lote=${entry.id}`}>Revisar{entry.conflicts ? ' (conflictos primero)' : ''}</Link>
        {canDecide && entry.ready ? <ApproveReadyButton batchId={entry.id} ready={entry.ready} conflicts={entry.conflicts} label={entry.label} compact /> : null}
      </div>
    </article>)}
  </section>
}
