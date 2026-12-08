'use client'

import Link from 'next/link'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { checkStructuredInputAction, prepareStructuredImportAction } from './actions'
import styles from '../ingestion.module.css'
import local from './structured.module.css'

const KIND_LABELS = { iguala: 'Igualá', culto: 'Culto', procesion: 'Procesión', concierto: 'Concierto', cambio_musical: 'Cambio musical' }

function statusLabel(item) {
  if (item.application_summary?.bulk_import_id) return item.application_summary.blocked ? 'Lote bloqueado' : 'Lote preparado'
  return { review: 'En revisión', applied: 'Aplicado', discarded: 'Descartado', failed: 'Fallido' }[item.status] || item.status
}

function formatDate(value) {
  return value ? new Intl.DateTimeFormat('es-ES', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value)) : '—'
}

export default function StructuredStart({ canEdit, template, recent }) {
  const router = useRouter()
  const [text, setText] = useState('')
  const [check, setCheck] = useState(null)
  const [working, setWorking] = useState('')
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)

  async function run(kind) {
    if (!canEdit || working) return
    setWorking(kind)
    setError('')
    try {
      if (kind === 'check') {
        setCheck(await checkStructuredInputAction({ text }))
      } else {
        const result = await prepareStructuredImportAction({ text })
        router.push(`/panel/datos/ingestion/estructurada/${result.id}`)
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'No se pudo procesar el documento.')
    } finally {
      setWorking('')
    }
  }

  async function copyTemplate() {
    try {
      await navigator.clipboard.writeText(template)
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch {
      setCopied(false)
    }
  }

  return <div className={styles.workspace}>
    <section className={styles.card}>
      <div className={styles.cardHeading}>
        <div><span className={styles.kicker}>Paso 1</span><h2>Pide los datos al asistente</h2></div>
        <span className={styles.status}>0 € · sin API</span>
      </div>
      <p className={styles.lead}>Copia estas instrucciones en ChatGPT, Claude o Work junto con la noticia, el cartel o el enlace. El asistente devuelve un JSON con el contrato; tú lo pegas abajo.</p>
      <div className={local.templateActions}>
        <button type="button" className={styles.secondaryButton} onClick={copyTemplate}>{copied ? 'Copiado ✓' : 'Copiar instrucciones'}</button>
      </div>
      <details className={local.template}><summary>Ver instrucciones</summary><pre>{template}</pre></details>
    </section>

    <section className={styles.card}>
      <div className={styles.cardHeading}>
        <div><span className={styles.kicker}>Paso 2</span><h2>Pega el resultado</h2></div>
        <span className={styles.status}>JSON · texto</span>
      </div>
      <p className={styles.lead}>Vale el bloque JSON tal cual sale del chat (con ```json) o texto «CLAVE: valor» con un registro por bloque separado por «---». Nada se publica: primero verás la vista previa.</p>
      <label className={styles.field}>
        <span>Documento</span>
        <textarea
          className={local.input}
          value={text}
          onChange={(event) => { setText(event.target.value); setCheck(null) }}
          placeholder={'FUENTE: https://…\nTITULO: Convocatoria de igualás\n\nTIPO: iguala\nHERMANDAD: …\nPASO: …\nFECHA: 12/12/2026\nHORA: 21:00\nEVIDENCIA: …\n---\nTIPO: cambio_musical\n…'}
          disabled={!canEdit || Boolean(working)}
          spellCheck={false}
          autoCapitalize="off"
        />
        <small>{text.length.toLocaleString('es-ES')} caracteres · máximo 200.000</small>
      </label>
      <div className={styles.actions}>
        <button type="button" className={styles.secondaryButton} disabled={!canEdit || !text.trim() || Boolean(working)} onClick={() => run('check')}>{working === 'check' ? 'Comprobando…' : 'Comprobar'}</button>
        <button type="button" className={styles.primaryButton} disabled={!canEdit || !text.trim() || Boolean(working)} onClick={() => run('prepare')}>{working === 'prepare' ? 'Cruzando con la base…' : 'Preparar revisión'}</button>
      </div>
      {!canEdit ? <div className={styles.warningBox}>Tu perfil puede consultar, pero solo administradores y editores preparan incorporaciones.</div> : null}
      {error ? <div className={styles.errorBox}>{error}</div> : null}
      {check ? <div className={check.ok ? styles.successBox : styles.warningBox}>
        <strong>{check.format === 'json' ? 'JSON' : 'Texto'} · {check.records.length} registro{check.records.length === 1 ? '' : 's'} · {check.records.filter((record) => !record.errors.length).length} válido{check.records.filter((record) => !record.errors.length).length === 1 ? '' : 's'}</strong>
        {check.source?.url ? <div className={local.sourceLine}>Fuente: {check.source.url}</div> : null}
        {check.errors.length ? <ul>{check.errors.map((message) => <li key={message}>{message}</li>)}</ul> : null}
        <ul className={local.checkList}>
          {check.records.map((record) => <li key={record.index}>
            <b>{record.index + 1}. {KIND_LABELS[record.kind] || 'Sin tipo'}</b> {record.label} {record.date ? `· ${record.date}` : ''}
            {record.errors.map((message) => <span key={message} className={local.bad}>{message}</span>)}
            {record.warnings.map((message) => <span key={message} className={local.soft}>{message}</span>)}
          </li>)}
        </ul>
      </div> : null}
    </section>

    <section className={styles.card}>
      <div className={styles.cardHeading}><div><span className={styles.kicker}>Historial</span><h2>Últimas incorporaciones</h2></div></div>
      {recent.length ? <div className={styles.historyList}>
        {recent.map((item) => <article key={item.id}>
          <div className={styles.historyMain}>
            <div><strong>{item.source_title || item.source_url}</strong><span>{formatDate(item.created_at)}</span></div>
            <span className={styles.status}>{statusLabel(item)}</span>
          </div>
          <div className={styles.historyActions}>
            <span className={styles.sourceUrl}>{item.source_url}</span>
            <Link className={styles.secondaryButton} href={`/panel/datos/ingestion/estructurada/${item.id}`}>Abrir</Link>
          </div>
        </article>)}
      </div> : <div className={styles.emptyBox}>Todavía no hay incorporaciones estructuradas.</div>}
    </section>
  </div>
}
