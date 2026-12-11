'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { closeBatchAction, decideProposalsAction, editProposalAction, preparePublicationAction, simulatePublicationAction } from './actions'
import { OPERATION_LABELS, stateLabel } from '@/lib/editorial/inbox-labels'
import styles from './editorial.module.css'

const DATE = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', timeZone: 'Europe/Madrid' })
const DATE_TIME = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })
const formatDate = (value, withTime = false) => (value ? (withTime ? DATE_TIME : DATE).format(new Date(value)) : '')

const ACTIONS = [
  ['approved', 'Aprobar', 'primary'],
  ['postponed', 'Aplazar', 'secondary'],
  ['rejected', 'Rechazar', 'danger'],
]

function groupSelection(uids, proposals) {
  const byUid = new Map(proposals.map((proposal) => [proposal.uid, proposal]))
  const groups = new Map()
  for (const uid of uids) {
    const proposal = byUid.get(uid)
    if (!proposal) continue
    groups.set(proposal.importId, [...(groups.get(proposal.importId) || []), proposal.key])
  }
  return [...groups.entries()].map(([importId, keys]) => ({ importId, keys }))
}

function Value({ text }) {
  if (!text) return <span className={styles.muted}>—</span>
  if (text.length <= 160) return <span>{text}</span>
  return <details className={styles.longValue}><summary>{text.slice(0, 120)}…</summary><p>{text}</p></details>
}

function Changes({ proposal }) {
  if (!proposal.changes.length) return null
  if (proposal.isNew) {
    return <dl className={styles.newFacts}>
      {proposal.changes.map((change) => <div key={change.column} className={change.edited ? styles.edited : ''}><dt>{change.label}{change.edited ? ' · editado' : ''}</dt><dd><Value text={change.after} /></dd></div>)}
    </dl>
  }
  return <div className={styles.diff} role="table" aria-label="Dato anterior y dato nuevo">
    <div className={styles.diffHead} role="row"><span role="columnheader">Campo</span><span role="columnheader">Antes</span><span role="columnheader">Ahora</span></div>
    {proposal.changes.map((change) => (
      <div key={change.column} role="row" className={`${styles.diffRow} ${change.edited ? styles.edited : ''}`}>
        <span role="cell" className={styles.diffLabel}>{change.label}{change.edited ? ' · editado' : ''}</span>
        <span role="cell" className={styles.before}><Value text={change.before} /></span>
        <span role="cell" className={styles.after}><Value text={change.after} /></span>
      </div>
    ))}
  </div>
}

function EditForm({ proposal, onDone, onError }) {
  const [values, setValues] = useState(() => Object.fromEntries(proposal.editable.map((field) => [field.column, field.value])))
  const [saving, setSaving] = useState(false)
  if (!proposal.editable.length) return <p className={styles.muted}>Esta propuesta no tiene campos que se puedan corregir aquí: hazlo en su editor tras publicarla.</p>

  async function save(event) {
    event.preventDefault()
    setSaving(true)
    try {
      await editProposalAction({ importId: proposal.importId, key: proposal.key, values })
      onDone('Corrección guardada. Se aplicará al publicar; el registro original del lote no cambia.')
    } catch (error) {
      onError(error instanceof Error ? error.message : 'No se pudo guardar la corrección.')
    } finally {
      setSaving(false)
    }
  }

  return <form className={styles.editForm} onSubmit={save}>
    {proposal.editable.map((field) => (
      <label key={field.column} className={styles.editField}>
        <span>{field.label}</span>
        {field.type === 'boolean'
          ? <input type="checkbox" checked={Boolean(values[field.column])} onChange={(event) => setValues((current) => ({ ...current, [field.column]: event.target.checked }))} />
          : field.type === 'number'
            ? <input type="number" inputMode="numeric" value={values[field.column] ?? ''} onChange={(event) => setValues((current) => ({ ...current, [field.column]: event.target.value }))} />
            : String(values[field.column] ?? '').length > 70
              ? <textarea rows={5} value={values[field.column] ?? ''} onChange={(event) => setValues((current) => ({ ...current, [field.column]: event.target.value }))} />
              : <input type="text" value={values[field.column] ?? ''} onChange={(event) => setValues((current) => ({ ...current, [field.column]: event.target.value }))} />}
      </label>
    ))}
    <div className={styles.editActions}>
      <button type="submit" className={styles.primaryButton} disabled={saving}>{saving ? 'Guardando…' : 'Guardar corrección'}</button>
      <button type="button" className={styles.linkButton} onClick={() => onDone('')}>Cancelar</button>
    </div>
  </form>
}

