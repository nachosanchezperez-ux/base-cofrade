'use client'

import Image from 'next/image'
import { useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
  loadCrewEventPhotoAction,
  prepareCrewEventPhotoUploadAction,
  saveCrewEventPhotoAction,
} from '@/app/panel/(protected)/igualas-y-ensayos/photo-actions'
import { CREW_PHOTO_MODES, CREW_PHOTO_RIGHTS } from '@/lib/crew-photo-edit'
import { createClient as createBrowserSupabaseClient } from '@/lib/supabase/client'
import styles from './CrewEventPhotoEditor.module.css'

// Lápiz sobre la foto de cada convocatoria del listado (#igualas-foto-movil):
// subir desde la galería del móvil o elegir una foto ya archivada, decir si es
// del Paso (y de cuál) o un cartel, tocar para encuadrar y guardar sin salir.

const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']
const MAX_BYTES = 10 * 1024 * 1024
const MAX_EDGE = 2560
const KEEP_BELOW_BYTES = 3 * 1024 * 1024
const SOURCE_LABELS = { event: 'Foto propia', step: 'Foto del Paso', titular: 'Foto del titular' }

function optimizable(src = '') {
  return src.startsWith('/') || /\.supabase\.co\/storage\/v1\/object\/public\//.test(src) || src.startsWith('https://upload.wikimedia.org/wikipedia/commons/')
}

function Thumb({ src, alt = '', width, height, className, style }) {
  if (!src) return null
  if (src.startsWith('blob:') || !optimizable(src)) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt={alt} className={className} style={style} loading="lazy" decoding="async" />
  }
  return <Image src={src} alt={alt} width={width} height={height} className={className} style={style} sizes={`${width}px`} />
}

function PencilIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false">
      <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <path d="m13.5 6.5 4 4" fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  )
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new window.Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('No se pudo leer la imagen.'))
    image.src = src
  })
}

// Las fotos del móvil pesan mucho: se reducen a 2560 px de lado mayor antes de
// subir (más rápido y sin datos de ubicación). Si algo falla, va la original.
async function prepareFile(file) {
  const url = URL.createObjectURL(file)
  try {
    const image = await loadImage(url)
    const width = image.naturalWidth
    const height = image.naturalHeight
    const longest = Math.max(width, height)
    const resizable = file.type === 'image/jpeg' || file.type === 'image/webp'
    if (!resizable || (longest <= MAX_EDGE && file.size <= KEEP_BELOW_BYTES)) return { file, width, height }
    const scale = Math.min(1, MAX_EDGE / longest)
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(width * scale)
    canvas.height = Math.round(height * scale)
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.86))
    if (!blob || blob.size >= file.size) return { file, width, height }
    const name = file.name.replace(/\.[a-z0-9]+$/i, '') + '.jpg'
    return { file: new File([blob], name, { type: 'image/jpeg' }), width: canvas.width, height: canvas.height }
  } catch {
    return { file, width: null, height: null }
  } finally {
    URL.revokeObjectURL(url)
  }
}

function initialState(context) {
  const eventCover = context.covers[context.event.id]
  const stepWithCover = context.steps.find((step) => context.covers[step.id])
  const primary = context.steps.find((step) => step.isPrimary) || context.steps[0] || null
  const isOwnPhoto = eventCover && !context.steps.some((step) => context.covers[step.id]?.mediaAssetId === eventCover.mediaAssetId)
  const mode = isOwnPhoto ? (eventCover.fitMode === 'contain' ? 'poster' : 'event') : (context.steps.length ? 'step' : 'event')
  const sameStep = eventCover ? context.steps.find((step) => context.covers[step.id]?.mediaAssetId === eventCover.mediaAssetId) : null
  const step = sameStep || stepWithCover || primary
  const cover = eventCover || (step ? context.covers[step.id] : null)
  const asset = cover ? context.gallery.find((item) => item.id === cover.mediaAssetId) : null
  return {
    mode,
    stepId: step?.id || '',
    assetId: asset?.id || '',
    focus: { x: cover?.focusX ?? 50, y: cover?.focusY ?? 50 },
  }
}

