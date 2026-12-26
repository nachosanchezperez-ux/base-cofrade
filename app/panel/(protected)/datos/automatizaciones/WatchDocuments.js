'use client'

import Link from 'next/link'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { discardStructuredImportAction } from '../ingestion/estructurada/actions'
import { countsLine } from '@/lib/panel/source-watch-documents'
import styles from '@/app/panel/panel.module.css'

const DATE = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', timeZone: 'Europe/Madrid' })

const ACT = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Madrid' })
const PRIORITY = { P0: 'Urgente', P1: 'Importante', P2: 'Sin prisa' }

function DiscardButton({ doc }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function discard() {
    if (busy || !window.confirm(`¿Descartar la propuesta del vigía de «${doc.owner}»? No se borra: queda en el historial como descartada y no se vuelve a proponer.`)) return
    setBusy(true)
    setError('')
    try {
      await discardStructuredImportAction(doc.id)
      router.refresh()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'No se pudo descartar.')
      setBusy(false)
    }
  }
  return <>
    <button type="button" className={styles.rowLink} style={{ background: 'none', border: 0, cursor: 'pointer', padding: 0 }} disabled={busy} onClick={discard}>{busy ? 'Descartando…' : 'Descartar'}</button>
    {error ? <small style={{ display: 'block', color: 'var(--panel-red)' }}>{error}</small> : null}
  </>
}

function Line({ doc, canEdit }) {
  return <div>
    <span>
      <strong>{doc.owner}</strong>
      {doc.open ? <small style={{ display: 'block', marginTop: 3, fontWeight: 700, color: doc.priority === 'P0' ? 'var(--panel-red)' : 'inherit' }}>{PRIORITY[doc.priority]}{doc.past ? ' · el acto ya pasó' : doc.next ? ` · ${ACT.format(new Date(`${doc.next}T12:00:00Z`))}` : ''}</small> : null}
      <small style={{ display: 'block', marginTop: 3 }}>{doc.statusLabel} · {countsLine(doc)} · {doc.createdAt ? DATE.format(new Date(doc.createdAt)) : ''}{doc.stale ? ` · lleva ${doc.ageDays} días sin revisar` : ''}</small>
      {doc.title ? <small style={{ display: 'block', marginTop: 3 }}>{doc.url ? <a href={doc.url} target="_blank" rel="noreferrer">{doc.title}</a> : doc.title}</small> : null}
    </span>
    <span style={{ display: 'inline-flex', gap: 14, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
      {doc.open && canEdit ? <DiscardButton doc={doc} /> : null}
      <Link className={styles.rowLink} href={doc.href}>{doc.open ? 'Revisar' : 'Ver'} <span>→</span></Link>
    </span>
  </div>
}

export default function WatchDocuments({ open, closed, canEdit }) {
  return <div className={styles.panelCard}><div className={styles.moduleList}>
    {open.length ? open.map((doc) => <Line key={doc.id} doc={doc} canEdit={canEdit} />) : <div><span>No hay propuestas del vigía pendientes de revisar.</span></div>}
    {closed.length ? <details>
      <summary style={{ cursor: 'pointer', padding: '10px 0', fontSize: '.8rem' }}>{closed.length} cerrada{closed.length === 1 ? '' : 's'} recientemente</summary>
      <div className={styles.moduleList}>{closed.map((doc) => <Line key={doc.id} doc={doc} canEdit={false} />)}</div>
    </details> : null}
  </div></div>
}