function ProposalCard({ proposal, selected, onToggle, canDecide, busy, onDecide, onNotice, onError }) {
  const [editing, setEditing] = useState(false)
  const selectable = canDecide && proposal.state !== 'published'
  const operation = proposal.state === 'published' ? '' : OPERATION_LABELS[proposal.isNew ? 'insert' : proposal.operation] || ''

  return <article className={`${styles.card} ${selected ? styles.cardSelected : ''} ${proposal.hasBlockingConflict ? styles.cardBlocked : ''}`}>
    <header className={styles.cardHeader}>
      {selectable ? <input className={styles.check} type="checkbox" checked={selected} onChange={() => onToggle(proposal.uid)} aria-label={`Seleccionar ${proposal.title}`} /> : <span className={styles.checkSpacer} aria-hidden="true" />}
      <div className={styles.cardTitle}>
        <small>{proposal.kindLabel}{operation ? ` · ${operation}` : ''}</small>
        <strong>{proposal.title}</strong>
        {proposal.subtitle ? <span>{proposal.subtitle}</span> : null}
      </div>
      <span className={`${styles.badge} ${styles[`state_${proposal.state}`]}`}>{stateLabel(proposal.state)}</span>
    </header>

    <p className={styles.place}>
      {[proposal.brotherhood?.name, proposal.municipality?.name].filter(Boolean).join(' · ') || 'Sin Hermandad asociada'}
      <span> · detectada el {formatDate(proposal.detectedAt)} · {proposal.batchLabel}</span>
    </p>

    <Changes proposal={proposal} />
    {proposal.current.length ? <div className={styles.current}><b>Hoy en esa Hermandad</b><ul>{proposal.current.map((line) => <li key={line}>{line}</li>)}</ul></div> : null}
    {proposal.rowLines.length ? <details className={styles.rows}><summary>{proposal.rowLines.length} cambio{proposal.rowLines.length === 1 ? '' : 's'} más en esta propuesta</summary><ul>{proposal.rowLines.map((line, index) => <li key={index}>{line}</li>)}</ul></details> : null}

    <div className={styles.meta}>
      <div><b>Fuente</b>{proposal.sources.length ? proposal.sources.map((source) => source.url
        ? <a key={source.url} href={source.url} target="_blank" rel="noreferrer">{source.name}{source.domain && source.name !== source.domain ? <small> · {source.domain}</small> : null}</a>
        : <span key={source.name}>{source.name}</span>) : <span className={styles.warnText}>Sin fuente</span>}</div>
      <div><b>Fichas afectadas</b>{proposal.affected.length ? proposal.affected.map((entity) => entity.publicHref
        ? <a key={entity.id} href={entity.publicHref} target="_blank" rel="noreferrer">{entity.name}</a>
        : entity.panelHref ? <Link key={entity.id} href={entity.panelHref}>{entity.name}</Link> : <span key={entity.id}>{entity.name}{entity.planned ? ' (nueva)' : ''}</span>) : <span className={styles.muted}>—</span>}</div>
    </div>

    {proposal.conflicts.length ? <ul className={styles.conflicts}>{proposal.conflicts.map((conflict, index) => <li key={index} className={styles[`conflict_${conflict.level}`]}>{conflict.message}</li>)}</ul> : null}
    {proposal.certifier.filter((issue) => issue.priority !== 'P0').length ? <ul className={styles.cert}>
      {proposal.certifier.filter((issue) => issue.priority !== 'P0').map((issue, index) => <li key={index}><b className={styles[issue.priority]}>{issue.priority}</b> {issue.title}{issue.evidence ? <span>{issue.evidence}</span> : null}</li>)}
    </ul> : null}
    {proposal.dependsOn ? <p className={styles.muted}>Depende de {proposal.dependsOn} propuesta{proposal.dependsOn === 1 ? '' : 's'} del mismo lote: se publicarán juntas si están aprobadas.</p> : null}
    {proposal.publicationImportId ? <p className={styles.info}>En un lote de publicación preparado. <Link href={`/panel/datos/importar/${proposal.publicationImportId}`}>Aplicarlo en Importar</Link></p> : null}
    {proposal.publishedVia?.importId ? <p className={styles.info}>Publicada con <Link href={`/panel/datos/importar/${proposal.publishedVia.importId}`}>{proposal.publishedVia.label || 'su lote de publicación'}</Link>.</p> : null}
    {proposal.publishedVia?.existing ? <p className={styles.info}>La base ya contiene exactamente estos datos.</p> : null}
    {proposal.decision?.note ? <p className={styles.note}>Nota: {proposal.decision.note}</p> : null}

    {proposal.history.length ? <details className={styles.history}>
      <summary>Historial ({proposal.history.length})</summary>
      <ol>{proposal.history.map((entry) => <li key={entry.id}><span>{entry.summary.replace(/^Bandeja editorial · /, '')}</span><small>{entry.by} · {formatDate(entry.at, true)}{entry.note ? ` · ${entry.note}` : ''}</small></li>)}</ol>
    </details> : null}

    {canDecide && proposal.state !== 'published' ? <>
      <div className={styles.actions}>
        {ACTIONS.map(([state, label, tone]) => (
          <button key={state} type="button" className={`${styles.actionButton} ${styles[`tone_${tone}`]}`} aria-pressed={proposal.state === state}
            disabled={busy || proposal.state === state || (state === 'approved' && proposal.hasBlockingConflict)}
            onClick={() => onDecide([proposal.uid], state)}>{label}</button>
        ))}
        <button type="button" className={`${styles.actionButton} ${styles.tone_secondary}`} disabled={busy} onClick={() => setEditing((value) => !value)} aria-expanded={editing}>Editar</button>
        {proposal.state !== 'pending' ? <button type="button" className={styles.linkButton} disabled={busy} onClick={() => onDecide([proposal.uid], 'pending')}>Deshacer</button> : null}
      </div>
      {editing ? <EditForm proposal={proposal} onDone={(message) => { setEditing(false); if (message) onNotice(message) }} onError={onError} /> : null}
    </> : null}
  </article>
}

