'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  discardStructuredImportAction,
  reresolveStructuredImportAction,
  saveStructuredDecisionsAction,
  stageStructuredImportAction,
} from '../actions'
import styles from '../../ingestion.module.css'
import local from '../structured.module.css'

const STATUS = {
  ready: { label: 'Listo', className: 'ready' },
  possible: { label: 'Revisar', className: 'possible' },
  duplicate: { label: 'Ya existe', className: 'duplicate' },
  blocked: { label: 'Bloqueado', className: 'blocked' },
}

const STATE_LABELS = {
  exact: 'Coincidencia exacta',
  semantic: 'Coincidencia por nombre',
  contextual: 'Elegida por contexto',
  ambiguous: 'Varias posibles',
  potential: 'Posible',
  new: 'No existe',
}

// HC-AUTOMATION-02 · Clases del vigía de fuentes.
const CHANGE_LABELS = { rectificacion: 'Rectificación', cancelacion: 'Cancelación' }

export default function StructuredReview({ id, canEdit, status, sourceUrl, bulkImportId, blockedBatch, counts, certification, recordsInBatch, items, initialDecisions }) {
  const router = useRouter()
  const [decisions, setDecisions] = useState(initialDecisions)
  const [dirty, setDirty] = useState(false)
  const [working, setWorking] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [filter, setFilter] = useState('all')

  const includedNow = useMemo(() => items.filter((item) => !item.blocking.length && (decisions.include[item.index] ?? item.defaultInclude)).length, [items, decisions])
  const visible = items.filter((item) => filter === 'all' || item.status === filter || (filter === 'included' && (decisions.include[item.index] ?? item.defaultInclude)))

  function toggle(index, value) {
    setDecisions((current) => ({ ...current, include: { ...current.include, [index]: value } }))
    setDirty(true)
  }

  function choose(key, value) {
    setDecisions((current) => ({ ...current, refs: { ...current.refs, [key]: value } }))
    setDirty(true)
  }

  async function run(kind) {
    if (working) return
    setWorking(kind)
    setError('')
    setNotice('')
    try {
      if (kind === 'save') {
        await saveStructuredDecisionsAction(id, decisions)
        setDirty(false)
        setNotice('Revisión guardada. Duplicados y certificación recalculados.')
        router.refresh()
      } else if (kind === 'stage') {
        const result = await stageStructuredImportAction(id, decisions)
        setNotice(result.blocked ? 'Lote generado, pero el preflight lo bloquea: ábrelo en Importar para ver por qué.' : 'Lote generado en borrador. Revísalo y aplícalo desde Importar.')
        router.refresh()
      } else if (kind === 'reresolve') {
        await reresolveStructuredImportAction(id)
        setNotice('Entidades buscadas de nuevo.')
        router.refresh()
      } else if (kind === 'discard') {
        if (!window.confirm('¿Descartar esta incorporación? No se borra nada de la base.')) return
        await discardStructuredImportAction(id)
        router.push('/panel/datos/ingestion/estructurada')
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'No se pudo completar la acción.')
    } finally {
      setWorking('')
    }
  }

  return <div className={styles.workspace}>
    <section className={styles.card}>
      <div className={local.summaryGrid}>
        <div><strong>{counts.total}</strong><span>registros</span></div>
        <div><strong>{counts.ready}</strong><span>listos</span></div>
        <div><strong>{counts.possible}</strong><span>a revisar</span></div>
        <div><strong>{counts.duplicate}</strong><span>ya existen</span></div>
        <div><strong>{counts.blocked}</strong><span>bloqueados</span></div>
        <div><strong>{includedNow}</strong><span>entrarán</span></div>
      </div>
      <div className={local.certLine}>
        <b>Certificador</b>
        {certification.skipped ? <span>No se ejecuta tras generar el lote.</span>
          : certification.error ? <span className={local.bad}>{certification.error}</span>
            : <span>P0 {certification.summary.P0 || 0} · P1 {certification.summary.P1 || 0} · P2 {certification.summary.P2 || 0} (como si ya estuviera publicado)</span>}
      </div>
      {sourceUrl ? <a className={styles.sourceLink} href={sourceUrl} target="_blank" rel="noreferrer">{sourceUrl}</a> : null}
      {bulkImportId ? <div className={blockedBatch ? styles.warningBox : styles.successBox}>
        {blockedBatch ? 'El lote está bloqueado en el preflight.' : 'Lote preparado en borrador. Nada se ha publicado.'}
        <div className={styles.inlineLinks}><Link className={styles.primaryButton} href={`/panel/datos/importar/${bulkImportId}`}>Abrir el lote en Importar</Link></div>
      </div> : null}
      {status !== 'review' && !bulkImportId ? <div className={styles.warningBox}>Esta incorporación está {status === 'discarded' ? 'descartada' : status}.</div> : null}
    </section>

    <div className={local.filters} role="tablist" aria-label="Filtrar registros">
      {[['all', 'Todos'], ['included', 'Entrarán'], ['possible', 'Revisar'], ['duplicate', 'Ya existen'], ['blocked', 'Bloqueados']].map(([value, label]) => (
        <button key={value} type="button" role="tab" aria-selected={filter === value} className={filter === value ? local.filterActive : local.filter} onClick={() => setFilter(value)}>{label}</button>
      ))}
    </div>

    <div className={local.list}>
      {visible.map((item) => {
        const included = !item.blocking.length && (decisions.include[item.index] ?? item.defaultInclude)
        const meta = STATUS[item.status] || STATUS.ready
        return <article key={item.index} className={`${local.item} ${included ? local.itemOn : ''}`}>
          <header className={local.itemHeader}>
            <label className={local.check}>
              <input type="checkbox" checked={included} disabled={!canEdit || Boolean(item.blocking.length)} onChange={(event) => toggle(item.index, event.target.checked)} />
              <span><small>{item.index + 1} · {item.kindLabel}{item.date ? ` · ${item.date}` : ''}</small><strong>{item.title}</strong></span>
            </label>
            <span className={`${local.badge} ${local[meta.className]}`}>{meta.label}</span>
          </header>

          {item.facts.length ? <dl className={local.facts}>{item.facts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}</dl> : null}

          {item.references.length ? <div className={local.refs}>
            {item.references.map((reference) => {
              const chosen = decisions.refs[reference.key] ?? reference.defaultId
              return <label key={reference.key} className={local.ref}>
                <span><b>{reference.typeLabel}</b> «{reference.name}» <em>{STATE_LABELS[reference.state] || reference.state}{reference.note ? ` · ${reference.note}` : ''}</em></span>
                {reference.candidates.length ? <select value={chosen} disabled={!canEdit} onChange={(event) => choose(reference.key, event.target.value)}>
                  <option value="">— Sin vincular —</option>
                  {reference.candidates.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.name}{candidate.status && candidate.status !== 'published' ? ` (${candidate.status})` : ''}{candidate.context ? ' · de la Hermandad' : ''}</option>)}
                </select> : <span className={local.bad}>No existe en Hilo Cofrade</span>}
              </label>
            })}
          </div> : null}

          {item.change ? <p className={local.maybe}>{CHANGE_LABELS[item.change] || item.change}: actualiza el acto existente; no lo incorpores como acto nuevo.</p> : null}
          {item.detected ? <div>
            <p className={local.maybe}><b>{item.detected.reason}</b></p>
            {item.detected.diff.length ? <table className={local.diff}>
              <thead><tr><th scope="col">Dato</th><th scope="col">Antes</th><th scope="col">Ahora</th></tr></thead>
              <tbody>{item.detected.diff.map((entry) => <tr key={entry.field}><th scope="row">{entry.field}</th><td>{entry.before || 'No constaba'}</td><td><b>{entry.after}</b></td></tr>)}</tbody>
            </table> : null}
          </div> : null}
          {item.confidence ? <p className={local.soft}>Detectado por el vigía · confianza {item.confidence}</p> : null}
          {item.blocking.map((message) => <p key={message} className={local.blocking}>{message}</p>)}
          {item.duplicates.map((duplicate) => <p key={`${duplicate.table}-${duplicate.id}-${duplicate.label}`} className={duplicate.level === 'duplicate' ? local.dupe : local.maybe}>
            {duplicate.level === 'duplicate' ? 'Ya registrado: ' : duplicate.pending ? '' : 'Parecido: '}
            {duplicate.editorPath ? <Link href={duplicate.editorPath}>{duplicate.label}</Link> : duplicate.label}
          </p>)}
          {item.warnings.map((warning) => <p key={warning.message} className={local.soft}>{warning.message}{warning.editorPath ? <> · <Link href={warning.editorPath}>abrir</Link></> : null}</p>)}
          {item.certifier.length ? <ul className={local.cert}>
            {item.certifier.map((issue, position) => <li key={`${issue.check}-${position}`}><b className={local[issue.priority]}>{issue.priority}</b> {issue.title}<span>{issue.evidence}</span></li>)}
          </ul> : null}
          {item.evidence ? <blockquote className={local.evidence}>«{item.evidence}»</blockquote> : null}
          {item.confidence && item.sourceUrl ? <a className={styles.sourceLink} href={item.sourceUrl} target="_blank" rel="noreferrer">Abrir la publicación original</a> : null}
        </article>
      })}
      {!visible.length ? <div className={styles.emptyBox}>No hay registros con este filtro.</div> : null}
    </div>

    {canEdit ? <div className={local.stickyBar}>
      {error ? <div className={styles.errorBox}>{error}</div> : null}
      {notice ? <div className={styles.successBox}>{notice}</div> : null}
      {dirty ? <p className={local.soft}>Hay cambios sin guardar: guarda para recalcular duplicados y certificación.</p> : null}
      <div className={local.barButtons}>
        <button type="button" className={styles.secondaryButton} disabled={Boolean(working) || !dirty} onClick={() => run('save')}>{working === 'save' ? 'Guardando…' : 'Guardar'}</button>
        <button type="button" className={styles.primaryButton} disabled={Boolean(working) || dirty || !includedNow} onClick={() => run('stage')}>{working === 'stage' ? 'Generando…' : `Generar lote (${includedNow})`}</button>
      </div>
      <div className={local.barSecondary}>
        <button type="button" className={local.linkButton} disabled={Boolean(working)} onClick={() => run('reresolve')}>Volver a buscar entidades</button>
        <button type="button" className={local.linkButton} disabled={Boolean(working)} onClick={() => run('discard')}>Descartar</button>
        <span>{recordsInBatch} filas en el lote · todo en borrador</span>
      </div>
    </div> : null}
  </div>
}
