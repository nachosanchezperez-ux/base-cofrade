'use client'

import { useEffect, useMemo, useRef, useState, useTransition } from 'react'
import {
  loadCrossGuideDataAction,
  saveCrossGuideDataAction,
} from '@/app/panel/(protected)/hermandades/datos-cruz-guia-actions'
import { searchCrewAgentsAction } from '@/app/panel/(protected)/igualas-y-ensayos/quick-actions'
import {
  CROSS_GUIDE_PIECE_FIELDS,
  CROSS_GUIDE_ROLES,
  crossGuideFieldChanges,
  hasCrossGuidePieceData,
  normalizeCrossGuideCredit,
} from '@/lib/brotherhood-cross-guide'
import { createClient as createBrowserSupabaseClient } from '@/lib/supabase/client'
import base from './CrewEventPhotoEditor.module.css'
import styles from './CrewEventQuickSheet.module.css'

// Datos de la Cruz de Guía editados desde el cortejo (HC-CRUZ-GUIA-02):
// datación, materiales, técnica, medidas, descripción, autorías y
// restauraciones (autores que ya existen en el Panel) y crédito de la foto.
// Se guardan en su pieza de Patrimonio; la foto se cambia con su propio lápiz.

const ROLE_LABEL = Object.fromEntries(CROSS_GUIDE_ROLES.map((role) => [role.value, role.label]))