function PhotoSheet({ eventId, eventName, onClose, onSaved }) {
  const dialogRef = useRef(null)
  const fileRef = useRef(null)
  const [context, setContext] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [mode, setMode] = useState('step')
  const [stepId, setStepId] = useState('')
  const [assetId, setAssetId] = useState('')
  const [baseline, setBaseline] = useState(null)
  const [focus, setFocus] = useState({ x: 50, y: 50 })
  const [upload, setUpload] = useState(null)
  const [credit, setCredit] = useState('')
  const [alt, setAlt] = useState('')
  const [rights, setRights] = useState('authorized')
  const [showGallery, setShowGallery] = useState(false)
  const [phase, setPhase] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pending, startTransition] = useTransition()

  useEffect(() => {
    dialogRef.current?.showModal()
    let alive = true
    loadCrewEventPhotoAction(eventId).then((result) => {
      if (!alive) return
      if (result?.error || !result?.context) {
        setLoadError(result?.error || 'No se pudo abrir la foto.')
        return
      }
      const start = initialState(result.context)
      setContext(result.context)
      setMode(start.mode)
      setStepId(start.stepId)
      setAssetId(start.assetId)
      setFocus(start.focus)
      setBaseline(start)
    })
    return () => { alive = false }
  }, [eventId])

  useEffect(() => () => { if (upload?.url) URL.revokeObjectURL(upload.url) }, [upload])

  const asset = context?.gallery.find((item) => item.id === assetId) || null
  const previewSrc = upload?.url || asset?.url || (!assetId && context?.photo?.path) || ''
  const isPoster = mode === 'poster'
  const dirty = Boolean(upload) || (baseline && (
    assetId !== baseline.assetId || mode !== baseline.mode || stepId !== baseline.stepId
    || Math.round(focus.x) !== Math.round(baseline.focus.x) || Math.round(focus.y) !== Math.round(baseline.focus.y)
  ))
  const canSave = Boolean(context) && Boolean(upload || assetId) && dirty && !pending && (mode !== 'step' || stepId)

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
    setAssetId('')
    setShowGallery(false)
    setFocus({ x: 50, y: 50 })
    // Un cartel suele ser vertical: se propone como cartel, sin imponerlo.
    if (prepared.height && prepared.width && prepared.height > prepared.width * 1.25 && mode === 'event') setMode('poster')
  }

  function pickAsset(id) {
    setUpload(null)
    setAssetId(id)
    setError('')
    setNotice('')
    const known = Object.values(context.covers).find((cover) => cover.mediaAssetId === id)
    setFocus(known ? { x: known.focusX, y: known.focusY } : { x: 50, y: 50 })
  }

  function setFocusFromPointer(event) {
    if (isPoster) return
    // Encuadrar la foto heredada (p. ej. la del titular) la adopta como propia.
    if (!assetId && !upload && context?.photo?.path) {
      const inherited = context.gallery.find((item) => item.url === context.photo.path)
      if (inherited) setAssetId(inherited.id)
    }
    const rect = event.currentTarget.getBoundingClientRect()
    const x = ((event.clientX - rect.left) / rect.width) * 100
    const y = ((event.clientY - rect.top) / rect.height) * 100
    setFocus({ x: Math.min(100, Math.max(0, x)), y: Math.min(100, Math.max(0, y)) })
  }

  function nudgeFocus(event) {
    const step = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] }[event.key]
    if (!step || isPoster) return
    event.preventDefault()
    setFocus((current) => ({ x: Math.min(100, Math.max(0, current.x + step[0])), y: Math.min(100, Math.max(0, current.y + step[1])) }))
  }

  function save() {
    if (!canSave) return
    const formData = new FormData()
    formData.set('event_id', eventId)
    formData.set('mode', mode)
    if (mode === 'step') formData.set('step_id', stepId)
    formData.set('focus_x', String(Math.round(focus.x * 10) / 10))
    formData.set('focus_y', String(Math.round(focus.y * 10) / 10))
    setError('')
    setNotice('')
    startTransition(async () => {
      try {
        if (upload) {
          formData.set('file_name', upload.file.name)
          formData.set('file_type', upload.file.type)
          formData.set('file_size', String(upload.file.size))
          if (upload.width) formData.set('width', String(upload.width))
          if (upload.height) formData.set('height', String(upload.height))
          formData.set('credit', credit.trim())
          formData.set('alt_text', alt.trim())
          formData.set('rights_status', rights)
          setPhase('Preparando…')
          const prepared = await prepareCrewEventPhotoUploadAction(formData)
          if (prepared?.error) throw new Error(prepared.error)
          setPhase('Subiendo la foto…')
          const supabase = createBrowserSupabaseClient()
          const sent = await supabase.storage.from('hilo-media').uploadToSignedUrl(prepared.upload.path, prepared.upload.token, upload.file, { cacheControl: '3600', contentType: upload.file.type })
          if (sent.error) throw new Error(`No se pudo subir la foto: ${sent.error.message}`)
          formData.set('storage_path', prepared.upload.path)
        } else {
          formData.set('media_asset_id', assetId)
        }
        setPhase('Guardando…')
        const result = await saveCrewEventPhotoAction(formData)
        if (result?.error) throw new Error(result.error)
        setPhase('')
        setNotice(result.message || 'Foto guardada.')
        onSaved(result.photo)
        window.setTimeout(() => dialogRef.current?.close(), 900)
      } catch (nextError) {
        setPhase('')
        setError(nextError instanceof Error ? nextError.message : 'No se ha podido guardar la foto.')
      }
    })
  }

  const steps = context?.steps || []
  const modes = Object.entries(CREW_PHOTO_MODES).filter(([key]) => key !== 'step' || steps.length)
  const focusPosition = `${focus.x}% ${focus.y}%`

  return (
    <dialog ref={dialogRef} className={styles.sheet} onClose={onClose} aria-labelledby={`foto-${eventId}`} data-panel-edit-state="ignore">
      <header className={styles.sheetHead}>
        <div><small>Foto de la convocatoria</small><strong id={`foto-${eventId}`}>{eventName}</strong></div>
        <button type="button" className={styles.close} onClick={() => dialogRef.current?.close()} aria-label="Cerrar">×</button>
      </header>

      {!context && !loadError ? <p className={styles.loading} role="status">Cargando fotos…</p> : null}
      {loadError ? <p className={styles.error} role="alert">{loadError}</p> : null}

      {context ? (
        <div className={styles.sheetBody}>
          <div className={styles.sources}>
            <label className={styles.sourceButton}>
              <input ref={fileRef} type="file" accept={ACCEPTED.join(',')} onChange={handleFile} disabled={pending} />
              <span aria-hidden="true">＋</span> Subir foto
            </label>
            {context.gallery.length ? (
              <button type="button" className={styles.sourceButton} aria-expanded={showGallery} onClick={() => setShowGallery((open) => !open)} disabled={pending}>
                Elegir existente <small>{context.gallery.length}</small>
              </button>
            ) : null}
          </div>

          {showGallery ? (
            <ul className={styles.gallery} aria-label="Fotos ya archivadas">
              {context.gallery.map((item) => (
                <li key={item.id}>
                  <button type="button" onClick={() => pickAsset(item.id)} aria-pressed={assetId === item.id} title={item.usedIn.join(' · ')}>
                    <Thumb src={item.url} alt={item.alt} width={120} height={90} />
                    <span>{item.usedIn[0] || 'Archivo'}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}

          {previewSrc ? (
            <div className={styles.editorArea}>
              <div
                className={styles.focusFrame}
                data-poster={isPoster || undefined}
                onPointerDown={setFocusFromPointer}
                onKeyDown={nudgeFocus}
                tabIndex={isPoster ? -1 : 0}
                role={isPoster ? undefined : 'application'}
                aria-label={isPoster ? undefined : 'Toca el punto que debe quedar siempre a la vista. Flechas para mover.'}
              >
                <Thumb src={previewSrc} alt="" width={900} height={600} className={styles.focusImage} />
                {!isPoster ? <span className={styles.focusDot} style={{ left: `${focus.x}%`, top: `${focus.y}%` }} aria-hidden="true" /> : null}
              </div>
              <div className={styles.previews} aria-hidden="true">
                <figure><span className={styles.mobileFrame}><Thumb src={previewSrc} width={300} height={200} style={{ objectFit: isPoster ? 'contain' : 'cover', objectPosition: focusPosition }} /></span><figcaption>Móvil</figcaption></figure>
                <figure><span className={styles.desktopFrame}><Thumb src={previewSrc} width={200} height={150} style={{ objectFit: isPoster ? 'contain' : 'cover', objectPosition: focusPosition }} /></span><figcaption>PC</figcaption></figure>
              </div>
              <small className={styles.hint}>{isPoster ? 'El cartel se muestra entero, sin recortar.' : 'Toca la foto en el punto que siempre debe verse.'}</small>
            </div>
          ) : <p className={styles.empty}>Sin foto. Hoy se muestra el escudo de la Hermandad.</p>}

          {context.photo && !upload && !assetId ? <p className={styles.current}>{SOURCE_LABELS[context.photo.source]}{context.photo.name ? ` · ${context.photo.name}` : ''}</p> : null}

          <fieldset className={styles.choice}>
            <legend>¿Qué es?</legend>
            <div className={styles.segments}>
              {modes.map(([key, label]) => (
                <label key={key} data-active={mode === key || undefined}>
                  <input type="radio" name={`mode-${eventId}`} value={key} checked={mode === key} onChange={() => setMode(key)} disabled={pending} />
                  {key === 'event' ? 'Solo esta igualá' : label}
                </label>
              ))}
            </div>
          </fieldset>

          {mode === 'step' && steps.length > 1 ? (
            <fieldset className={styles.choice}>
              <legend>¿De qué Paso?</legend>
              <div className={styles.segments}>
                {steps.map((step) => (
                  <label key={step.id} data-active={stepId === step.id || undefined} title={step.name}>
                    <input type="radio" name={`step-${eventId}`} value={step.id} checked={stepId === step.id} onChange={() => setStepId(step.id)} disabled={pending} />
                    {step.shortName || step.name}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}

          <p className={styles.reach}>
            {mode === 'step'
              ? 'Se guarda una sola vez: portada del Paso y de esta igualá. La heredan sus demás convocatorias.'
              : 'Solo para esta convocatoria. El Paso no cambia.'}
          </p>

          {upload ? (
            <details className={styles.more}>
              <summary>Crédito y derechos</summary>
              <label><span>Autor de la foto</span><input value={credit} onChange={(event) => setCredit(event.target.value)} placeholder="Nombre del fotógrafo" disabled={pending} /></label>
              <label><span>Texto alternativo</span><input value={alt} onChange={(event) => setAlt(event.target.value)} placeholder="Se rellena solo si lo dejas vacío" disabled={pending} /></label>
              <label><span>Derechos</span><select value={rights} onChange={(event) => setRights(event.target.value)} disabled={pending}>{Object.entries(CREW_PHOTO_RIGHTS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
            </details>
          ) : asset?.author ? <p className={styles.current}>Fotografía · {asset.author}</p> : null}

          {error ? <p className={styles.error} role="alert">{error}</p> : null}
          {notice ? <p className={styles.notice} role="status">{notice}</p> : null}
        </div>
      ) : null}

      <footer className={styles.sheetFoot}>
        <small aria-live="polite">{phase}</small>
        <button type="button" className={styles.save} onClick={save} disabled={!canSave}>{pending ? 'Guardando…' : 'Guardar'}</button>
      </footer>
    </dialog>
  )
}

export default function CrewEventPhotoEditor({ eventId, eventName, photo = null, crestPath = '', canEdit = false }) {
  const router = useRouter()
  const [current, setCurrent] = useState(photo)
  const [open, setOpen] = useState(false)
  const [, startRefresh] = useTransition()

  useEffect(() => { setCurrent(photo) }, [photo])

  const visual = current?.path ? (
    <Thumb src={current.path} alt="" width={96} height={72} className={styles.thumbImage} style={{ objectFit: current.fit === 'contain' ? 'contain' : 'cover', objectPosition: current.mobilePosition || current.position }} />
  ) : crestPath ? (
    <Thumb src={crestPath} alt="" width={96} height={72} className={styles.thumbCrest} />
  ) : <span className={styles.thumbEmpty} aria-hidden="true">I/E</span>

  if (!canEdit) return <span className={styles.thumb} data-kind={current?.path ? 'photo' : 'crest'}>{visual}</span>

  return (
    <>
      <button
        type="button"
        className={styles.thumb}
        data-kind={current?.path ? 'photo' : 'crest'}
        onClick={() => setOpen(true)}
        aria-label={`${current?.path ? 'Cambiar' : 'Añadir'} foto: ${eventName}`}
        title={current?.path ? SOURCE_LABELS[current.source] : 'Sin foto: se ve el escudo'}
      >
        {visual}
        <span className={styles.pencil} aria-hidden="true"><PencilIcon /></span>
      </button>
      {open ? (
        <PhotoSheet
          eventId={eventId}
          eventName={eventName}
          onClose={() => setOpen(false)}
          onSaved={(next) => {
            setCurrent(next)
            // Las demás convocatorias del mismo Paso heredan la foto.
            startRefresh(() => router.refresh())
          }}
        />
      ) : null}
    </>
  )
}