function Report({ report }) {
  const operations = report.preflight?.operations || {}
  return <div className={styles.report}>
    <p><b>{report.included.length}</b> propuesta{report.included.length === 1 ? '' : 's'} aprobada{report.included.length === 1 ? '' : 's'} entrarían · <b>{report.recordCount}</b> fila{report.recordCount === 1 ? '' : 's'} del importador</p>
    {report.preflight ? <p>Preflight: {report.preflight.canApply ? 'sin errores' : `${report.preflight.invalidCount} con errores`} · {operations.insert || 0} nuevas · {operations.update || 0} cambios · {operations.reuse || 0} reutilizadas</p> : null}
    {report.alreadyApplied?.length ? <p>{report.alreadyApplied.length} fila{report.alreadyApplied.length === 1 ? '' : 's'} ya aplicada{report.alreadyApplied.length === 1 ? '' : 's'} en una publicación anterior no se repite{report.alreadyApplied.length === 1 ? '' : 'n'}.</p> : null}
    {report.sections.length ? <p>Se actualizarían: {report.sections.join(', ')}</p> : null}
    {report.blocked.length ? <details open><summary>{report.blocked.length} aprobada{report.blocked.length === 1 ? '' : 's'} se quedarían fuera</summary><ul>{report.blocked.map((entry) => <li key={entry.key}><b>{entry.title}</b>: {entry.reasons.join(' ')}</li>)}</ul></details> : null}
    {report.preflight?.errors?.length ? <details><summary>Errores del preflight</summary><ul>{report.preflight.errors.map((entry) => <li key={entry.position}>Registro {entry.position + 1} ({entry.table}): {entry.errors.join(' ')}</li>)}</ul></details> : null}
    {report.existingPublication ? <p>Ya hay un lote de publicación idéntico: <Link href={`/panel/datos/importar/${report.existingPublication.id}`}>abrirlo</Link>.</p> : null}
    <small>Simulación del {formatDate(report.generatedAt, true)} · huella {report.fingerprint ? report.fingerprint.slice(0, 12) : '—'} · solo lectura</small>
  </div>
}

