'use client'

import { useEffect, useMemo, useRef, useState, useTransition } from 'react'
import {
  loadAgendaActQuickAction,
  saveAgendaActQuickAction,
  searchAgendaPlacesAction,
} from '@/app/panel/(protected)/agenda/acto-datos-actions'
import { agendaActChanges, agendaActNeedsReview, normalizeAgendaActFields } from '@/lib/agenda-act-quick-edit'
import { scheduleReviewKey } from '@/lib/panel/schedule-change-core'
import { createClient as createBrowserSupabaseClient } from '@/lib/supabase/client'
import base from './CrewEventPhotoEditor.module.css'
import styles from './CrewEventQuickSheet.module.css'

// Datos de un acto de la Agenda editados desde la web (HC-AGENDA-LAPIZ-02):
// título, descripción, fechas, horario, lugar y estado de un culto, un
// concierto o una salida, en la misma hoja inferior que las igualás. Al
// cambiar fecha o estado se piden motivo y fuente, como en el Panel. Lo demás
// (hilo, música, recorrido) sigue en el Panel: hay un enlace al final.

const KIND_LABELS = { cult: 'Datos del culto', concert: 'Datos del concierto', outing: 'Datos de la salida' }

export default function AgendaActQuickSheet({ type, actId, actName, onClose, onSaved }) {
  const dialogRef = useRef(null)
  const searchTimer = useRef(null)
  const [context, setContext] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [needsLogin, setNeedsLogin] = useState(false)
  const [fields, setFields] = useState(null)
  const [days, setDays] = useState([])
  const [reason, setReason] = useState('')
  const [source, setSource] = useState('')
  const [reviewed, setReviewed] = useState(false)
  const [previousDate, setPreviousDate] = useState('')
  const [places, setPlaces] = useState([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pending, startTransition] = useTransition()

  useEffect(() => {
    dialogRef.current?.showModal()
    let alive = true
    // Fuera de /panel la sesión no se renueva sola: se renueva antes de llamar.
    Promise.resolve()
      .then(() => createBrowserSupabaseClient().auth.getSession())
      .catch(() => null)
      .then(() => loadAgendaActQuickAction(type, actId))
      .then((result) => {
        if (!alive) return
        if (result?.error || !result?.context) {
          setLoadError(result?.error || 'No se pudo abrir el acto.')
          setNeedsLogin(Boolean(result?.needsLogin))
          return
        }
        setContext(result.context)
        setFields(result.context.fields)
        setDays(result.context.days)
        setPreviousDate(result.context.fields.date)
      })
    return () => { alive = false }
  }, [type, actId])

  useEffect(() => () => window.clearTimeout(searchTimer.current), [])

  const preview = useMemo(() => {
    if (!context || !fields) return { changes: {}, invalid: '', needsReview: false, next: null }
    try {
      const next = normalizeAgendaActFields(fields, context.fields, type)
      return { changes: agendaActChanges(context.fields, next), invalid: '', needsReview: agendaActNeedsReview(context.fields, next), next }
    } catch (nextError) {
      return { changes: {}, invalid: nextError.message, needsReview: false, next: null }
    }
  }, [context, fields, type])

  const daysChanged = context ? days.some((day) => (context.days.find((entry) => entry.date === day.date)?.timeText || '') !== day.timeText) : false
  const dirty = Object.keys(preview.changes).length > 0 || daysChanged
  const reviewReady = !preview.needsReview || (reason.trim() && /^https?:\/\/\S+$/i.test(source.trim()) && reviewed)
  const canSave = Boolean(context?.canEdit) && dirty && !preview.invalid && reviewReady && !pending
  const readOnly = context && !context.canEdit

  function set(name, value) {
    setFields((current) => ({ ...current, [name]: value }))
    setError('')
    setNotice('')
  }

  function setDay(date, timeText) {
    setDays((current) => current.map((day) => (day.date === date ? { ...day, timeText } : day)))
    setError('')
    setNotice('')
  }

  function searchPlace(value) {
    setFields((current) => ({ ...current, placeName: value, placeId: '' }))
    window.clearTimeout(searchTimer.current)
    if (value.trim().length < 2) { setPlaces([]); return }
    searchTimer.current = window.setTimeout(async () => {
      const found = await searchAgendaPlacesAction(value)
      setPlaces(found?.places || [])
    }, 250)
  }

  function pickPlace(place) {
    setFields((current) => ({ ...current, placeId: place.id, placeName: place.name }))
    setPlaces([])
  }

  function save() {
    if (!canSave) return
    const formData = new FormData()
    formData.set('type', type)
    formData.set('id', actId)
    formData.set('version', context.version)
    formData.set('fields_json', JSON.stringify(fields))
    formData.set('days_json', JSON.stringify(days))
    if (preview.needsReview && preview.next) {
      const oldEnd = type === 'concert' ? '' : context.fields.endDate || ''
      const newEnd = type === 'concert' ? '' : preview.next.endDate || ''
      formData.set('schedule_reviewed', 'yes')
      formData.set('schedule_review_key', scheduleReviewKey(actId, context.fields.date, preview.next.date, preview.next.status, oldEnd, newEnd))
      formData.set('schedule_version', context.version)
      formData.set('schedule_reason', reason.trim())
      formData.set('schedule_source', source.trim())
      if (preview.next.status === 'rescheduled') formData.set('schedule_previous_date', previousDate)
    }
    setError('')
    startTransition(async () => {
      const result = await saveAgendaActQuickAction(formData)
      if (result?.error) { setError(result.error); return }
      setNotice(result?.message || 'Guardado.')
      onSaved?.()
      window.setTimeout(() => dialogRef.current?.close(), 900)
    })
  }

  const titleId = `datos-acto-${actId}`

  return (
    <dialog ref={dialogRef} className={base.sheet} onClose={onClose} aria-labelledby={titleId}>
      <header className={base.sheetHead}>
        <div><small>{KIND_LABELS[type] || 'Datos del acto'}</small><strong id={titleId}>{actName}</strong></div>
        <button type="button" className={base.close} onClick={() => dialogRef.current?.close()} aria-label="Cerrar">×</button>
      </header>

      {!context && !loadError ? <p className={base.loading} role="status">Cargando…</p> : null}
      {loadError ? <p className={base.error} role="alert">{loadError}{needsLogin ? <> <a href="/panel/login" target="_blank" rel="noreferrer">Iniciar sesión</a></> : null}</p> : null}

      {context && fields ? (
        <div className={base.sheetBody}>
          <fieldset className={styles.form} disabled={readOnly || pending}>
            {readOnly ? <p className={base.error} role="status">Tu perfil del Panel es de consulta: puede ver los datos, pero no cambiarlos.</p> : null}

            <label className={styles.field}><span>Título</span><input value={fields.title} onChange={(event) => set('title', event.target.value)} maxLength={300} required /></label>

            <div className={styles.group}>
              <span className={styles.label}>Estado</span>
              <div className={base.segments}>
                {context.statuses.map(([key, label]) => (
                  <label key={key} data-active={fields.status === key || undefined}>
                    <input type="radio" name={`estado-acto-${actId}`} value={key} checked={fields.status === key} onChange={() => set('status', key)} />
                    {label}
                  </label>
                ))}
              </div>
            </div>

            <div className={styles.row}>
              <label className={styles.field}><span>{type === 'outing' ? 'Fecha de salida' : 'Desde el'}</span><input type="date" value={fields.date} onChange={(event) => set('date', event.target.value)} required /></label>
              {type !== 'concert' ? <label className={styles.field}><span>{type === 'outing' ? 'Fecha de entrada' : 'Hasta el'} <small>(si dura varios días)</small></span><input type="date" value={fields.endDate} min={fields.date} onChange={(event) => set('endDate', event.target.value)} /></label> : null}
            </div>

            {type === 'cult' ? (
              <div className={styles.group}>
                <span className={styles.label}>Horario de cada día</span>
                <p className={styles.hint}>Escríbelo como se lee en la Agenda: «11:00–14:00 y 17:00–21:00», «19:30 Rosario · 20:00 Misa». Con tramos, la Agenda dice si está abierto y cuándo reabre.</p>
                {days.length ? days.map((day) => (
                  <label className={styles.field} key={day.date}>
                    <span>{new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Madrid' }).format(new Date(`${day.date}T12:00:00Z`))}</span>
                    <input value={day.timeText} onChange={(event) => setDay(day.date, event.target.value)} placeholder="11:00–14:00 y 17:00–21:00" maxLength={300} />
                  </label>
                )) : <p className={styles.hint}>Elige primero las fechas del culto.</p>}
                {Object.hasOwn(preview.changes, 'date') || Object.hasOwn(preview.changes, 'endDate') ? <p className={styles.hint}>Has cambiado las fechas: guarda y vuelve a abrir la hoja para poner el horario de los días nuevos.</p> : null}
              </div>
            ) : (
              <div className={styles.row}>
                <label className={styles.field}><span>{type === 'outing' ? 'Salida' : 'Desde'}</span><input type="time" value={fields.startTime} onChange={(event) => set('startTime', event.target.value)} /></label>
                <label className={styles.field}><span>{type === 'outing' ? 'Entrada' : 'Hasta'}</span><input type="time" value={fields.endTime} onChange={(event) => set('endTime', event.target.value)} /></label>
              </div>
            )}
            {type === 'concert' ? <label className={styles.field}><span>Horario en texto <small>(opcional)</small></span><input value={fields.timeText} onChange={(event) => set('timeText', event.target.value)} placeholder="Tras la Misa de 20:00" maxLength={300} /></label> : null}

            <div className={styles.group}>
              <label className={styles.field}><span>{type === 'outing' ? 'Sale de' : 'Lugar'}</span><input type="search" value={fields.placeName} onChange={(event) => searchPlace(event.target.value)} placeholder="Escribe el templo o el sitio" maxLength={300} /></label>
              {places.length ? (
                <ul className={styles.results}>
                  {places.map((place) => <li key={place.id}><button type="button" onClick={() => pickPlace(place)}>{place.name}{place.municipality ? <small> · {place.municipality}</small> : null}</button></li>)}
                </ul>
              ) : null}
              {fields.placeName && !fields.placeId && fields.placeName !== context.fields.placeName
                ? <p className={styles.hint}>{type === 'cult' ? 'Elige un lugar de la lista para cambiarlo. Si no aparece, hay que darlo de alta en el Panel.' : 'Si no lo eliges de la lista, se guarda como texto.'}</p>
                : null}
            </div>

            <label className={styles.field}><span>Descripción</span><textarea rows="4" value={fields.description} onChange={(event) => set('description', event.target.value)} maxLength={4000} /></label>

            {preview.needsReview ? (
              <div className={styles.change} role="group" aria-label="Motivo del cambio">
                <strong>Cambias la fecha o el estado del acto</strong>
                <p>Para no publicar nada sin respaldo, indica el motivo y dónde se anunció.</p>
                <label className={styles.field}><span>Motivo</span><input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Comunicado de la Hermandad" maxLength={500} /></label>
                <label className={styles.field}><span>Enlace de la fuente</span><input type="url" inputMode="url" value={source} onChange={(event) => setSource(event.target.value)} placeholder="https://…" maxLength={500} /></label>
                {fields.status === 'rescheduled' ? <label className={styles.field}><span>Fecha anterior</span><input type="date" value={previousDate} onChange={(event) => setPreviousDate(event.target.value)} /></label> : null}
                <label className={styles.field}><span><input type="checkbox" checked={reviewed} onChange={(event) => setReviewed(event.target.checked)} /> He revisado los horarios y actos vinculados</span></label>
              </div>
            ) : null}

            {context.panelHref ? <p className={styles.hint}><a href={context.panelHref} target="_blank" rel="noreferrer">Hilo, música, recorrido y demás datos en el Panel →</a></p> : null}
          </fieldset>
        </div>
      ) : null}

      <footer className={base.sheetFoot}>
        <small className={error || preview.invalid ? styles.footError : notice ? styles.footOk : undefined} role={error || preview.invalid ? 'alert' : 'status'} aria-live="polite">
          {error || preview.invalid || notice || (dirty && !reviewReady ? 'Falta el motivo, la fuente o la revisión' : '')}
        </small>
        <button type="button" className={base.save} onClick={save} disabled={!canSave} hidden={readOnly || undefined}>{pending ? 'Guardando…' : 'Guardar'}</button>
      </footer>
    </dialog>
  )
}
