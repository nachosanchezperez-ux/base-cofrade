'use client'

import { useEffect, useMemo, useRef, useState, useTransition } from 'react'
import {
  loadCoronationQuickAction,
  saveCoronationQuickAction,
} from '@/app/panel/(protected)/acontecimientos/coronacion-front-actions'
import { searchCrewAgentsAction } from '@/app/panel/(protected)/igualas-y-ensayos/quick-actions'
import { createClient as createBrowserSupabaseClient } from '@/lib/supabase/client'
import base from './CrewEventPhotoEditor.module.css'
import styles from './CrewEventQuickSheet.module.css'

// Hoja de edición rápida de una coronación (#coronadas-lapiz): tipo, estado,
// fecha, lugar y prelado, sin salir de /virgenes-coronadas. El resto de datos
// (título, descripción, fuentes) sigue en el Panel, enlazado al pie.

const DAY_FORMAT = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const FIELD_KEYS = ['event_type', 'event_status', 'event_date', 'event_date_text', 'location_text']

function formatDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return ''
  const date = new Date(`${value}T12:00:00Z`)
  return Number.isNaN(date.getTime()) ? '' : DAY_FORMAT.format(date)
}

const same = (first, second) => String(first ?? '').trim() === String(second ?? '').trim()

export default function CoronationQuickSheet({ eventId, eventName = '', mode = 'edit', onClose, onSaved }) {
  const dialogRef = useRef(null)
  const searchTimer = useRef(null)
  const announce = mode === 'announce'
  const [context, setContext] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [needsLogin, setNeedsLogin] = useState(false)
  const [original, setOriginal] = useState(null)
  const [fields, setFields] = useState(null)
  const [removals, setRemovals] = useState([])
  const [additions, setAdditions] = useState([])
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
      .then(() => loadCoronationQuickAction(eventId))
      .then((result) => {
        if (!alive) return
        if (result?.error || !result?.context) {
          setLoadError(result?.error || 'No se pudo abrir la coronación.')
          setNeedsLogin(Boolean(result?.needsLogin))
          return
        }
        const start = announce
          ? { event_type: 'Coronación canónica', event_status: 'announced', event_date: '', event_date_text: '', location_text: '' }
          : Object.fromEntries(FIELD_KEYS.map((key) => [key, result.context.fields[key] || '']))
        setContext(result.context)
        setOriginal(start)
        setFields(start)
      })
    return () => { alive = false }
  }, [eventId, announce])

  useEffect(() => () => window.clearTimeout(searchTimer.current), [])

  const types = useMemo(() => {
    const list = context?.types || []
    // Al anunciar se elige la coronación; el trámite no tiene sentido aquí.
    return announce ? list.filter((type) => !/expediente|cabildo/i.test(type)) : list
  }, [context, announce])

  const dirty = Boolean(fields && original) && (
    FIELD_KEYS.some((key) => !same(fields[key], original[key])) || additions.length > 0 || removals.length > 0
  )
  const readOnly = context && !context.canEdit
  const canSave = Boolean(context?.canEdit) && (announce ? Boolean(fields?.event_date || fields?.event_date_text) : dirty) && !pending

  function set(name, value) {
    setFields((current) => {
      const next = { ...current, [name]: value }
      // La fecha en texto acompaña a la fecha: si seguía la fecha anterior (o
      // estaba vacía), se rehace sola. Si se escribió a mano, se respeta.
      if (name === 'event_date') {
        const previous = formatDate(current.event_date)
        if (!current.event_date_text || same(current.event_date_text, previous) || /^\d{4}$/.test(String(current.event_date_text).trim())) {
          next.event_date_text = formatDate(value)
        }
      }
      return next
    })
    setError('')
    setNotice('')
  }

  function search(value) {
    setQuery(value)
    window.clearTimeout(searchTimer.current)
    if (value.trim().length < 2) { setResults([]); return }
    searchTimer.current = window.setTimeout(async () => {
      const found = await searchCrewAgentsAction(value)
      setResults(found?.results || [])
    }, 250)
  }

  function addAgent(item) {
    const already = additions.some((row) => row.id === item.id)
      || (!announce && (context?.officiants || []).some((row) => row.id === item.id && !removals.includes(row.relationId)))
    if (!already) setAdditions((current) => [...current, item])
    setQuery('')
    setResults([])
    setNotice('')
  }

  function save() {
    if (!canSave) return
    const formData = new FormData()
    formData.set('mode', announce ? 'announce' : 'edit')
    formData.set('event_id', eventId)
    formData.set('fields', JSON.stringify(fields))
    formData.set('additions', JSON.stringify(additions.map((row) => row.id)))
    formData.set('removals', JSON.stringify(removals))
    setError('')
    startTransition(async () => {
      const result = await saveCoronationQuickAction(formData)
      if (result?.error) { setError(result.error); return }
      setNotice(result?.message || 'Guardado.')
      if (!result?.unchanged) onSaved?.()
      window.setTimeout(() => dialogRef.current?.close(), 900)
    })
  }

  const shown = announce ? [] : (context?.officiants || []).filter((row) => !removals.includes(row.relationId))
  const titleId = `coronacion-${eventId}-${mode}`

  return (
    <dialog ref={dialogRef} className={base.sheet} onClose={onClose} aria-labelledby={titleId}>
      <header className={base.sheetHead}>
        <div>
          <small>{announce ? 'Anunciar la coronación' : 'Vírgenes Coronadas'}</small>
          <strong id={titleId}>{context?.imageName || eventName || 'Coronación'}</strong>
        </div>
        <button type="button" className={base.close} onClick={() => dialogRef.current?.close()} aria-label="Cerrar">×</button>
      </header>

      {!context && !loadError ? <p className={base.loading} role="status">Cargando…</p> : null}
      {loadError ? <p className={base.error} role="alert">{loadError}{needsLogin ? <> <a href="/panel/login" target="_blank" rel="noreferrer">Iniciar sesión</a></> : null}</p> : null}

      {context && fields ? (
        <div className={base.sheetBody}>
          <fieldset className={styles.form} disabled={readOnly || pending}>
            {readOnly ? <p className={base.error} role="status">Tu perfil del Panel es de consulta: puede ver los datos, pero no cambiarlos.</p> : null}
            {announce ? (
              <p className={styles.hint}>Se crea la coronación anunciada para esta imagen. El expediente se conserva como historia y la tarjeta pasa a «Próximas coronaciones».</p>
            ) : null}

            <div className={styles.row}>
              <label className={`${styles.field} ${styles.grow}`}><span>Tipo</span>
                <select value={fields.event_type} onChange={(event) => set('event_type', event.target.value)}>
                  {types.map((type) => <option key={type} value={type}>{type}</option>)}
                </select>
              </label>
              <label className={styles.field}><span>Estado</span>
                <select value={fields.event_status} onChange={(event) => set('event_status', event.target.value)}>
                  {(context.statuses || []).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
            </div>
            {!announce && fields.event_status === 'held' && original?.event_status !== 'held' ? (
              <p className={styles.warn}>Márcala como celebrada solo con constancia del acto (crónica o fuente posterior).</p>
            ) : null}

            <div className={styles.row}>
              <label className={`${styles.field} ${styles.grow}`}><span>Fecha</span>
                <input type="date" value={fields.event_date || ''} onChange={(event) => set('event_date', event.target.value)} />
              </label>
              <label className={styles.field}><span>Fecha en texto <small>(si solo hay año)</small></span>
                <input value={fields.event_date_text || ''} onChange={(event) => set('event_date_text', event.target.value)} placeholder="2028" maxLength={120} />
              </label>
            </div>

            <label className={styles.field}><span>Lugar <small>(opcional)</small></span>
              <input value={fields.location_text || ''} onChange={(event) => set('location_text', event.target.value)} placeholder="Plaza de España" maxLength={200} />
            </label>

            <div className={styles.group}>
              <span className={styles.label}>Prelado que impone la corona</span>
              {shown.length || additions.length ? (
                <ul className={styles.agents}>
                  {shown.map((row) => (
                    <li key={row.relationId}>
                      <div>
                        <strong>{row.name}</strong>
                        {!row.isPublished ? <small className={styles.warn}>Ficha en borrador: se nombra sin enlace</small> : null}
                      </div>
                      <div className={styles.agentActions}>
                        <button type="button" onClick={() => setRemovals((current) => [...current, row.relationId])} aria-label={`Quitar a ${row.name}`}>Quitar</button>
                      </div>
                    </li>
                  ))}
                  {additions.map((row) => (
                    <li key={row.id}>
                      <div>
                        <strong>{row.name}</strong>
                        <small className={styles.hint}>nuevo</small>
                      </div>
                      <div className={styles.agentActions}>
                        <button type="button" onClick={() => setAdditions((current) => current.filter((item) => item.id !== row.id))} aria-label={`Quitar a ${row.name}`}>Quitar</button>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : <p className={styles.hint}>Sin prelado conocido.</p>}
              <input className={styles.search} type="search" value={query} onChange={(event) => search(event.target.value)} placeholder="Busca al prelado por su nombre" aria-label="Buscar prelado" />
              {results.length ? (
                <ul className={styles.results}>
                  {results.map((item) => <li key={item.id}><button type="button" onClick={() => addAgent(item)}>{item.name}{!item.isPublished ? <small> · borrador</small> : null}</button></li>)}
                </ul>
              ) : query.trim().length >= 2 ? <p className={styles.hint}>Si no aparece, hay que darlo de alta en Agentes del Panel.</p> : null}
            </div>

            {!announce ? (
              <p className={styles.hint}>Título, descripción y fuentes: <a href={context.panelHref} target="_blank" rel="noreferrer">abrir en el Panel</a>.</p>
            ) : null}
          </fieldset>
        </div>
      ) : null}

      <footer className={base.sheetFoot}>
        <small className={error ? styles.footError : notice ? styles.footOk : undefined} role={error ? 'alert' : 'status'} aria-live="polite">
          {error || notice}
        </small>
        <button type="button" className={base.save} onClick={save} disabled={!canSave} hidden={readOnly || undefined}>
          {pending ? 'Guardando…' : announce ? 'Anunciar' : 'Guardar'}
        </button>
      </footer>
    </dialog>
  )
}