function BatchPanel({ batch, canDecide, canSimulate, onNotice, onError }) {
  const router = useRouter()
  const [busy, setBusy] = useState('')
  const [report, setReport] = useState(null)
  const open = batch.summary.pending + batch.summary.postponed + batch.summary.approved

  async function run(kind) {
    if (busy) return
    if (kind === 'prepare' && !window.confirm('Se preparará un lote del importador solo con las aprobadas. No se aplicará: tendrás que aplicarlo en Importar. ¿Continuar?')) return
    if (kind === 'close' && !window.confirm('El lote se cancelará en el importador y saldrá de la Bandeja. No se borra nada. ¿Continuar?')) return
    setBusy(kind)
    try {
      if (kind === 'simulate') setReport(await simulatePublicationAction(batch.id))
      if (kind === 'prepare') {
        const result = await preparePublicationAction(batch.id)
        setReport(result)
        if (result.blockedByPreflight) onError('El preflight bloquea la publicación: revisa los errores del informe.')
        else onNotice(result.reused ? 'Ese lote de publicación ya estaba preparado.' : 'Lote de publicación preparado en borrador. Aplícalo en Importar.')
        router.refresh()
      }
      if (kind === 'close') {
        await closeBatchAction(batch.id)
        onNotice('Lote cerrado en la Bandeja.')
        router.refresh()
      }
    } catch (error) {
      onError(error instanceof Error ? error.message : 'No se pudo completar la acción.')
    } finally {
      setBusy('')
    }
  }

  return <article className={styles.batch}>
    <header>
      <div><strong>{batch.label}</strong><small>{formatDate(batch.createdAt)} · {batch.status === 'ready' ? 'preflight superado' : 'en preparación'}{batch.origin ? ` · ${batch.origin}` : ''}</small></div>
    </header>
    <p className={styles.batchCounts}>
      <span>{batch.summary.detected} propuestas</span>
      <span>{batch.summary.pending} pendientes</span>
      <span>{batch.summary.approved} aprobadas</span>
      <span>{batch.summary.published} publicadas</span>
      {batch.summary.conflicts ? <span className={styles.warnText}>{batch.summary.conflicts} con conflictos</span> : null}
    </p>
    {batch.certificationError ? <p className={styles.warnText}>Certificador: {batch.certificationError}</p> : null}
    {batch.publications.length ? <p className={styles.info}>Lotes de publicación: {batch.publications.map((publication) => <Link key={publication.id} href={`/panel/datos/importar/${publication.id}`}>{formatDate(publication.createdAt)} · {publication.status}</Link>)}</p> : null}
    <div className={styles.batchActions}>
      {batch.summary.approved ? <>
        {canSimulate ? <button type="button" className={styles.secondaryButton} disabled={Boolean(busy)} onClick={() => run('simulate')}>{busy === 'simulate' ? 'Simulando…' : 'Simular publicación'}</button> : null}
        {canDecide ? <button type="button" className={styles.primaryButton} disabled={Boolean(busy)} onClick={() => run('prepare')}>{busy === 'prepare' ? 'Preparando…' : 'Preparar publicación'}</button> : null}
      </> : <span className={styles.muted}>Aprueba alguna propuesta para poder publicarla.</span>}
      {canDecide && !open ? <button type="button" className={styles.linkButton} disabled={Boolean(busy)} onClick={() => run('close')}>Cerrar lote</button> : null}
      <Link className={styles.linkButton} href={`/panel/editorial?lote=${batch.id}&estado=todas`}>Ver sus propuestas</Link>
    </div>
    {report ? <Report report={report} /> : null}
  </article>
}

