'use client'

import { useEffect, useMemo, useRef, useState, useTransition } from 'react'
import {
  loadCrewEventQuickAction,
  saveCrewEventQuickAction,
  searchCrewAgentsAction,
} from '@/app/panel/(protected)/igualas-y-ensayos/quick-actions'
import {
  AGENT_ROLE_SUGGESTIONS,
  PICKABLE_EVENT_STATUSES,
  QUICK_EVENT_STATUSES,
  normalizeQuickEvent,
  quickEventChanges,
  scheduleOutcome,
} from '@/lib/crew-quick-edit'
import { createClient as createBrowserSupabaseClient } from '@/lib/supabase/client'
import base from './CrewEventPhotoEditor.module.css'
import styles from './CrewEventQuickSheet.module.css'

// Datos de una igualá editados desde la web (#igualas-edicion-rapida): estado,
// fecha, horario, lugar, capataces, indicaciones y notas, en una hoja inferior
// pensada para el móvil. Título, Hermandad y Pasos siguen en el Panel.

function sameAgents(a = [], b = []) {
  return a.length === b.length && a.every((item, index) => item.agentId === b[index].agentId && item.role === b[index].role)
}

export default function CrewEventQuickSheet({ eventId, eventName, onClose, onSaved }) {
  const dialogRef = useRef(null)
  const searchTimer = useRef(null)
  const [context, setContext] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [needsLogin, setNeedsLogin] = useState(false)
  const [fields, setFields] = useState(null)
  const [agents, setAgents] = useState([])
  const [reason, setReason] = useState('')
  const [source, setSource] = useState('')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pending, startTransition] = useTransition()

  useEffect(() => {
    dialogRef.current?.showModal()
    let alive = true
    Promise.resolve()
      .then(() => createBrowserSupabaseClient().auth.getSession())
      .catch(() => null)
      .then(() => loadCrewEventQuickAction(eventId))
      .then((result) => {
        if (!alive) return
        if (result?.error || !result?.context) {
          setLoadError(result?.error || 'No se pudo abrir la convocatoria.')
          setNeedsLogin(Boolean(result?.needsLogin))
          return
        }
        setContext(result.context)
        setFields(result.context.fields)
        setAgents(result.context.agents)
      })
    return () => { alive = false }
  }, [eventId])

  useEffect(() => () => window.clearTimeout(searchTimer.current), [])

  const preview = useMemo(() => {
    if (!context || !fields) return { changes: {}, outcome: { needsSource: false }, invalid: '' }
    try {
      const next = normalizeQuickEvent(fields, context.fields)
      const changes = quickEventChanges(context.fields, next)
      return { changes, outcome: scheduleOutcome(context.fields, changes), invalid: '' }
    } catch (nextError) {
      return { changes: {}, outcome: { needsSource: false }, invalid: nextError.message }
    }
  }, [context, fields])

  const agentsChanged = context ? !sameAgents(context.agents, agents) : false
  const dirty = Object.keys(preview.changes).length > 0 || agentsChanged
  const sourceReady = !preview.outcome.needsSource || (reason.trim() && /^https?:\/\/\S+$/i.test(source.trim()))
  const canSave = Boolean(context?.canEdit) && dirty && !preview.invalid && sourceReady && !pending

  function set(name, value) {
    setFields((current) => ({ ...current, [name]: value }))
    setError('')
    setNotice('')
  }

  function search(value) {
    setQuery(value)
    window.clearTimeout(searchTimer.current)
    if (value.trim().length < 2) { setResults([]); return }
    searchTimer.current = window.setTimeout(async () => {
      const found = await searchCrewAgentsAction(value)
      setResults((found?.results || []).filter((item) => !agents.some((agent) => agent.agentId === item.id)))
    }, 250)
  }

  function addAgent(item) {
    setAgents((current) => [...current, { agentId: item.id, name: item.name, isPublished: item.isPublished, role: current.length ? 'Auxiliar' : 'Capataz' }])
    setQuery('')
    setResults([])
  }

  function updateAgent(index, patch) {
    setAgents((current) => current.map((item, position) => (position === index ? { ...item, ...patch } : item)))
  }

  function makePrimary(index) {
    setAgents((current) => [current[index], ...current.filter((_, position) => position !== index)])
  }

  function save() {
    if (!canSave) return
    const formData = new FormData()
    formData.set('event_id', eventId)
    formData.set('version', context.version)
    Object.entries(fields).forEach(([key, value]) => formData.set(key, value ?? ''))
    formData.set('agents', JSON.stringify(agents.map(({ agentId, role }) => ({ agentId, role }))))
    if (preview.outcome.needsSource) {
      formData.set('schedule_reason', reason.trim())
      formData.set('schedule_source', source.trim())
    }
    setError('')
    startTransition(async () => {
      const result = await saveCrewEventQuickAction(formData)
      if (result?.error) { setError(result.error); return }
      setNotice(result?.message || 'Guardado.')
      onSaved?.()
      window.setTimeout(() => dialogRef.current?.close(), 900)
    })
  }

  const statuses = fields
    ? [...(PICKABLE_EVENT_STATUSES.includes(context.fields.event_status) ? [] : [context.fields.event_status]), ...PICKABLE_EVENT_STATUSES]
    : []
  const shownStatus = preview.outcome.status || fields?.event_status
  const readOnly = context && !context.canEdit

  return (
    <dialog ref={dialogRef} className={base.sheet} onClose={onClose} aria-labelledby={`datos-${eventId}`}>
      <header className={base.sheetHead}>
        <div><small>Datos de la cita</small><strong id={`datos-${eventId}`}>{eventName}</strong></div>
        <button type="button" className={base.close} onClick={() => dialogRef.current?.close()} aria-label="Cerrar">×</button>
      </header>

      {!context && !loadError ? <p className={base.loading} role="status">Cargando…</p> : null}
      {loadError ? <p className={base.error} role="alert">{loadError}{needsLogin ? <> <a href="/panel/login" target="_blank" rel="noreferrer">Iniciar sesión</a></> : null}</p> : null}

      {context && fields ? (
        <div className={base.sheetBody}>
        <fieldset className={styles.form} disabled={readOnly || pending}>
          {readOnly ? <p className={base.error} role="status">Tu perfil del Panel es de consulta: puede ver los datos, pero no cambiarlos.</p> : null}

          <div className={styles.group}>
            <span className={styles.label}>Estado</span>
            <div className={base.segments}>
              {statuses.map((key) => (
                <label key={key} data-active={fields.event_status === key || undefined}>
                  <input type="radio" name={`estado-${eventId}`} value={key} checked={fields.event_status === key} onChange={() => set('event_status', key)} />
                  {QUICK_EVENT_STATUSES[key]}
                </label>
              ))}
            </div>
          </div>

          <div className={styles.row}>
            <label className={styles.field}><span>Fecha</span><input type="date" value={fields.event_date} onChange={(event) => set('event_date', event.target.value)} required /></label>
            <label className={styles.field}><span>Desde</span><input type="time" value={fields.start_time} onChange={(event) => set('start_time', event.target.value)} /></label>
            <label className={styles.field}><span>Hasta</span><input type="time" value={fields.end_time} onChange={(event) => set('end_time', event.target.value)} /></label>
          </div>
          <label className={styles.field}><span>Horario en texto <small>(opcional)</small></span><input value={fields.time_text} onChange={(event) => set('time_text', event.target.value)} placeholder="A partir de las 20:30 · Tras el culto" maxLength={120} /></label>

          <div className={styles.row}>
            <label className={`${styles.field} ${styles.grow}`}><span>Lugar</span><input value={fields.location_text} onChange={(event) => set('location_text', event.target.value)} placeholder="Casa hermandad, almacén, parroquia…" maxLength={240} /></label>
            <label className={styles.field}><span>Localidad</span><select value={fields.municipality_id} onChange={(event) => set('municipality_id', event.target.value)}><option value="">La de la Hermandad</option>{context.municipalities.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          </div>

          <div className={styles.group}>
            <span className={styles.label}>Capataces</span>
            {agents.length ? (
              <ul className={styles.agents}>
                {agents.map((agent, index) => (
                  <li key={agent.agentId}>
                    <div>
                      <strong>{agent.name}</strong>
                      {!agent.isPublished ? <small className={styles.warn}>Ficha en borrador: no se verá en la web</small> : null}
                      <input aria-label={`Responsabilidad de ${agent.name}`} list={`roles-${eventId}`} value={agent.role} onChange={(event) => updateAgent(index, { role: event.target.value })} maxLength={80} />
                    </div>
                    <div className={styles.agentActions}>
                      {index === 0 ? <span className={styles.primary}>Principal</span> : <button type="button" onClick={() => makePrimary(index)}>Principal</button>}
                      <button type="button" onClick={() => setAgents((current) => current.filter((_, position) => position !== index))} aria-label={`Quitar a ${agent.name}`}>Quitar</button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : <p className={styles.hint}>Sin capataz: en la web sale «Por confirmar».</p>}
            <datalist id={`roles-${eventId}`}>{AGENT_ROLE_SUGGESTIONS.map((role) => <option key={role} value={role} />)}</datalist>
            <input className={styles.search} type="search" value={query} onChange={(event) => search(event.target.value)} placeholder="Añadir capataz: escribe su nombre" aria-label="Buscar capataz" />
            {results.length ? (
              <ul className={styles.results}>
                {results.map((item) => <li key={item.id}><button type="button" onClick={() => addAgent(item)}>{item.name}{!item.isPublished ? <small> · borrador</small> : null}</button></li>)}
              </ul>
            ) : query.trim().length >= 2 ? <p className={styles.hint}>Si no aparece, hay que darlo de alta en el Panel.</p> : null}
          </div>

          <label className={styles.field}><span>Indicaciones para la cuadrilla</span><textarea rows="3" value={fields.requirements} onChange={(event) => set('requirements', event.target.value)} placeholder="Calzado, ropa, citación, acceso…" maxLength={1500} /></label>
          <label className={styles.field}><span>Notas públicas</span><textarea rows="2" value={fields.public_notes} onChange={(event) => set('public_notes', event.target.value)} maxLength={1500} /></label>

          {preview.outcome.needsSource ? (
            <div className={styles.change} role="group" aria-label="Motivo del cambio">
              <strong>{shownStatus === 'rescheduled' ? 'Cambio de fecha: la cita quedará con «Nueva fecha»' : `La cita quedará como «${QUICK_EVENT_STATUSES[shownStatus]}»`}</strong>
              <p>Para no publicar nada sin respaldo, indica el motivo y dónde se anunció.</p>
              <label className={styles.field}><span>Motivo</span><input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Comunicado de la Hermandad" maxLength={500} /></label>
              <label className={styles.field}><span>Enlace de la fuente</span><input type="url" inputMode="url" value={source} onChange={(event) => setSource(event.target.value)} placeholder="https://…" maxLength={500} /></label>
            </div>
          ) : null}

        </fieldset>
        </div>
      ) : null}

      <footer className={base.sheetFoot}>
        {/* Avisos en el pie, siempre a la vista aunque el formulario esté desplazado. */}
        <small className={error || preview.invalid ? styles.footError : notice ? styles.footOk : undefined} role={error || preview.invalid ? 'alert' : 'status'} aria-live="polite">
          {error || preview.invalid || notice || (dirty && !sourceReady ? 'Falta el motivo o la fuente' : '')}
        </small>
        <button type="button" className={base.save} onClick={save} disabled={!canSave} hidden={readOnly || undefined}>{pending ? 'Guardando…' : 'Guardar'}</button>
      </footer>
    </dialog>
  )
}
