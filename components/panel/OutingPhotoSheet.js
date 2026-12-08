'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import {
  loadOutingPhotoAction,
  prepareOutingPhotoUploadAction,
  saveOutingPhotoAction,
} from '@/app/panel/(protected)/agenda/foto-salida-actions'
import { createClient as createBrowserSupabaseClient } from '@/lib/supabase/client'
import { ACCEPTED, MAX_BYTES, Thumb, prepareFile } from './photo-sheet-helpers'
import styles from './CrewEventPhotoEditor.module.css'

// Foto de una salida (procesión, rosario, traslado…) desde la web
// (#salidas-foto-front): subir desde la galería del móvil, decir si es foto o
// cartel, crédito y guardar sin salir de la página. Misma hoja que las igualás.

const PRESENTATIONS = { cover: 'Foto', contain: 'Cartel' }

export default function OutingPhotoSheet({ outingId, outingName, onClose, onSaved }) {
  const dialogRef = useRef(null)
  const [context, setContext] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [needsLogin, setNeedsLogin] = useState(false)
  const [upload, setUpload] = useState(null)
  const [presentation, setPresentation] = useState('cover')
  const [credit, setCredit] = useState('')
  const [alt, setAlt] = useState('')
  const [phase, setPhase] = useState('')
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
      .then(() => loadOutingPhotoAction(outingId))
      .then((result) => {
        if (!alive) return
        if (result?.error || !result?.context) {
          setLoadError(result?.error || 'No se pudo abrir la salida.')
          setNeedsLogin(Boolean(result?.needsLogin))
          return
        }
        setContext(result.context)
        setPresentation(result.context.hero?.fit === 'contain' ? 'contain' : 'cover')
      })
    return () => { alive = false }
  }, [outingId])

  useEffect(() => () => { if (upload?.url) URL.revokeObjectURL(upload.url) }, [upload])

  async function handleFile(event) {
    const original = event.target.files?.[0]
    event.target.value = ''
    setError('')
    setNotice('')
    if (!original) return
    if (!ACCEPTED.includes(original.type)) { setError('Formato no admitido. Usa JPG, PNG, WEBP, GIF o AVIF.'); return }
    setPhase('Preparando la foto…')
    const prepared = await prepareFile(original)
    setPhase('')
    if (prepared.file.size > MAX_BYTES) { setError('La foto no puede superar 10 MB.'); return }
    setUpload({ ...prepared, url: URL.createObjectURL(prepared.file) })
    // Un cartel suele ser vertical: se propone como cartel, sin imponerlo.
    if (prepared.width && prepared.height) setPresentation(prepared.height > prepared.width * 1.25 ? 'contain' : 'cover')
  }

  function save() {
    if (!upload || pending || !context?.canEdit) return
    const formData = new FormData()
    formData.set('outing_id', outingId)
    formData.set('file_name', upload.file.name)
    formData.set('file_type', upload.file.type)
    formData.set('file_size', String(upload.file.size))
    formData.set('presentation', presentation)
    formData.set('credit', credit.trim())
    formData.set('alt_text', alt.trim())
    setError('')
    startTransition(async () => {
      try {
        setPhase('Preparando…')
        const prepared = await prepareOutingPhotoUploadAction(formData)
        if (prepared?.error) throw new Error(prepared.error)
        setPhase('Subiendo la foto…')
        const sent = await createBrowserSupabaseClient().storage.from('hilo-media').uploadToSignedUrl(prepared.upload.path, prepared.upload.token, upload.file, { cacheControl: '3600', contentType: upload.file.type })
        if (sent.error) throw new Error(`No se pudo subir la foto: ${sent.error.message}`)
        formData.set('storage_path', prepared.upload.path)
        setPhase('Guardando…')
        const result = await saveOutingPhotoAction(formData)
        if (result?.error) throw new Error(result.error)
        setPhase('')
        setNotice(result.message || 'Foto guardada.')
        onSaved?.(result.photo)
        window.setTimeout(() => dialogRef.current?.close(), 900)
      } catch (nextError) {
        setPhase('')
        setError(nextError instanceof Error ? nextError.message : 'No se ha podido guardar la foto.')
      }
    })
  }

  const previewSrc = upload?.url || context?.hero?.path || ''
  const fit = presentation === 'contain' ? 'contain' : 'cover'

  return (
    <dialog ref={dialogRef} className={styles.sheet} onClose={onClose} aria-labelledby={`foto-salida-${outingId}`}>
      <header className={styles.sheetHead}>
        <div><small>Foto de la salida</small><strong id={`foto-salida-${outingId}`}>{outingName}</strong></div>
        <button type="button" className={styles.close} onClick={() => dialogRef.current?.close()} aria-label="Cerrar">×</button>
      </header>

      {!context && !loadError ? <p className={styles.loading} role="status">Cargando…</p> : null}
      {loadError ? <p className={styles.error} role="alert">{loadError}{needsLogin ? <> <a href="/panel/login" target="_blank" rel="noreferrer">Iniciar sesión</a></> : null}</p> : null}

      {context ? (
        <div className={styles.sheetBody}>
          {!context.canEdit ? <p className={styles.error} role="status">Tu perfil del Panel es de consulta: puede ver la foto, pero no cambiarla.</p> : null}
          <div className={styles.sources} hidden={!context.canEdit}>
            <label className={styles.sourceButton}>
              <input type="file" accept={ACCEPTED.join(',')} onChange={handleFile} disabled={pending} />
              <span aria-hidden="true">＋</span> {context.hero || upload ? 'Cambiar foto' : 'Subir foto'}
            </label>
          </div>

          {previewSrc ? (
            <div className={styles.editorArea}>
              <div className={styles.previews} aria-hidden="true">
                <figure>
                  <span className={styles.mobileFrame} style={{ width: 'min(100%, 320px)', aspectRatio: fit === 'contain' ? '3 / 4' : '4 / 3' }}>
                    <Thumb src={previewSrc} width={640} height={480} style={{ objectFit: fit }} />
                  </span>
                  <figcaption>{upload ? 'Nueva' : 'Actual'}</figcaption>
                </figure>
              </div>
            </div>
          ) : <p className={styles.empty}>Sin foto. Hoy se muestra la del titular o el color de la Hermandad.</p>}

          {upload ? (
            <>
              <fieldset className={styles.choice}>
                <legend>¿Qué es?</legend>
                <div className={styles.segments}>
                  {Object.entries(PRESENTATIONS).map(([key, label]) => (
                    <label key={key} data-active={presentation === key || undefined}>
                      <input type="radio" name={`presentacion-${outingId}`} value={key} checked={presentation === key} onChange={() => setPresentation(key)} disabled={pending} />
                      {label}
                    </label>
                  ))}
                </div>
              </fieldset>
              <p className={styles.reach}>{presentation === 'contain' ? 'El cartel se ve entero, sin recortar.' : 'Se usa en la portada, la Agenda y la ficha de la salida.'}</p>
              <details className={styles.more} open>
                <summary>Crédito</summary>
                <label><span>Autor de la foto</span><input value={credit} onChange={(event) => setCredit(event.target.value)} placeholder="Nombre del fotógrafo" disabled={pending} /></label>
                <label><span>Texto alternativo</span><input value={alt} onChange={(event) => setAlt(event.target.value)} placeholder="Se rellena solo si lo dejas vacío" disabled={pending} /></label>
              </details>
            </>
          ) : context.hero?.credit ? <p className={styles.current}>Fotografía · {context.hero.credit}</p> : null}

          {error ? <p className={styles.error} role="alert">{error}</p> : null}
          {notice ? <p className={styles.notice} role="status">{notice}</p> : null}
        </div>
      ) : null}

      <footer className={styles.sheetFoot}>
        <small aria-live="polite">{phase}</small>
        <button type="button" className={styles.save} onClick={save} disabled={!upload || pending || !context?.canEdit} hidden={context ? !context.canEdit : false}>{pending ? 'Guardando…' : 'Guardar'}</button>
      </footer>
    </dialog>
  )
}