export default function EditorialInbox({ proposals, total, batches, canDecide, canSimulate, state }) {
  const router = useRouter()
  const [selected, setSelected] = useState(() => new Set())
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  const selectable = useMemo(() => proposals.filter((proposal) => proposal.state !== 'published').map((proposal) => proposal.uid), [proposals])
  const allSelected = selectable.length > 0 && selectable.every((uid) => selected.has(uid))

  function toggle(uid) {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(uid)) next.delete(uid)
      else next.add(uid)
      return next
    })
  }

  async function decide(uids, decision) {
    if (busy || !uids.length) return
    if (decision === 'rejected' && uids.length > 5 && !window.confirm(`¿Rechazar ${uids.length} propuestas? Podrás deshacerlo.`)) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const result = await decideProposalsAction({ selection: groupSelection(uids, proposals), state: decision, note: uids.length > 1 || decision !== 'approved' ? note : '' })
      const skipped = result.skipped.length ? ` ${result.skipped.length} sin cambiar: ${result.skipped.slice(0, 3).map((entry) => entry.reason).join(' ')}` : ''
      setNotice(`${result.changed} propuesta${result.changed === 1 ? '' : 's'} ${decision === 'pending' ? 'devuelta' : { approved: 'aprobada', rejected: 'rechazada', postponed: 'aplazada' }[decision]}${result.changed === 1 ? '' : 's'}.${skipped}`)
      setSelected(new Set())
      setNote('')
      router.refresh()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'No se pudo guardar la decisión.')
    } finally {
      setBusy(false)
    }
  }

  return <div className={styles.workspace}>
    {notice ? <div className={styles.successBox} role="status">{notice}</div> : null}
    {error ? <div className={styles.errorBox} role="alert">{error}</div> : null}

    <div className={styles.listHead}>
      <span>{total} propuesta{total === 1 ? '' : 's'}{proposals.length < total ? ` · ${proposals.length} en esta página` : ''}</span>
      {canDecide && selectable.length ? <button type="button" className={styles.linkButton} onClick={() => setSelected(allSelected ? new Set() : new Set(selectable))}>{allSelected ? 'Quitar selección' : 'Seleccionar las de esta página'}</button> : null}
    </div>

    <div className={styles.list}>
      {proposals.map((proposal) => <ProposalCard key={proposal.uid} proposal={proposal} selected={selected.has(proposal.uid)} onToggle={toggle} canDecide={canDecide} busy={busy} onDecide={decide} onNotice={(message) => { setNotice(message); router.refresh() }} onError={setError} />)}
      {!proposals.length ? <div className={styles.emptyBox}>{state === 'pendientes' ? 'No hay novedades pendientes con estos filtros.' : 'No hay propuestas con estos filtros.'}</div> : null}
    </div>

    {batches.length ? <details className={styles.batches} open={batches.some((batch) => batch.summary.approved > 0)}>
      <summary><h2>Lotes y publicación</h2><span>{batches.length} lote{batches.length === 1 ? '' : 's'} · {batches.reduce((sum, batch) => sum + batch.summary.approved, 0)} aprobadas sin publicar</span></summary>
      <p className={styles.muted}>Publicar prepara un lote del importador solo con las aprobadas (con tus correcciones). Se aplica en Importar, que refresca fichas, Agenda, Música 2027 y Programa de mano.</p>
      {[...batches].sort((a, b) => b.summary.approved - a.summary.approved).map((batch) => <BatchPanel key={batch.id} batch={batch} canDecide={canDecide} canSimulate={canSimulate} onNotice={setNotice} onError={setError} />)}
    </details> : null}

    {canDecide && selected.size ? <div className={styles.stickyBar}>
      <div className={styles.barTop}>
        <strong>{selected.size} seleccionada{selected.size === 1 ? '' : 's'}</strong>
        <input type="text" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Nota (opcional)" aria-label="Nota de la decisión" maxLength={500} />
      </div>
      <div className={styles.barButtons}>
        {ACTIONS.map(([decision, label, tone]) => <button key={decision} type="button" className={`${styles.actionButton} ${styles[`tone_${tone}`]}`} disabled={busy} onClick={() => decide([...selected], decision)}>{busy ? '…' : label}</button>)}
      </div>
    </div> : null}
    {!canDecide ? <p className={styles.muted}>Solo el perfil administrador puede aprobar, editar, rechazar o aplazar propuestas.</p> : null}
  </div>
}