export default function CrossGuideDataSheet({ brotherhoodId, brotherhoodName = '', onClose, onSaved }) {
  const dialogRef = useRef(null)
  const searchTimer = useRef(null)
  const [context, setContext] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [needsLogin, setNeedsLogin] = useState(false)
  const [fields, setFields] = useState(null)
  const [credit, setCredit] = useState('')
  const [removals, setRemovals] = useState([])
  const [additions, setAdditions] = useState([])
  const [role, setRole] = useState('author')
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
      .then(() => loadCrossGuideDataAction(brotherhoodId))
      .then((result) => {
        if (!alive) return
        if (result?.error || !result?.context) {
          setLoadError(result?.error || 'No se pudieron abrir los datos.')
          setNeedsLogin(Boolean(result?.needsLogin))
          return
        }
        setContext(result.context)
        setFields(result.context.fields)
        setCredit(result.context.credit || '')
      })
    return () => { alive = false }
  }, [brotherhoodId])

  useEffect(() => () => window.clearTimeout(searchTimer.current), [])

  const changes = useMemo(() => (context && fields ? crossGuideFieldChanges(context.fields, fields) : {}), [context, fields])
  const creditChanged = Boolean(context?.creditEditable) && normalizeCrossGuideCredit(credit) !== normalizeCrossGuideCredit(context?.credit)
  const dirty = Object.keys(changes).length > 0 || additions.length > 0 || removals.length > 0 || creditChanged
  // Sin pieza, solo se crea con algún dato real (nunca vacía).
  const needsData = context && !context.piece && (Object.keys(changes).length || additions.length) && !hasCrossGuidePieceData(fields, additions)
  const readOnly = context && !context.canEdit
  const canSave = Boolean(context?.canEdit) && dirty && !needsData && !pending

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
      setResults(found?.results || [])
    }, 250)
  }

  function addAgent(item) {
    setAdditions((current) => (current.some((row) => row.agentId === item.id && row.role === role)
      ? current
      : [...current, { key: `${item.id}-${role}`, agentId: item.id, name: item.name, isPublished: item.isPublished, role, year: '' }]))
    setQuery('')
    setResults([])
    setNotice('')
  }

  function save() {
    if (!canSave) return
    const formData = new FormData()
    formData.set('brotherhood_id', brotherhoodId)
    formData.set('original', JSON.stringify(context.fields))
    formData.set('fields', JSON.stringify(fields))
    formData.set('additions', JSON.stringify(additions.map(({ agentId, role: value, year }) => ({ agentId, role: value, year }))))
    formData.set('removals', JSON.stringify(removals))
    if (context.creditEditable) {
      formData.set('credit', credit)
      formData.set('original_credit', context.credit || '')
    }
    setError('')
    startTransition(async () => {
      const result = await saveCrossGuideDataAction(formData)
      if (result?.error) { setError(result.error); return }
      setNotice(result?.message || 'Guardado.')
      if (!result?.unchanged) onSaved?.()
      window.setTimeout(() => dialogRef.current?.close(), 900)
    })
  }

  const shown = (context?.contributions || []).filter((row) => !removals.includes(row.id))

  return (
    <dialog ref={dialogRef} className={base.sheet} onClose={onClose} aria-labelledby={`cruz-datos-${brotherhoodId}`}>
      <header className={base.sheetHead}>
        <div><small>Cruz de Guía</small><strong id={`cruz-datos-${brotherhoodId}`}>{brotherhoodName || 'Datos de la pieza'}</strong></div>
        <button type="button" className={base.close} onClick={() => dialogRef.current?.close()} aria-label="Cerrar">×</button>
      </header>

      {!context && !loadError ? <p className={base.loading} role="status">Cargando…</p> : null}
      {loadError ? <p className={base.error} role="alert">{loadError}{needsLogin ? <> <a href="/panel/login" target="_blank" rel="noreferrer">Iniciar sesión</a></> : null}</p> : null}

      {context && fields ? (
        <div className={base.sheetBody}>
          <fieldset className={styles.form} disabled={readOnly || pending}>
            {readOnly ? <p className={base.error} role="status">Tu perfil del Panel es de consulta: puede ver los datos, pero no cambiarlos.</p> : null}
            {context.piece
              ? <p className={styles.hint}>Se guarda en la pieza «{context.piece.name}» de Patrimonio: lo verás igual en el cortejo y en Patrimonio.</p>
              : <p className={styles.hint}>Esta Hermandad aún no tiene la Cruz de Guía en Patrimonio. Al guardar algún dato se crea su ficha{context.hasPhoto ? ', con la misma foto del cortejo' : ''}.</p>}

            <div className={styles.row}>
              <label className={`${styles.field} ${styles.grow}`}><span>Materiales</span><input value={fields.materials} onChange={(event) => set('materials', event.target.value)} placeholder="Plata" maxLength={CROSS_GUIDE_PIECE_FIELDS.materials.max} /></label>
              <label className={styles.field}><span>Datación</span><input value={fields.date_from_text} onChange={(event) => set('date_from_text', event.target.value)} placeholder="1955" maxLength={CROSS_GUIDE_PIECE_FIELDS.date_from_text.max} /></label>
            </div>
            <div className={styles.row}>
              <label className={`${styles.field} ${styles.grow}`}><span>Técnica</span><input value={fields.technique} onChange={(event) => set('technique', event.target.value)} placeholder="Repujado y cincelado" maxLength={CROSS_GUIDE_PIECE_FIELDS.technique.max} /></label>
              <label className={styles.field}><span>Medidas <small>(opcional)</small></span><input value={fields.dimensions_text} onChange={(event) => set('dimensions_text', event.target.value)} maxLength={CROSS_GUIDE_PIECE_FIELDS.dimensions_text.max} /></label>
            </div>
            <label className={styles.field}><span>Descripción</span><textarea rows="4" value={fields.description} onChange={(event) => set('description', event.target.value)} maxLength={CROSS_GUIDE_PIECE_FIELDS.description.max} /></label>

            <div className={styles.group}>
              <span className={styles.label}>Autoría y restauraciones</span>
              {shown.length || additions.length ? (
                <ul className={styles.agents}>
                  {shown.map((row) => (
                    <li key={row.id}>
                      <div>
                        <strong>{row.name}</strong>
                        <small className={styles.hint}>{[ROLE_LABEL[row.role] || row.roleLabel, row.year].filter(Boolean).join(' · ')}</small>
                        {!row.isPublished ? <small className={styles.warn}>Ficha en borrador: no se verá en la web</small> : null}
                      </div>
                      <div className={styles.agentActions}>
                        <button type="button" onClick={() => setRemovals((current) => [...current, row.id])} aria-label={`Quitar a ${row.name}`}>Quitar</button>
                      </div>
                    </li>
                  ))}
                  {additions.map((row) => (
                    <li key={row.key}>
                      <div>
                        <strong>{row.name}</strong>
                        <small className={styles.hint}>{ROLE_LABEL[row.role]} · nuevo</small>
                        {!row.isPublished ? <small className={styles.warn}>Ficha en borrador: no se verá en la web</small> : null}
                        <input aria-label={`Año de ${row.name}`} value={row.year} onChange={(event) => setAdditions((current) => current.map((item) => (item.key === row.key ? { ...item, year: event.target.value } : item)))} placeholder="Año (opcional)" maxLength={60} />
                      </div>
                      <div className={styles.agentActions}>
                        <button type="button" onClick={() => setAdditions((current) => current.filter((item) => item.key !== row.key))} aria-label={`Quitar a ${row.name}`}>Quitar</button>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : <p className={styles.hint}>Sin autoría documentada.</p>}
              <div className={styles.row}>
                <label className={styles.field}><span>Papel</span>
                  <select value={role} onChange={(event) => setRole(event.target.value)}>
                    {CROSS_GUIDE_ROLES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                </label>
                <label className={`${styles.field} ${styles.grow}`}><span>Autor o taller</span>
                  <input className={styles.search} type="search" value={query} onChange={(event) => search(event.target.value)} placeholder="Escribe su nombre" />
                </label>
              </div>
              {results.length ? (
                <ul className={styles.results}>
                  {results.map((item) => <li key={item.id}><button type="button" onClick={() => addAgent(item)}>{item.name}{!item.isPublished ? <small> · borrador</small> : null}</button></li>)}
                </ul>
              ) : query.trim().length >= 2 ? <p className={styles.hint}>Si no aparece, hay que darlo de alta en el Panel (<a href={context.panelHref} target="_blank" rel="noreferrer">Patrimonio</a>).</p> : null}
            </div>

            {context.creditEditable ? (
              <label className={styles.field}><span>Crédito de la foto</span><input value={credit} onChange={(event) => { setCredit(event.target.value); setError(''); setNotice('') }} placeholder="Autor de la foto" maxLength={200} /></label>
            ) : null}
          </fieldset>
        </div>
      ) : null}

      <footer className={base.sheetFoot}>
        <small className={error || needsData ? styles.footError : notice ? styles.footOk : undefined} role={error ? 'alert' : 'status'} aria-live="polite">
          {error || notice || (needsData ? 'Añade algún dato para crear la ficha' : '')}
        </small>
        <button type="button" className={base.save} onClick={save} disabled={!canSave} hidden={readOnly || undefined}>{pending ? 'Guardando…' : 'Guardar'}</button>
      </footer>
    </dialog>
  )
}
